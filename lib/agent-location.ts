import type { CalendarMove, LocationResult, LocationScenario } from "./agent-contract";
import { windowsForSchedule } from "./dual-city";
import { at, dateKey, DAY } from "./holidays";
import { assignedUser, ofKind, type Entry } from "./model";
import { compare, keys } from "./plan-comparison";
import { evaluate, plannedTravel, type Interval } from "./schedule";
import { hash, requireValue } from "./security";
import { canManage, get, schedulingInput, workspaceNow,type Context } from "./workspace";
import type { Query } from "./db";

type Event = Entry<"event">;
export function eventMembers(event:Event,people:Entry<"person">[]) {
  return [...new Set([event.owner, event.data.assignee,...event.data.participants??[]].flatMap(id=>assignedUser(id,people)??[]))];
}
export function applyCalendarMoves(rows:Entry[],moves:CalendarMove[]) {
  const byId=new Map(moves.map(move=>[move.id,move]));
  return rows.map(row=>{
    const move=byId.get(row.id);
    return row.kind==="event"&&move?{...row,data:{...row.data,start:move.start,end:move.end}} as Event:row;
  });
}
const occupied=(event:Event,from:number,to:number)=>Date.parse(event.data.start)<to&&Date.parse(event.data.end)>from;
function riskFree(before:ReturnType<typeof evaluate>,after:ReturnType<typeof evaluate>) {
  const existing=new Map(before.map(risk=>[keys(risk),risk]));
  return after.every(risk=>{
    const previous=existing.get(keys(risk));
    return Boolean(previous&&(risk.available===undefined||previous.available!==undefined&&risk.available>=previous.available)&&
      (risk.required===undefined||previous.required!==undefined&&risk.required<=previous.required));
  });
}

export async function verifyCalendarMoves(q:Query,c:Context,moves:CalendarMove[],now=workspaceNow(c)) {
  requireValue(moves.length>0&&moves.length<=8&&new Set(moves.map(move=>move.id)).size===moves.length,"invalid");
  const schedule=await schedulingInput(q,c);
  const people=ofKind(schedule.rows,"person");
  const changed=applyCalendarMoves(schedule.rows,moves);
  const baseRisks=evaluate(schedule.rows,now,schedule.busy);
  requireValue(riskFree(baseRisks,evaluate(changed,now,schedule.busy)),"agentMoveConflict",409);
  const reviewers=new Set<string>();
  const rows:Event[]=[];
  for(const move of moves) {
    const row=get(c,move.id,"event") as Event;
    requireValue(row.version===move.version&&row.data.start===move.before&&row.data.end===move.beforeEnd,"planStale",409);
    requireValue(canManage(c,row.project_id)||row.owner===c.user.id,"forbidden",403);
    requireValue(row.visibility==="shared"&&!row.data.sharing&&!row.data.locked&&!row.data.hard&&row.data.repeat==="none","locked",409);
    const members=eventMembers(row,people);
    for(const id of members){
      requireValue(c.members.some(member=>member.id===id),"agentNoRecipients",409);
      reviewers.add(id);
    }
    const start=Date.parse(move.start),end=Date.parse(move.end);
    requireValue(start>now&&end-start===Date.parse(row.data.end)-Date.parse(row.data.start)&&dateKey(start)===dateKey(end-1),"badTime",409);
    requireValue(row.data.mode==="online"||row.data.place==="HK"||row.data.place==="SZ","badTime",409);
    const fits=windowsForSchedule(c,{day:dateKey(start),members,place:row.data.mode==="online"?"online":row.data.place as "HK"|"SZ",project:row.project_id??undefined},
      {...schedule,rows:changed.filter(item=>item.id!==row.id)},false).joint.some(([from,to])=>from<=start&&to>=end);
    requireValue(fits,"agentMoveConflict",409);
    rows.push(row);
  }
  return {rows,reviewers:[...reviewers].filter(id=>id!==c.user.id).sort()};
}

export async function simulateLocation(q:Query,c:Context,input:LocationScenario,readable:Entry[],project?:string|null,now=workspaceNow(c)):Promise<LocationResult> {
  const schedule=await schedulingInput(q,c);
  const people=ofKind(readable,"person");
  const from=at(input.day),until=from+(input.kind==="leave"?input.days:1)*DAY;
  const scope=input.kind==="cluster"?from-((new Date(from+8*3_600_000).getUTCDay()+6)%7)*DAY:from;
  const end=input.kind==="cluster"?scope+7*DAY:until;
  const team=input.kind==="leave"?get(c,input.team,"team") as Entry<"team">:undefined;
  const teamMembers=team?.data.members.map(id=>assignedUser(id,people)??id)??[];
  const person=(id:string|null)=>assignedUser(id,people)??id;
  const readIds=new Set(readable.map(row=>row.id));
  const busy=new Map<string,Interval[]>(schedule.busy);
  for(const id of teamMembers)busy.set(id,[...busy.get(id)??[],[from,until]]);
  const events=ofKind(readable,"event").filter(event=>{
    if(input.kind==="cluster")return occupied(event,scope,end)&&event.data.mode!=="online"&&event.data.place===input.city&&(!project||event.project_id===project);
    if(input.kind==="excludeCity")return occupied(event,from,until)&&event.data.mode!=="online"&&event.data.place===input.city&&eventMembers(event,people).includes(c.user.id);
    return occupied(event,from,until)&&eventMembers(event,people).some(member=>teamMembers.includes(member));
  }).sort((a,b)=>a.data.start.localeCompare(b.data.start));
  const handovers=input.kind==="leave"?ofKind(readable,"handover").filter(row=>{
    if(row.data.state==="connected")return false;
    const related=ofKind(readable,"task").find(task=>task.id===row.data.after);
    const assignees=[person(row.data.provider),person(row.data.receiver??related?.data.assignee??null)];
    return assignees.some(id=>id&&teamMembers.includes(id))&&Date.parse(row.data.actual??row.data.expected??"")<until&&
      Date.parse(row.data.windowEnd??related?.data.due??"")>from;
  }).slice(0,24):[];
  const impacts=handovers.map(row=>{
    const change={expected:row.data.expected,windowEnd:row.data.windowEnd};
    const baseline=compare(schedule.rows,row,change,now,schedule.busy);
    return {id:row.id,before:baseline.available,after:compare(schedule.rows,row,change,now,busy).available,required:baseline.required};
  });
  const taskIds=input.kind==="leave"?ofKind(readable,"task").filter(row=>{
    const assignee=person(row.data.assignee),due=Date.parse(row.data.due??"");
    return row.data.status!=="done"&&assignee&&teamMembers.includes(assignee)&&due>=from&&due<until;
  }).map(row=>row.id):[];
  const affected=[...new Set([...events.map(row=>row.id),...impacts.map(item=>item.id),...taskIds])].slice(0,48);
  const candidates=[input.kind==="cluster"?input.day:dateKey(until),input.kind==="cluster"?dateKey(from+DAY):dateKey(until+DAY)];
  const options:LocationResult["options"]=[];
  const travelStart=scope,travelEnd=Math.max(end,until+8*DAY);
  const individuals=[...new Set(events.flatMap(event=>eventMembers(event,people)))];
  const sumTrips=(rows:Entry[])=>{
    const measurements=individuals.map(id=>plannedTravel(rows,id,travelStart,travelEnd));
    return measurements.some(item=>!item)?null:measurements.reduce((sum,item)=>sum+(item?.trips??0),0);
  };
  const beforeTrips=sumTrips(schedule.rows);
  for(const day of candidates){
    const moves:CalendarMove[]=[];
    const blocked:string[]=[];
    let rows=schedule.rows;
    for(const [index,event] of events.entries()){
      if(input.kind==="cluster"&&dateKey(Date.parse(event.data.start))===day)continue;
      if(index>=8||event.data.locked||event.data.hard||event.data.sharing||event.visibility!=="shared"||event.data.repeat!=="none"||
        (!canManage(c,event.project_id)&&event.owner!==c.user.id)){blocked.push(event.id);continue;}
      const members=eventMembers(event,people);
      const allowed=members.every(id=>c.members.some(member=>member.id===id)||people.some(person=>person.id===id));
      const place=event.data.mode==="online"?"online":event.data.place;
      if(!allowed||!(place==="online"||place==="HK"||place==="SZ")){blocked.push(event.id);continue;}
      const duration=Date.parse(event.data.end)-Date.parse(event.data.start);
      const startAfter=Math.ceil((now+1)/900_000)*900_000;
      const free=windowsForSchedule(c,{day,members,place,project:event.project_id??undefined},{rows:rows.filter(item=>item.id!==event.id),busy},false);
      const baseline=evaluate(rows,now,busy);
      let chosen:CalendarMove|undefined;
      let attempts=0;
      for(const [start,end] of free.joint){
        for(let cursor=Math.max(start,startAfter);cursor+duration<=end&&attempts<24;cursor+=900_000){
          attempts++;
          const move={id:event.id,version:event.version,before:event.data.start,beforeEnd:event.data.end,
            start:new Date(cursor).toISOString(),end:new Date(cursor+duration).toISOString()};
          if(!riskFree(baseline,evaluate(applyCalendarMoves(rows,[move]),now,busy)))continue;
          chosen=move;break;
        }
        if(chosen)break;
      }
      if(chosen){moves.push(chosen);rows=applyCalendarMoves(rows,[chosen]);}
      else blocked.push(event.id);
    }
    options.push({id:hash(JSON.stringify([day,moves,blocked])),day,moves,blocked:blocked.filter(id=>readIds.has(id)).slice(0,32),beforeTrips,afterTrips:sumTrips(rows)});
  }
  return {input,affected,impacts,options};
}

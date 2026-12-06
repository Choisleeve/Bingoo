import {officeFor,type CityWork} from "./city-work";
import { at, DAY, dateKey, holiday, HOUR } from "./holidays";
import { assignedUser, ofKind, type Data, type Entry } from "./model";
export type Interval = [number,number];
export type Risk = {id:string; code:string; available?:number; required?:number; related?:string};
export type Working = Pick<Data<"rule">,"city"|"start"|"end"|"breakStart"|"breakEnd"|"capacity"|"weekdays"|"holiday"|"winter"|"working"|"off"|"hkToSz"|"szToHk"|"buffer"|"segments"|"afterHours"|"reviewHours"|"receiveHours"|"batchReview">&{officePlan?:CityWork};
export const office:Working = {city:"unknown",start:"09:00",end:"18:00",breakStart:"12:00",breakEnd:"13:00",capacity:8,weekdays:[1,2,3,4,5],holiday:"official",winter:"12-25",working:[],off:[],hkToSz:90,szToHk:90,buffer:30};
export function merge(intervals:Interval[]) {
  const result:Interval[]=[];
  for (const [start,end] of intervals.filter(([a,b])=>a<b).sort((a,b)=>a[0]-b[0])) {
    const last=result.at(-1);
    if (last && last[1]>=start) last[1]=Math.max(last[1],end);
    else result.push([start,end]);
  }
  return result;
}
function measureWork(start:number,end:number,occupied:Interval[]) {
  return Math.max(0,end-start)-occupied.reduce((total,[left,right])=>total+Math.max(0,Math.min(end,right)-Math.max(start,left)),0);
}
function ruleDay(day:number,rule:Working):Interval[]|null {
  const key=dateKey(day);
  if(rule.off.includes(key)||rule.officePlan&&officeFor(rule.officePlan,key)==="rest")return [];
  const calendar=holiday(key,rule.city,rule.holiday,rule.winter,rule.weekdays);
  if(!rule.working.includes(key)){
    if(calendar.state==="unknown")return null;
    if(calendar.state==="off"||calendar.state!=="working"&&!rule.weekdays.includes(new Date(day+8*HOUR).getUTCDay()))return [];
  }
  return merge((rule.segments?.length?rule.segments:[rule]).map(value=>[at(key,value.start),at(key,value.end)]));
}
export function workingIntervals(start:number,end:number,rule:Working):Interval[]|null {
  if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end||end-start>366*DAY)return null;
  const result:Interval[]=[];
  for(let day=at(dateKey(start));day<end;day+=DAY){
    const segments=ruleDay(day,rule);
    if(!segments)return null;
    const key=dateKey(day),lunch=at(key,rule.breakStart),reopens=at(key,rule.breakEnd);
    for(const [a,b] of segments){
      const from=Math.max(start,a),to=Math.min(end,b);
      if(reopens<=lunch||lunch>=to||reopens<=from){if(from<to)result.push([from,to]);continue;}
      if(from<lunch)result.push([from,lunch]);
      if(reopens<to)result.push([reopens,to]);
    }
  }
  return result;
}
export function available(start:number,end:number,rule:Working,busy:Interval[] = []) {
  if (!Number.isFinite(start)||!Number.isFinite(end)||start>=end||end-start>366*DAY) return null;
  const blocked=merge(busy);
  let minutes=0;
  for(let day=at(dateKey(start));day<end;day+=DAY) {
    const key=dateKey(day);
    const segments=ruleDay(day,rule);
    if(!segments)return null;
    const occupied=merge([...blocked,[at(key,rule.breakStart),at(key,rule.breakEnd)]]);
    const measure=(from:number,to:number)=>measureWork(from,to,occupied);
    let needed=0,workWithoutBreak=0,workRemaining=0;
    for(const [opened,closed] of segments){
      if(closed<=opened)continue;
      const from=Math.max(start,opened),to=Math.min(end,closed);
      workWithoutBreak+=measureWork(opened,closed,[[at(key,rule.breakStart),at(key,rule.breakEnd)]]);
      workRemaining+=measure(opened,closed);
      if(from<to)needed+=measure(from,to);
    }
    minutes+=Math.max(0,Math.min(rule.capacity*60-(workWithoutBreak-workRemaining)/60_000,needed/60_000));

  }
  return minutes/60;
}
export function hasCycle(tasks: Pick<Entry<"task">,"id"|"data">[]) {
  const graph = new Map(tasks.map(task=>[task.id,task.data.dependencies]));
  const active=new Set<string>(), done=new Set<string>();
  function visit(id:string):boolean {
    if (active.has(id)) return true;
    if (done.has(id)) return false;
    active.add(id);
    if ((graph.get(id)??[]).some(visit)) return true;
    active.delete(id); done.add(id);
    return false;
  }
  return [...graph.keys()].some(visit);
}
const stamp=(value:string|null|undefined)=>value ? Date.parse(value):NaN;
export function resolveWorking(rows:Entry[],assignment:string|null,project:string|null,team:string|null,city:Working["city"]):Working|null {
    const people=ofKind(rows,"person");
    const resolved=assignedUser(assignment,people);
    const allRules=ofKind(rows,"rule");
    const profile=(allRules.find(rule=>rule.source==="officePlan"&&rule.owner===resolved)?.data as {officePlan?:CityWork}|undefined)?.officePlan;
    const rules=allRules.filter(rule=>rule.source!=="officePlan");
    const applicable=rules.filter(rule=>{
      const {scope,target}=rule.data;
      return scope==="personal" ? (rule.data.target ? assignedUser(rule.data.target,people) : rule.owner)===resolved : scope==="project" ? target===project : scope==="team" ? target===team : true;
    });
    const hard=applicable.filter(rule=>rule.data.hard);
    const fingerprint=(rule:Entry<"rule">)=>JSON.stringify([rule.data.city,rule.data.start,rule.data.end,rule.data.breakStart,rule.data.breakEnd,rule.data.weekdays,rule.data.capacity,rule.data.holiday,rule.data.winter,rule.data.working,rule.data.off,rule.data.segments]);
    if (new Set(hard.map(fingerprint)).size>1) return null;
    const chosen=hard[0]??(["personal","project","team","workspace"] as const).map(scope=>applicable.find(rule=>rule.data.scope===scope)).find(Boolean);
    const rule={...office,...chosen?.data,city:chosen?.data.city==="unknown" || !chosen ? city : chosen.data.city};
    if(!profile)return rule;
    const travel=(key:"hkToSz"|"szToHk"|"buffer")=>profile[key]===null?rule[key]:hard.length?Math.max(rule[key],profile[key]):profile[key];
    return {...rule,...(!hard.length&&profile.hours?{...profile.hours,segments:undefined}:{}),officePlan:profile,
      hkToSz:travel("hkToSz"),szToHk:travel("szToHk"),buffer:travel("buffer")};
  };

export function evaluate(rows:Entry[], now=Date.now(), extraBusy:Map<string,Interval[]> = new Map()):Risk[] {
  const events=ofKind(rows,"event"),tasks=ofKind(rows,"task"),handovers=ofKind(rows,"handover"),people=ofKind(rows,"person");
  const results:Risk[]=[];
  const add=(id:string,code:string,detail:Partial<Risk>={})=>results.push({id,code,...detail});
  const person=(value:string|null|undefined)=>assignedUser(value,people);
  const groups=new Map<string,Entry<"event">[]>();
  for(const event of events) {
    const owner=person(event.data.assignee)??event.owner;
    if(event.data.prerequisites?.some(item=>item.required&&!item.done))add(event.id,"prerequisiteMissing");
    const members=new Set([owner,...(event.data.participants??[]).map(id=>person(id)??id)]);
    for(const member of members){
      const items=groups.get(member)??[];
      items.push(event); groups.set(member,items);
    }
  }
  for (const [member,items] of groups) {
    items.sort((a,b)=>stamp(a.data.start)-stamp(b.data.start));
    let previousOffline:Entry<"event">|undefined;
    for(const [index,event] of items.entries()) {
      const start=stamp(event.data.start), end=stamp(event.data.end);
      for(const earlier of items.slice(0,index).filter(item=>stamp(item.data.end)>start)) add(event.id,"overlap",{related:earlier.id});
      if ((extraBusy.get(member)??[]).some(([a,b])=>a<end&&b>start)) add(event.id,"overlap");
      if (event.data.mode==="online") continue;
      if (event.data.category==="life"&&event.data.place==="unknown") continue;
      if (["guidedCommute","guidedTravel"].includes(event.source)) continue;
      if (event.data.mode==="unknown"||!["HK","SZ"].includes(event.data.place)) { add(event.id,"locationUnknown"); continue; }
      const rulesForEvent=resolveWorking(rows,member,event.project_id,null,event.data.city);
      if(rulesForEvent?.officePlan){
        const config=rulesForEvent.officePlan,day=dateKey(start);
        const planned=config.actual[day]??officeFor(config,day);
        if((planned==="SZ"||planned==="HK")&&planned!==event.data.place){
          const travel=(planned==="SZ"?rulesForEvent.szToHk:rulesForEvent.hkToSz)+rulesForEvent.buffer;
          const returnTime=(planned==="HK"?rulesForEvent.szToHk:rulesForEvent.hkToSz)+rulesForEvent.buffer;
          if(config.earliest&&start-travel*60_000<at(day,config.earliest)||config.latest&&end+returnTime*60_000>at(day,config.latest))add(event.id,"commute");
        }
      }
      if (previousOffline && previousOffline.data.place!==event.data.place) {
        const rule=rulesForEvent;
        if (!rule) add(event.id,"ruleConflict");
        else if ((start-stamp(previousOffline.data.end))/60_000 < (event.data.place==="HK"?rule.szToHk:rule.hkToSz)+rule.buffer) add(event.id,"commute",{related:previousOffline.id});
      }
      previousOffline=event;
    }
  }
  const dailyCapacity=new Map<string,{hours:number; ids:string[]}>();
  for(const task of tasks) {
    if (task.data.status==="done") continue;
    const due=stamp(task.data.due);
    if (!Number.isFinite(due)||task.data.hours===null||!task.data.assignee) add(task.id,"missing");
    if (due<now||stamp(task.data.eta)>due) add(task.id,"delay");
    if(task.data.prerequisites?.some(item=>item.required&&!item.done))add(task.id,"prerequisiteMissing");
    if (task.data.dependencies.some(id=>tasks.find(candidate=>candidate.id===id)?.data.status!=="done")) add(task.id,"dependency");
    const who=person(task.data.assignee);
    if (!who||!Number.isFinite(due)||task.data.hours===null) continue;
    const key=who+"/"+dateKey(due), bucket=dailyCapacity.get(key)??{hours:0,ids:[]};
    bucket.hours+=task.data.hours*(1-(task.data.percent??0)/100);
    bucket.ids.push(task.id); dailyCapacity.set(key,bucket);
  }
  for(const [key,bucket] of dailyCapacity) {
    const [who,day]=key.split("/");
    const task=tasks.find(item=>item.id===bucket.ids[0])!;
    const rule=resolveWorking(rows,who,task.project_id,task.data.team,task.data.city);
    if (!rule) { bucket.ids.forEach(id=>add(id,"ruleConflict")); continue; }
    const occupied:Interval[]=[...(extraBusy.get(who)??[]),...(groups.get(who)??[]).map<Interval>(event=>[stamp(event.data.start),stamp(event.data.end)])];
    const hours=available(at(day),at(day)+DAY,rule,occupied);
    if(hours===null) bucket.ids.forEach(id=>add(id,"missing"));
    else if(bucket.hours>hours) bucket.ids.forEach(id=>add(id,"capacity",{available:hours,required:bucket.hours}));
  }
  for(const row of handovers) {
    const data=row.data;
    if (data.state==="connected") continue;
    const predecessor=tasks.find(task=>task.id===data.before);
    const next=tasks.find(task=>task.id===data.after);
    const expected=stamp(data.actual??data.expected);
    const predecessorEta=predecessor?.data.status!=="done"?stamp(predecessor?.data.eta):NaN;
    const start=!data.actual&&predecessorEta>expected?predecessorEta:expected;
    const end=stamp(data.windowEnd??next?.data.due);
    const receiver=person(data.receiver??next?.data.assignee);
    if(data.state==="submitted") add(row.id,"handoverUnconfirmed");
    if(data.state==="submitted"&&data.protocol?.confirmHours!=null&&stamp(data.actual)+data.protocol.confirmHours*HOUR<now)add(row.id,"cityReceiveLate");
    if(predecessor?.data.prerequisites?.some(item=>item.required&&!item.done))add(row.id,"prerequisiteMissing");
    if(data.protocol&&(!data.protocol.deliverable||(!data.criteria&&!data.protocol.batchCriteria)))add(row.id,"cityProtocolMissing");
    if(predecessor && predecessor.data.status!=="done" && !data.actual) add(row.id,"dependency");
    if(stamp(data.expected)<now&&!data.actual) add(row.id,"delay");
    if (!receiver||!Number.isFinite(start)||!Number.isFinite(end)) {add(row.id,"missing");continue;}
    const rule=resolveWorking(rows,receiver,row.project_id,data.protocol?.receiverTeam??next?.data.team??null,next?.data.city??data.city);
    if(!rule) {add(row.id,"ruleConflict");continue;}
    const hours=data.hours??next?.data.hours??rule.reviewHours;
    if(hours===null||hours===undefined){add(row.id,"missing");continue;}
    if(rule.afterHours===false&&available(start,start+60_000,rule)===0)add(row.id,"cityOutsideDelivery");
    const busy:Interval[]=[...(extraBusy.get(receiver)??[]),...(groups.get(receiver)??[]).map<Interval>(event=>[stamp(event.data.start),stamp(event.data.end)])];
    const taskHours=tasks.filter(task=>task.id!==next?.id&&person(task.data.assignee)===receiver&&task.data.status!=="done"&&stamp(task.data.due)>=start&&stamp(task.data.due)<=end)
      .reduce((sum,task)=>sum+(task.data.hours??0)*(1-(task.data.percent??0)/100),0);
    const measured=end<=start ? 0 : available(start,end,rule,busy);
    const capacity=measured===null?null:Math.max(0,measured-taskHours);
    if(capacity===null) add(row.id,"missing");
    else if(capacity<hours) add(row.id,"hours",{available:capacity,required:hours});
  }
  return results;
}
export const allowedTransitions:Record<Data<"handover">["state"],Data<"handover">["state"][]> = {
  waiting:["submitted","blocked","delayed"],submitted:["received","returned","blocked","delayed"],received:["accepted","returned","blocked","delayed"],
  accepted:["connected","returned","blocked"],connected:[],returned:["submitted","blocked","delayed"],blocked:["waiting","submitted","delayed"],delayed:["waiting","submitted","blocked"]
};

export function plannedTravel(rows:Entry[],assignment:string,start:number,end:number) {
  const people=ofKind(rows,"person");
  const events=ofKind(rows,"event").filter(event=>event.data.mode!=="online"&&
    (event.data.place==="SZ"||event.data.place==="HK")&&
    ((assignedUser(event.data.assignee,people)??event.owner)===assignment||event.data.participants?.some(id=>assignedUser(id,people)===assignment))&&
    stamp(event.data.start)>=start&&stamp(event.data.start)<end).sort((a,b)=>stamp(a.data.start)-stamp(b.data.start));
  let trips=0,minutes=0;
  for(const [index,event] of events.entries()){
    if(!index||events[index-1].data.place===event.data.place)continue;
    const rule=resolveWorking(rows,assignment,event.project_id,null,event.data.city);
    if(!rule)return null;
    trips++;
    minutes+=(event.data.place==="HK"?rule.szToHk:rule.hkToSz)+rule.buffer;
  }
  return {trips,minutes};
}

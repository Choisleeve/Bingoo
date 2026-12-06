import {at,dateKey,DAY,HOUR,holiday} from "./holidays";
import {officeFor,weekOf} from "./city-work";
import {assignedUser,ofKind} from "./model";
import {available,resolveWorking,type Interval} from "./schedule";
import {get,risksFor,schedulingInput,visible,type Context} from "./workspace";
import {requireValue} from "./security";
import type {Query} from "./db";

export async function collaborationWindows(q:Query,c:Context,input:{day:string;members:string[];place:"online"|"HK"|"SZ";project?:string;until?:string}) {
  return windowsForSchedule(c,input,await schedulingInput(q,c));
}

export function windowsForSchedule(c:Context,input:{day:string;members:string[];place:"online"|"HK"|"SZ";project?:string;until?:string},
  schedule:Awaited<ReturnType<typeof schedulingInput>>,findNext=true) {
  if(input.project)get(c,input.project,"project");
  const people=ofKind(visible(c),"person"),teams=ofKind(visible(c),"team");
  const ids=[...new Set(input.members.map(person=>assignedUser(person,people)??person))];
  requireValue(input.members.every(id=>c.members.some(member=>member.id===id)||people.some(person=>person.id===id)),"badReference");
  const {rows,busy}=schedule;
  const allEvents=ofKind(rows,"event");
  const step=15*60_000;
  const lanesFor=(day:string)=>{
    const start=at(day),end=Math.min(start+DAY,input.until?Date.parse(input.until):Infinity);
    return ids.map(id=>{
      const person=people.find(person=>person.id===id||person.data.user===id);
      const team=teams.find(item=>item.data.members.some(member=>assignedUser(member,people)===id));
      const events=allEvents.filter(event=>(assignedUser(event.data.assignee,people)??event.owner)===id||event.data.participants?.some(member=>assignedUser(member,people)===id));
      const knownCity=person?.data.city??team?.data.city??(id===c.user.id?c.user.settings.cityWork?.base:undefined)??"unknown";
      const rule=resolveWorking(rows,id,input.project??null,team?.id??null,knownCity);
      const mode=rule?.officePlan?officeFor(rule.officePlan,day):"unset";
      const place=rule?.officePlan?.actual[day]??(mode==="HK"||mode==="SZ"?mode:undefined);
      const city=place&&place!=="unknown"?place:knownCity;
      const duty=rule?holiday(day,rule.city,rule.holiday,rule.winter,rule.weekdays).state:"unknown";
      const blocks:Interval[]=[...busy.get(id)??[],...events.map(event=>[Date.parse(event.data.start),Date.parse(event.data.end)] as Interval)];
      if(rule&&input.place!=="online"){
        const visit=input.place;
        for(const event of events){
          if(event.data.mode==="online"||event.data.place===visit||!(event.data.place==="HK"||event.data.place==="SZ"))continue;
          const before=(visit==="HK"?rule.hkToSz:rule.szToHk)+rule.buffer;
          const after=(visit==="HK"?rule.szToHk:rule.hkToSz)+rule.buffer;
          blocks.push([Date.parse(event.data.start)-before*60_000,Date.parse(event.data.end)+after*60_000]);
        }
        if(place&&place!=="unknown"&&place!==visit){
          const outward=(place==="HK"?rule.hkToSz:rule.szToHk)+rule.buffer;
          const homeward=(place==="HK"?rule.szToHk:rule.hkToSz)+rule.buffer;
          blocks.push([start,at(day,rule.officePlan?.earliest??(rule.officePlan?.afterHours?"00:00":rule.start))+outward*60_000],
            [at(day,rule.officePlan?.latest??(rule.officePlan?.afterHours?"23:59":rule.end))-homeward*60_000,start+DAY]);
        }
      }
      const slots=new Set<number>();
      let unknown=!rule;
      if(rule&&!(input.place!=="online"&&mode==="remote")){
        const budget=available(start,start+DAY,rule,blocks);
        if(budget===null)unknown=true;
        const maxSlots=Math.floor((budget??0)*4+1e-6);
        for(let cursor=start;cursor+step<=end&&slots.size<maxSlots;cursor+=step){
          const hours=available(cursor,cursor+step,rule,blocks);
          if(hours===null)unknown=true;
          if(hours!==null&&hours>=.25-1e-6)slots.add(cursor);
        }
      }
      const reason=slots.size?null:unknown?"cityWindowUnknown":
        rule?.off.includes(day)||mode==="rest"?"cityWindowRest":
        rule&&!rule.working.includes(day)&&duty==="off"?"cityWindowHoliday":
        rule&&!rule.working.includes(day)&&duty!=="working"&&!rule.weekdays.includes(new Date(start+8*HOUR).getUTCDay())?"cityWindowRest":
        input.place!=="online"&&mode==="remote"?"cityWindowRemote":
        end<=start?"cityWindowDeadline":"cityWindowBooked";
      return {id,city,duty,unknown,slots,reason};
    });
  };
  const lanes=lanesFor(input.day);
  const start=at(input.day),end=Math.min(start+DAY,input.until?Date.parse(input.until):Infinity);

  const mergeSlots=(slots:Iterable<number>)=>{
    const windows:Interval[]=[];
    for(const cursor of slots){
      const last=windows.at(-1);
      if(last?.[1]===cursor)last[1]+=step;
      else windows.push([cursor,cursor+step]);
    }
    return windows;
  };
  const common=(group:typeof lanes)=>[...group[0]?.slots??[]].filter(slot=>group.every(person=>person.slots.has(slot)));
  const sz=common(lanes.filter(person=>person.city==="SZ")),hk=common(lanes.filter(person=>person.city==="HK"));
  const joint=common(lanes),jointSlots=new Set(joint),availableSlots=new Set(lanes.flatMap(person=>[...person.slots]));
  const copy=(values:number[])=>mergeSlots(values.filter(slot=>!jointSlots.has(slot)));
  const closed=lanes.length&&lanes.every(person=>!person.unknown)?mergeSlots(Array.from({length:Math.max(0,Math.floor((end-start)/step))},
    (_,index)=>start+index*step).filter(slot=>!availableSlots.has(slot))):[];
  let nextDay:string|null=null;
  if(findNext&&lanes.length&&!joint.length&&!lanes.some(person=>person.unknown)){
    for(let offset=1;offset<=14;offset++){
      const day=dateKey(start+offset*DAY);
      if(input.until&&at(day)>=Date.parse(input.until))break;
      if(common(lanesFor(day)).length){nextDay=day;break;}
    }
  }
  return {day:input.day,place:input.place,nextDay,people:lanes.map(({id,city,duty,unknown,reason})=>({id,city,duty,unknown,reason})),
    sz:mergeSlots(sz),hk:mergeSlots(hk),joint:mergeSlots(joint),independent:{sz:copy(sz),hk:copy(hk)},closed};
}
export type WindowResult=Awaited<ReturnType<typeof collaborationWindows>>;

export async function dualCityWeekly(q:Query,c:Context,day:string) {
  const first=at(weekOf(day)[0]),last=first+7*DAY;
  const rows=visible(c);
  const allEvents=ofKind(rows,"event").filter(row=>row.source!=="busy");
  const events=allEvents.filter(row=>row.source!=="busy"&&Date.parse(row.data.end)>first&&Date.parse(row.data.start)<last);
  const scheduled=(place:string,from=first,to=last)=>allEvents.filter(row=>row.data.place===place&&row.data.mode!=="online"&&
    Date.parse(row.data.end)>from&&Date.parse(row.data.start)<to)
    .reduce((sum,row)=>sum+Math.max(0,Math.min(to,Date.parse(row.data.end))-Math.max(from,Date.parse(row.data.start)))/HOUR,0);
  const days=weekOf(day);
  const commute=events.filter(event=>event.data.mode==="hybrid"&&event.data.city==="both");
  const observed=commute.filter(event=>event.source==="guidedTravel");
  const plan=days.map(date=>({date,planned:c.user.settings.cityWork?officeFor(c.user.settings.cityWork,date):"unset",
    actual:c.user.settings.cityWork?.actual[date]??(observed.some(row=>dateKey(Date.parse(row.data.end))===date)?"HK":"unknown")}));
  const handovers=ofKind(rows,"handover").filter(row=>[row.data.expected,row.data.actual,row.data.windowEnd]
    .some(value=>value&&Date.parse(value)>=first&&Date.parse(value)<last));
  const relevantIds=new Set([...events,...handovers].map(row=>row.id));
  const risks=(await risksFor(q,c)).filter(risk=>relevantIds.has(risk.id)&&risk.code==="commute");
  const shifts=(key:"planned"|"actual")=>plan.reduce((count,entry,index)=>{
    const previous=plan[index-1]?.[key],next=entry[key];
    return count+Number((previous==="SZ"||previous==="HK")&&(next==="SZ"||next==="HK")&&previous!==next);
  },0);
  return {plan,szHours:scheduled("SZ"),hkHours:scheduled("HK"),previous:{szHours:scheduled("SZ",first-7*DAY,first),hkHours:scheduled("HK",first-7*DAY,first)},
    plannedTransitions:c.clock===undefined?shifts("planned"):commute.length,
    recordedCityChanges:observed.length|| (plan.some(item=>item.actual==="HK"||item.actual==="SZ")?shifts("actual"):null),
    recordedCommuteMinutes:observed.length?observed.reduce((total,event)=>total+(Date.parse(event.data.end)-Date.parse(event.data.start))/60_000,0):null,
    commuteConflicts:risks.length,completed:handovers.filter(row=>["accepted","connected"].includes(row.data.state)).length,
    waiting:handovers.filter(row=>["waiting","submitted","received"].includes(row.data.state)).length,
    late:handovers.filter(row=>row.data.state==="delayed"||row.data.actual&&row.data.expected&&Date.parse(row.data.actual)>Date.parse(row.data.expected)).length,
    receivedAfterHours:handovers.flatMap(row=>row.data.actual&&row.data.acknowledged&&Date.parse(row.data.acknowledged)>=Date.parse(row.data.actual)?
      [(Date.parse(row.data.acknowledged)-Date.parse(row.data.actual))/HOUR]:[])};
}
export type CityWeeklyResult=Awaited<ReturnType<typeof dualCityWeekly>>;

import {at,dateKey,DAY} from "./holidays";
import { assignedUser,ofKind,type Entry } from "./model";
import { evaluate,plannedTravel,resolveWorking,type Interval,type Risk } from "./schedule";

export type Change = {expected:string|null; windowEnd:string|null};
export type LinkedChange = {id:string;version:number} & (
  {kind:"task";before:{due:string|null};after:{due:string}} |
  {kind:"event";before:{start:string;end:string};after:{start:string;end:string}} |
  {kind:"handover";before:Change;after:Change}
);
export const keys = (risk:Risk)=>[risk.id,risk.code,risk.related??""].join("/");
export const stamp=(value:string|null|undefined)=>value?Date.parse(value):NaN;
function adjustedRows(rows:Entry[],target:Entry<"handover">,change:Change,linked?:LinkedChange) {
  return rows.map(row=>row.id===target.id?{...target,data:{...target.data,...change}}:
    row.id===linked?.id?{...row,data:{...row.data,...linked.after}} as Entry:row);
}
export function compare(rows:Entry[],target:Entry<"handover">,change:Change,now:number,busy:Map<string,Interval[]>,linked?:LinkedChange) {
  const baseline=evaluate(rows,now,busy);
  const adjusted=adjustedRows(rows,target,change,linked);
  const next=evaluate(adjusted,now,busy);
  const old=new Set(baseline.map(keys));
  const remaining=next.filter(risk=>risk.id===target.id);
  const nextTask=ofKind(adjusted,"task").find(task=>task.id===target.data.after);
  const receiver=target.data.receiver??nextTask?.data.assignee??null;
  const team=target.data.protocol?.receiverTeam??nextTask?.data.team??null;
  const receiverRule=resolveWorking(rows,receiver,target.project_id,team,nextTask?.data.city??target.data.city);
  const need=target.data.hours??nextTask?.data.hours??receiverRule?.reviewHours;
  const availableBefore=evaluate(rows.map(row=>row.id===target.id?{...target,data:{...target.data,hours:Infinity}}:row),now,busy)
    .find(risk=>risk.id===target.id&&risk.code==="hours")?.available??null;
  const measured=evaluate(adjusted.map(row=>row.id===target.id?{...target,data:{...target.data,...change,hours:Infinity}}:row),now,busy)
    .find(risk=>risk.id===target.id&&risk.code==="hours")?.available??null;
  const predecessor=ofKind(rows,"task").find(task=>task.id===target.data.before);
  const predecessorReady=target.data.actual||!predecessor||predecessor.data.status==="done";
  const deadlineValid=!nextTask?.data.due||!change.windowEnd||stamp(change.windowEnd)<=stamp(nextTask.data.due);
  const dependenciesValid=linked?.kind!=="task"||!ofKind(adjusted,"task").some(task=>
    task.data.dependencies.includes(linked.id)&&(!task.data.due||stamp(task.data.due)<stamp(linked.after.due)));
  const validated=need!==null&&need!==undefined&&measured!==null&&measured>=need&&Boolean(predecessorReady)&&deadlineValid&&dependenciesValid
    &&(target.data.actual||stamp(change.expected)>=now)&&!next.some(risk=>!old.has(keys(risk))&&risk.id!==target.id)
    &&!remaining.some(risk=>["hours","missing","ruleConflict","dependency","prerequisiteMissing","cityOutsideDelivery"].includes(risk.code));
  const eventImpact=linked?.kind==="event"?{
    before:baseline.filter(risk=>risk.id===linked.id&&risk.code==="commute").length,
    after:next.filter(risk=>risk.id===linked.id&&risk.code==="commute").length,
  }:null;
  let travel: {before:{trips:number;minutes:number};after:{trips:number;minutes:number}}|null=null;
  if(linked?.kind==="event"){
    const event=ofKind(rows,"event").find(item=>item.id===linked.id);
    if(event){
      const member=assignedUser(event.data.assignee,ofKind(rows,"person"))??event.owner;
      const original=at(dateKey(stamp(linked.before.start))),moved=at(dateKey(stamp(linked.after.start)));
      if(Math.abs(original-moved)<=7*DAY){
        const from=Math.min(original,moved),to=Math.max(original,moved)+DAY;
        const before=plannedTravel(rows,member,from,to),after=plannedTravel(adjusted,member,from,to);
        if(before&&after)travel={before,after};
      }
    }
  }
  return {remaining,available:measured,required:need??null,validated:Boolean(validated),impact:{availableBefore,eventImpact,travel}};
}

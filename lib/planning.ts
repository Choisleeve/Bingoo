import { z } from "zod";
import {officeFor} from "./city-work";
import { at, dateKey, DAY, HOUR } from "./holidays";
import { dateTime, ofKind, assignedUser, type Data, type Entry } from "./model";
import { available, evaluate, resolveWorking, type Interval, type Risk } from "./schedule";
import { hash, requireValue } from "./security";
import { audit, canManage, canSee, get, insert, manager, schedulingInput, touch, update, workspaceNow, type Context } from "./workspace";
import type { Query } from "./db";
import { followup } from "./notifications";
import { compare,keys,stamp,type Change,type LinkedChange } from "./plan-comparison";

type Candidate = {impact?:ReturnType<typeof compare>["impact"];type:"earlier"|"review"|"extend"|"moveMeeting"|"batchPlan"|"customPlan";change:Change;before:Change;remaining:Risk[];available:number|null;cost:number;validated:boolean;affected?:string|null;affectedUser?:string|null;requiredUsers?:string[];linked?:LinkedChange};
function meetingFits(rows:Entry[],busy:Map<string,Interval[]>,event:Entry<"event">,linked:Extract<LinkedChange,{kind:"event"}>) {
  const people=ofKind(rows,"person");
  const member=assignedUser(event.data.assignee,people)??event.owner;
  const rule=resolveWorking(rows,member,event.project_id,null,event.data.city);
  if(!rule) return false;
  const start=stamp(linked.after.start),end=stamp(linked.after.end);
  const occupancy=ofKind(rows,"event").filter(row=>row.id!==event.id&&(assignedUser(row.data.assignee,people)??row.owner)===member)
    .map<Interval>(row=>[stamp(row.data.start),stamp(row.data.end)]);
  return (available(start,end,rule,[...occupancy,...busy.get(member)??[]])??0)>=(end-start)/HOUR;
}
function verifyLinked(c:Context,rows:Entry[],busy:Map<string,Interval[]>,linked?:LinkedChange) {
  if(!linked) return null;
  const target=get(c,linked.id,linked.kind);
  manager(c,target.project_id);
  requireValue(target.version===linked.version,"stale",409);
  const data=target.data as {locked:boolean;hard:boolean};
  requireValue(!data.locked&&!data.hard&&target.visibility==="shared","locked",409);
  if(linked.kind==="event") requireValue(stamp(linked.after.start)>=workspaceNow(c)&&stamp(linked.after.end)>stamp(linked.after.start)&&meetingFits(rows,busy,target as Entry<"event">,linked),"noPlan",409);
  if(linked.kind==="task") requireValue(stamp(linked.after.due)>workspaceNow(c),"badTime");
  if(linked.kind==="handover") {
    const batch=target as Entry<"handover">;
    requireValue(batch.data.allowBatch&&batch.data.batch&&!batch.data.actual&&batch.data.state!=="connected","noPlan",409);
    requireValue(compare(rows,batch,linked.after,workspaceNow(c),busy).validated,"noPlan",409);
  }
  return target;
}
const proposalTypes=["earlier","review","extend","moveMeeting","batchPlan","customPlan"] as const;
export const sandboxEdit=z.object({
  expected:dateTime.optional(),windowEnd:dateTime.optional(),linkedStart:dateTime.optional(),linkedEnd:dateTime.optional(),linkedDue:dateTime.optional()
}).strict();
type SandboxEdit=z.infer<typeof sandboxEdit>;
export {proposalTypes};
function affectedMember(c:Context,row:Entry<"handover">,type:Candidate["type"]) {
  const delivery=type==="earlier";
  const task=ofKind(c.rows,"task").find(item=>item.id===(delivery?row.data.before:row.data.after));
  const affected=(delivery?row.data.provider:row.data.receiver)??task?.data.assignee??null;
  const user=assignedUser(affected,ofKind(c.rows,"person"));
  return {affected,affectedUser:c.members.some(member=>member.id===user)?user:null};
}
function approvers(c:Context,row:Entry<"handover">,candidate:Candidate,proposer:string) {
  const relevant=new Set<string>();
  const add=(assignment:string|null|undefined)=>{
    const user=assignedUser(assignment,ofKind(c.rows,"person"));
    if(user&&user!==proposer&&c.members.some(member=>member.id===user)) relevant.add(user);
  };
  if(candidate.type==="earlier"||candidate.change.expected!==candidate.before.expected) add(affectedMember(c,row,"earlier").affected);
  if(candidate.type!=="earlier"||candidate.change.windowEnd!==candidate.before.windowEnd) add(affectedMember(c,row,"review").affected);
  const linked=c.rows.find(item=>item.id===candidate.linked?.id);
  if(linked?.kind==="task") add((linked as Entry<"task">).data.assignee);
  if(linked?.kind==="event") {
    add(linked.owner);add((linked as Entry<"event">).data.assignee);
  }
  if(linked?.kind==="handover") {
    add(affectedMember(c,linked as Entry<"handover">,"earlier").affected);
    add(affectedMember(c,linked as Entry<"handover">,"review").affected);
  }
  return [...relevant].sort();
}
function previewPlan(c:Context,row:Entry<"handover">,option:Candidate&{required:number|null}) {
  const member=affectedMember(c,row,option.type);
  const requiredUsers=approvers(c,row,option,c.user.id);
  const plan={...option,...member,requiredUsers,requiredUser:requiredUsers[0]??null};
  const hashable={...plan};
  delete hashable.impact;
  return {...plan,preview:hash(JSON.stringify(hashable))};
}
function validBatch(c:Context,rows:Entry[],row:Entry<"handover">,change:Change,linked:LinkedChange|undefined,busy:Map<string,Interval[]>) {
  if(linked?.kind!=="handover")return true;
  const sibling=ofKind(rows,"handover").find(item=>item.id===linked.id);
  return Boolean(sibling&&row.data.allowBatch&&row.data.batch&&row.data.after&&row.data.before&&sibling.data.before&&
    sibling.data.before!==row.data.before&&sibling.data.batch!==row.data.batch&&sibling.data.after===row.data.after&&
    stamp(linked.after.windowEnd)<=stamp(row.data.actual??change.expected)&&compare(rows,sibling,linked.after,workspaceNow(c),busy).validated);
}
export async function editCandidate(q:Query,c:Context,target:string,version:number,edit:SandboxEdit,basePreview?:string) {
  const row=get(c,target,"handover") as Entry<"handover">;
  manager(c,row.project_id);
  requireValue(row.version===version,"stale",409);
  requireValue(!row.data.locked&&!row.data.hard&&row.data.state!=="connected","locked",409);
  const base=basePreview?requireValue((await candidates(q,c,target)).find(item=>item.preview===basePreview),"stale",409):undefined;
  const before={expected:row.data.expected,windowEnd:row.data.windowEnd};
  const change={expected:edit.expected??base?.change.expected??before.expected,windowEnd:edit.windowEnd??base?.change.windowEnd??before.windowEnd};
  if(row.data.actual) requireValue(change.expected===before.expected,"locked",409);
  const linked=base?.linked;
  if(edit.linkedDue) {
    requireValue(linked?.kind==="task","invalid");
    if(linked?.kind==="task")linked.after={due:edit.linkedDue};
  }
  if(edit.linkedStart||edit.linkedEnd) {
    requireValue(linked?.kind==="event"||linked?.kind==="handover","invalid");
    if(linked?.kind==="event")linked.after={start:edit.linkedStart??linked.after.start,end:edit.linkedEnd??linked.after.end};
    if(linked?.kind==="handover")linked.after={expected:edit.linkedStart??linked.after.expected,windowEnd:edit.linkedEnd??linked.after.windowEnd};
  }
  const {rows,busy}=await schedulingInput(q,c);
  verifyLinked(c,rows,busy,linked);
  const result=compare(rows,row,change,workspaceNow(c),busy,linked);
  requireValue(result.validated&&validBatch(c,rows,row,change,linked,busy),"noPlan",409);
  const cost=[Math.abs(stamp(change.expected)-stamp(before.expected)),Math.abs(stamp(change.windowEnd)-stamp(before.windowEnd))].reduce((sum,hours)=>sum+(Number.isFinite(hours)?hours/HOUR:0),0);
  return previewPlan(c,row,{type:"customPlan",change,before,linked,cost,...result});
}
export async function candidates(q:Query,c:Context,id:string) {
  const row=get(c,id,"handover") as Entry<"handover">;
  manager(c,row.project_id);
  if(row.data.locked||row.data.hard||row.data.state==="connected") return [];
  const next=ofKind(c.rows,"task").find(task=>task.id===row.data.after);
  const end=row.data.windowEnd??next?.data.due;
  if(!row.data.expected||!end) return [];
  const now=workspaceNow(c), {rows,busy}=await schedulingInput(q,c);
  const before={expected:row.data.expected,windowEnd:row.data.windowEnd};
  const options:(Candidate&{required:number|null})[]=[];
  const evaluateOption=(type:Candidate["type"],change:Change,cost:number,linked?:LinkedChange)=>{
    const result=compare(rows,row,change,now,busy,linked);
    if(result.validated) options.push({type,change,before,cost,linked,...result});
  };
  const people=ofKind(rows,"person");
  const receiver=assignedUser(row.data.receiver??next?.data.assignee,people);
  for(const hours of [1,2,4,8,24,48]) {
    const time=stamp(row.data.expected)-hours*HOUR;
    if(row.data.actual||time<now) continue;
    evaluateOption("earlier",{expected:row.data.expected?new Date(time).toISOString():null,windowEnd:end},hours);
  }
  for(const hours of [1,2,4,24,48]) {
    const until=new Date(stamp(end)+hours*HOUR).toISOString();
    const change={expected:row.data.expected,windowEnd:until};
    if(next?.data.due&&stamp(until)>stamp(next.data.due)) {
      if(next.visibility!=="shared"||next.data.locked||next.data.hard||!canManage(c,next.project_id)||assignedUser(next.data.assignee,people)!==receiver) continue;
      evaluateOption("extend",change,hours,{id:next.id,version:next.version,kind:"task",before:{due:next.data.due},after:{due:until}});
    } else evaluateOption(hours<24?"review":"extend",change,hours);
  }
  const windowStart=stamp(row.data.actual??row.data.expected),windowEnd=stamp(end);
  if(receiver) for(const event of ofKind(rows,"event").filter(event=>
    event.visibility==="shared"&&!event.data.locked&&!event.data.hard&&stamp(event.data.start)>now&&
    stamp(event.data.start)<windowEnd&&stamp(event.data.end)>windowStart&&canManage(c,event.project_id)&&
    (assignedUser(event.data.assignee,people)??event.owner)===receiver).slice(0,6)) {
    const duration=stamp(event.data.end)-stamp(event.data.start);
    const participants=event.owner===receiver||event.owner===c.user.id;
    if(!participants||duration<=0)continue;
    for(const offset of [0,1,2,3,4,5,6,7]) {
      const day=dateKey(windowEnd+offset*DAY);
      for(const hour of ["09:00","10:00","11:00","13:00","14:00","15:00","16:00","17:00"]) {
        const start=at(day,hour);
        if(start<windowEnd||start<=now) continue;
        const linked:LinkedChange={kind:"event",id:event.id,version:event.version,before:{start:event.data.start,end:event.data.end},
          after:{start:new Date(start).toISOString(),end:new Date(start+duration).toISOString()}};
        if(!meetingFits(rows,busy,event,linked))continue;
        evaluateOption("moveMeeting",{expected:row.data.expected,windowEnd:row.data.windowEnd},(start-stamp(event.data.start))/HOUR,linked);
      }
    }
  }
  const memberRule=resolveWorking(rows,receiver,row.project_id,row.data.protocol?.receiverTeam??next?.data.team??null,next?.data.city??row.data.city);
  if(row.data.allowBatch&&memberRule?.batchReview!==false&&row.data.batch&&row.data.after&&row.data.before&&windowStart>now) {
    const siblings=ofKind(rows,"handover").filter(item=>item.id!==row.id&&item.project_id===row.project_id&&item.visibility==="shared"&&
      item.data.allowBatch&&item.data.batch&&item.data.batch!==row.data.batch&&item.data.after===row.data.after&&item.data.before&&
      item.data.before!==row.data.before&&!item.data.locked&&!item.data.hard&&!item.data.actual&&item.data.state!=="connected"&&
      item.data.hours!==null&&row.data.hours!==null&&canManage(c,item.project_id));
    for(const sibling of siblings.slice(0,8)) {
      for(const hours of [4,8,24,48,72,96]) {
        const early=windowStart-hours*HOUR;
        if(early<=now)continue;
        const linked:LinkedChange={id:sibling.id,version:sibling.version,kind:"handover",
          before:{expected:sibling.data.expected,windowEnd:sibling.data.windowEnd},
          after:{expected:new Date(early).toISOString(),windowEnd:new Date(windowStart).toISOString()}};
        for(const option of [{change:{expected:row.data.expected,windowEnd:end},cost:hours},
          ...options.filter(option=>option.type==="review"&&!option.linked).map(item=>({change:item.change,cost:hours+item.cost}))]) {
          if(validBatch(c,rows,row,option.change,linked,busy))evaluateOption("batchPlan",option.change,option.cost,linked);
        }
      }
    }
  }
  const project=ofKind(rows,"project").find(item=>item.id===row.project_id);
  const baseScore=(option:Candidate)=>{
    const priority=project?.data.priority??3;
    const strategy=project?.data.strategy!=="balanced"&&project?.data.strategy?project.data.strategy:c.space.strategy;
    if(strategy==="delivery") return option.cost+(option.type==="earlier"?0:5*priority);
    if(strategy==="stability") return option.cost+(option.type==="earlier"||option.type==="moveMeeting"?7:0);
    if(strategy==="workload") return option.cost-(option.available??0)*2;
    if(strategy==="life"&&option.change.windowEnd) return option.cost+(stamp(option.change.windowEnd)-at(dateKey(stamp(option.change.windowEnd)),"18:00")>0?12:0);
    return option.cost+(option.type==="extend"?priority:0);
  };
  const reusable=ofKind(c.rows,"proposal").filter(prior=>{
    if(prior.data.status!=="applied"||!(prior.data.execution as {confirmedAcceptance?:boolean}|undefined)?.confirmedAcceptance||!canSee(c,prior))return false;
    const memory=ofKind(c.rows,"memory").find(item=>item.id===prior.data.memoryId);
    if(!memory?.data.enabled||!canSee(c,memory))return false;
    const currentTeam=row.data.protocol?.receiverTeam??next?.data.team??ofKind(c.rows,"team").find(team=>
      team.data.members.some(member=>assignedUser(member,people)===receiver))?.id;
    return memory.data.scope==="project"&&memory.data.target===row.project_id||
      memory.data.scope==="team"&&memory.data.target===currentTeam;
  });
  const score=(option:Candidate)=>{
    const practice=reusable.some(prior=>(prior.data.candidate as Candidate).type===option.type)?2:0;
    const profile=memberRule?.officePlan;
    if(!profile)return baseScore(option)-practice;
    const travel=option.impact?.travel;
    const sameCityPreference=profile.cluster||profile.keepSameCityDays;
    const trips=travel?.after.trips??0;
    const travelPenalty=travel?Math.max(0,(travel.after.minutes-travel.before.minutes)/60):0;
    const tripPenalty=profile.maxTrips===null?0:Math.max(0,trips-profile.maxTrips);
    const time=stamp(option.change.expected);
    const planned=Number.isFinite(time)?officeFor(profile,dateKey(time)):"unset";
    const extraChange=option.type==="moveMeeting"&&profile.remoteFirst&&planned==="remote"?2:0;
    return baseScore(option)+(sameCityPreference?travelPenalty:0)+tripPenalty+extraChange-practice;
  };
  const sorted=options.sort((a,b)=>score(a)-score(b));
  return proposalTypes.flatMap(type=>{const first=sorted.find(option=>option.type===type);return first?[first]:[];}).sort((a,b)=>score(a)-score(b))
    .map(option=>previewPlan(c,row,option));
}
export type OverlapOption =
  | {type:"rescheduleEvent";target:string;version:number;start:string;end:string}
  | {type:"moveMeeting";target:string;preview:string;start:string;end:string};

export async function overlapOptions(q:Query,c:Context,target:string):Promise<OverlapOption[]> {
  const event=get(c,target,"event") as Entry<"event">;
  if(event.visibility!=="shared"&&event.owner!==c.user.id)return [];
  const {rows,busy}=await schedulingInput(q,c);
  const now=workspaceNow(c), start=stamp(event.data.start), end=stamp(event.data.end);
  const risks=evaluate(rows,now,busy);
  if(!risks.some(risk=>risk.code==="overlap"&&(risk.id===event.id||risk.related===event.id)))return [];
  if(start<=now)return [];
  const conflicts=new Set([event.id,...risks.filter(risk=>risk.code==="overlap"&&(risk.id===event.id||risk.related===event.id))
    .map(risk=>risk.id===event.id?risk.related:risk.id)]);
  if(event.visibility==="shared"){
    const events=ofKind(rows,"event").filter(item=>conflicts.has(item.id)&&item.visibility==="shared");
    const tasks=ofKind(rows,"task");
    const targets=ofKind(rows,"handover").filter(row=>{
      if(!canManage(c,row.project_id)||row.data.locked||row.data.hard||row.data.state==="connected")return false;
      const deadline=stamp(row.data.windowEnd??tasks.find(task=>task.id===row.data.after)?.data.due);
      const delivery=stamp(row.data.actual??row.data.expected);
      return events.some(item=>stamp(item.data.start)<deadline&&stamp(item.data.end)>delivery);
    }).slice(0,6);
    for(const row of targets){
      const plan=(await candidates(q,c,row.id)).find(option=>option.type==="moveMeeting"&&option.linked?.kind==="event"&&conflicts.has(option.linked.id));
      if(plan?.linked?.kind==="event")return [{type:"moveMeeting",target:row.id,preview:plan.preview,...plan.linked.after}];
    }
    return [];
  }
  if(event.owner!==c.user.id||event.project_id||event.data.assignee&&event.data.assignee!==c.user.id||event.data.locked||event.data.hard||end<=start)return [];
  for(let day=0;day<=7;day++){
    for(const hour of ["09:00","10:00","11:00","13:00","14:00","15:00","16:00","17:00"]){
      const candidateStart=at(dateKey(start+day*DAY),hour);
      if(candidateStart<=start)continue;
      const after={start:new Date(candidateStart).toISOString(),end:new Date(candidateStart+end-start).toISOString()};
      const linked={id:event.id,kind:"event" as const,version:event.version,before:{start:event.data.start,end:event.data.end},after};
      if(!meetingFits(rows,busy,event,linked))continue;
      const changed=rows.map(row=>row.id===event.id?{...event,data:{...event.data,...after}}:row);
      if(evaluate(changed,now,busy).some(risk=>["overlap","commute","ruleConflict"].includes(risk.code)&&(risk.id===event.id||risk.related===event.id)))continue;
      return [{type:"rescheduleEvent",target:event.id,version:event.version,...after}];
    }
  }
  return [];
}
export const planOrigin=z.enum(["manual","ai"]);
export const draftReference=z.object({id:z.uuid(),version:z.number().int().positive()});
type DraftReference=z.infer<typeof draftReference>;
type PlanOrigin=z.infer<typeof planOrigin>;

function verifiedInsight(c:Context,id:string|undefined,target:string,version:number) {
  if(!id)return;
  const row=get(c,id,"insight") as Entry<"insight">;
  requireValue(row.owner===c.user.id&&row.data.target===target,"forbidden",403);
  requireValue(row.data.version===version,"planStale",409);
  return row.id;
}

export async function savePlanDraft(q:Query,c:Context,target:string,version:number,edit:SandboxEdit,origin:PlanOrigin,basePreview?:string,draft?:DraftReference,revises?:DraftReference,insightId?:string) {
  const row=get(c,target,"handover") as Entry<"handover">;
  manager(c,row.project_id);
  requireValue(row.version===version,"stale",409);
  const previous=draft?get(c,draft.id,"proposal") as Entry<"proposal">:null;
  if(previous) {
    requireValue(previous.owner===c.user.id&&previous.data.status==="draft"&&previous.data.target===target,"forbidden",403);
    requireValue(previous.version===draft?.version,"stale",409);
  }
  const revision=(previous?.data.revises??revises) as DraftReference|undefined;
  if(revision) {
    const source=get(c,revision.id,"proposal") as Entry<"proposal">;
    requireValue(source.data.target===target&&["awaiting","ready"].includes(String(source.data.status))&&source.version===revision.version,"stale",409);
  }
  const data={target,expectedVersion:version,edit,basePreview,origin,status:"draft",revises:revision,insightId:verifiedInsight(c,insightId,target,version)??previous?.data.insightId};
  const result=previous?await update(q,c,previous,data,"scheduler"):await insert(q,c,"proposal",data,{project:row.project_id,source:"scheduler",visibility:"private"});
  await touch(q,c);
  return result;
}
export async function propose(q:Query,c:Context,target:string,option:string,version:number,preview:string,edit?:SandboxEdit,basePreview?:string,origin:PlanOrigin="manual",draft?:DraftReference,revises?:DraftReference,insightId?:string) {
  const row=get(c,target,"handover") as Entry<"handover">;
  manager(c,row.project_id);
  requireValue(row.version===version,"stale",409);
  const options=option==="customPlan"?[await editCandidate(q,c,target,version,requireValue(edit),basePreview)]:await candidates(q,c,target);
  const candidate=requireValue(options.find(item=>item.type===option&&item.preview===preview),"stale",409);
  const tasks=ofKind(c.rows,"task").filter(task=>[row.data.before,row.data.after].includes(task.id));
  const {requiredUser,requiredUsers}=candidate;
  const reviewers=c.members.filter(member=>requiredUsers.includes(member.id)).map(member=>({...c,space:{...c.space,role:member.role},user:{...c.user,id:member.id}}));
  for(const reviewer of reviewers) {
    requireValue(canSee(reviewer,row),"reviewerAccess",409);
    if(candidate.linked) requireValue(canSee(reviewer,get(c,candidate.linked.id)),"reviewerAccess",409);
  }
  const histories=ofKind(c.rows,"memory").filter(memory=>canSee(c,memory)&&reviewers.every(reviewer=>canSee(reviewer,memory))).filter(memory=>
    (memory.data.scope==="project"&&memory.data.target===row.project_id)||
    (memory.data.scope==="team"&&tasks.some(task=>task.data.team===memory.data.target))||
    (memory.data.scope==="personal"&&memory.owner===c.user.id&&memory.data.title.toLowerCase().split(/[\s，、]+/).some(word=>word.length>1&&row.data.title.toLowerCase().includes(word))))
    .slice(0,5).map(memory=>{
      const prior=ofKind(c.rows,"proposal").find(item=>item.data.memoryId===memory.id&&canSee(c,item));
      const precedent=(prior?.data.candidate as {type?:string}|undefined)?.type;
      return {id:memory.id,title:memory.data.title,rule:memory.data.enabled?memory.data.rule:"",outcome:memory.data.outcome,
        needsReview:Boolean(precedent&&!options.some(option=>option.type===precedent))};
    });
  const saved=draft?get(c,draft.id,"proposal") as Entry<"proposal">:null;
  if(saved) {
    requireValue(saved.owner===c.user.id&&saved.data.status==="draft"&&saved.data.target===target,"forbidden",403);
    requireValue(saved.version===draft?.version,"stale",409);
  }
  const revision=(saved?.data.revises??revises) as DraftReference|undefined;
  if(revision) {
    const prior=get(c,revision.id,"proposal") as Entry<"proposal">;
    requireValue(prior.data.target===target&&["awaiting","ready"].includes(String(prior.data.status))&&prior.version===revision.version,"stale",409);
    await update(q,c,prior,{...prior.data,status:"superseded"},"scheduler");
  }
  const proposalData={target,expectedVersion:row.version,candidate,requiredUser,requiredUsers,approvals:[],status:requiredUsers.length?"awaiting":"ready",histories,origin:saved?.data.origin??origin,revises:revision,basePreview,insightId:verifiedInsight(c,insightId,target,version)??saved?.data.insightId};
  const proposal=saved?await update(q,c,saved,proposalData,"scheduler",row.project_id,row.visibility):
    await insert(q,c,"proposal",proposalData,{project:row.project_id,source:"scheduler",visibility:row.visibility});
  for(const reviewer of requiredUsers) await insert(q,c,"notification",{category:"decision",target:proposal.id,read:false},{owner:reviewer,project:row.project_id,visibility:"private",source:"scheduler"});
  await touch(q,c);
  return proposal;
}
export async function decide(q:Query,c:Context,id:string,version:number,action:"approve"|"reject"|"apply") {
  const proposal=get(c,id,"proposal") as Entry<"proposal">;
  requireValue(proposal.version===version,"stale",409);
  const {requiredUser,status,target,expectedVersion,candidate}=proposal.data as {requiredUser:string|null;status:string;target:string;expectedVersion:number;candidate:Candidate};
  const requiredUsers=(proposal.data.requiredUsers as string[]|undefined)??(requiredUser?[requiredUser]:[]);
  const approved=(proposal.data.approvals as {user:string;at:string}[]|undefined)??[];
  if(action==="approve") {
    requireValue(requiredUsers.includes(c.user.id)&&status==="awaiting"&&!approved.some(member=>member.user===c.user.id),"forbidden",403);
    const current=get(c,target,"handover");
    requireValue(current.version===expectedVersion,"stale",409);
    if(candidate.linked) requireValue(get(c,candidate.linked.id,candidate.linked.kind).version===candidate.linked.version,"stale",409);
    const approvals=[...approved,{user:c.user.id,at:new Date(workspaceNow(c)).toISOString()}];
    await update(q,c,proposal,{...proposal.data,approvals,status:approvals.length===requiredUsers.length?"ready":"awaiting"},"member");
  } else if(action==="reject") {
    requireValue(["awaiting","ready"].includes(status)&&(requiredUsers.includes(c.user.id)||canManage(c,proposal.project_id)),"forbidden",403);
    await update(q,c,proposal,{...proposal.data,status:"rejected"},"member");
  } else {
    manager(c,proposal.project_id);
    requireValue(status==="ready","approvalRequired",409);
    const row=get(c,target,"handover") as Entry<"handover">;
    requireValue(row.version===expectedVersion,"stale",409);
    requireValue(!row.data.locked&&!row.data.hard&&row.data.state!=="connected","locked",409);
    const member=affectedMember(c,row,candidate.type);
    if(candidate.affectedUser!==undefined) requireValue(member.affectedUser===candidate.affectedUser&&member.affected===candidate.affected,"stale",409);
    if(proposal.data.requiredUsers) requireValue(JSON.stringify(approvers(c,row,candidate,proposal.owner))===JSON.stringify(requiredUsers),"stale",409);
    const {rows,busy}=await schedulingInput(q,c);
    const linked=verifyLinked(c,rows,busy,candidate.linked);
    requireValue(compare(rows,row,candidate.change,workspaceNow(c),busy,candidate.linked).validated&&validBatch(c,rows,row,candidate.change,candidate.linked,busy),"noPlan",409);
    let linkedVersion:number|undefined;
    if(linked&&candidate.linked) linkedVersion=(await update(q,c,linked,{...linked.data,...candidate.linked.after},"scheduler")).version;
    const updated=await update(q,c,row,{...row.data,...candidate.change},"scheduler");
    const log=await audit(q,c,"applied",updated,row);
    if(linkedVersion) await update(q,c,log,{...log.data,linked:{...candidate.linked,version:linkedVersion}},"scheduler");
    const applied=await update(q,c,proposal,{...proposal.data,status:"applied",appliedAt:new Date(workspaceNow(c)).toISOString(),auditId:log.id},"member");
    for(const owner of new Set([proposal.owner,...requiredUsers])) {
      await followup(q,c,owner,"planExecutionFollowup",applied,log.id);
    }
  }
  await touch(q,c);
}
export async function undo(q:Query,c:Context,id:string) {
  const log=get(c,id,"audit") as Entry<"audit">;
  const {target,appliedVersion,previous,action,linked}=log.data as {target:string;appliedVersion:number;previous:Data<"handover">;action:string;linked?:LinkedChange};
  requireValue(action==="applied","invalid");
  const row=get(c,target,"handover") as Entry<"handover">;
  manager(c,row.project_id);
  requireValue(row.version===appliedVersion,"stale",409);
  requireValue(!row.data.locked&&!row.data.hard,"locked",409);
  const {rows,busy}=await schedulingInput(q,c);
  const other=linked?get(c,linked.id,linked.kind):null;
  if(linked&&other) {
    manager(c,other.project_id);
    requireValue(other.version===linked.version,"stale",409);
    requireValue(!(other.data as {locked:boolean}).locked&&!(other.data as {hard:boolean}).hard,"locked",409);
  }
  const affected=evaluate(rows.map(item=>item.id===target?{...row,data:previous}:item.id===linked?.id?{...item,data:{...item.data,...linked.before}} as Entry:item),workspaceNow(c),busy);
  const oldRisks=new Set(evaluate(rows,workspaceNow(c),busy).map(keys));
  requireValue(!affected.some(risk=>risk.id!==row.id&&!oldRisks.has(keys(risk))),"noPlan",409);
  if(other&&linked) await update(q,c,other,{...other.data,...linked.before},"rollback");
  const reverted=await update(q,c,row,previous,"rollback");
  await audit(q,c,"reverted",reverted,row);
  await update(q,c,log,{...log.data,reverted:true},"rollback");
  const proposal=ofKind(c.rows,"proposal").find(item=>item.data.auditId===id);
  if(proposal) {
    await update(q,c,proposal,{...proposal.data,status:"reverted"},"rollback");
    for(const request of ofKind(c.rows,"followup").filter(item=>item.data.target===proposal.id&&item.data.category==="planExecutionFollowup"&&item.data.status!=="resolved")) {
      await update(q,c,request,{...request.data,status:"resolved"},"rollback");
    }
    const memory=ofKind(c.rows,"memory").find(item=>item.id===proposal.data.memoryId);
    if(memory) await update(q,c,memory,{...memory.data,enabled:false},"rollback");
  }
  await touch(q,c);
}

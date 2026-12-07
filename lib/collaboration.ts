import {experienceGroup} from "./city-language";
import type { Query } from "./db";
import { assignedUser, ofKind, schemas, type Entry } from "./model";
import { requireValue } from "./security";
import { canManage, canSee, get, insert, manager, risksFor, touch, update, visible, workspaceNow, type Context } from "./workspace";

export async function negotiate(q:Query,c:Context,target:string,message:string) {
  const handover=get(c,target,"handover") as Entry<"handover">;
  manager(c,handover.project_id);
  const people=ofKind(c.rows,"person");
  const participants=[...new Set([c.user.id,assignedUser(handover.data.provider,people),assignedUser(handover.data.receiver,people)]
    .filter((user):user is string=>Boolean(user&&c.members.some(member=>member.id===user))))];
  for(const member of c.members.filter(member=>participants.includes(member.id))) {
    requireValue(canSee({...c,user:{...c.user,id:member.id},space:{...c.space,role:member.role}},handover),"reviewerAccess",409);
  }
  requireValue(!ofKind(c.rows,"negotiation").some(row=>row.data.target===target&&row.data.status==="open"),"negotiationExists",409);
  const result=await insert(q,c,"negotiation",{target,participants,status:"open",messages:[{user:c.user.id,message,at:new Date(workspaceNow(c)).toISOString()}]},
    {project:handover.project_id});
  for(const owner of participants.filter(user=>user!==c.user.id)) {
    await insert(q,c,"notification",{category:"negotiation",target:result.id,read:false},{owner,project:result.project_id,visibility:"private"});
  }
  await touch(q,c);
  return result;
}
export async function respondNegotiation(q:Query,c:Context,id:string,version:number,message:string,close:boolean,stance?:"accept"|"decline"|"conditions") {
  const row=get(c,id,"negotiation") as Entry<"negotiation">;
  requireValue(row.version===version&&row.data.status==="open","stale",409);
  if(close) manager(c,row.project_id);
  if(stance)requireValue(!close&&Array.isArray(row.data.participants)&&row.data.participants.includes(c.user.id),"forbidden",403);
  const messages=row.data.messages as {user:string;message:string;at:string}[];
  requireValue(messages.length<100,"tooLarge",409);
  const result=await update(q,c,row,{...row.data,status:close?"resolved":"open",messages:[...messages,{user:c.user.id,message,at:new Date(workspaceNow(c)).toISOString(),stance}]},"member");
  const owners=[...new Set([row.owner,...row.data.participants as string[]])].filter(owner=>owner!==c.user.id);
  for(const owner of owners) await insert(q,c,"notification",{category:"negotiation",target:id,read:false},{owner,project:row.project_id,visibility:"private"});
  await touch(q,c);
  return result;
}
export async function followupAction(q:Query,c:Context,id:string,version:number,action:"acknowledge"|"reply"|"resolve",message?:string) {
  const row=get(c,id,"followup") as Entry<"followup">;
  requireValue(row.version===version,"stale",409);
  const data=row.data as {status:string;target:string;responses?:{user:string;message:string;at:string}[]};
  requireValue(data.status!=="resolved","stale",409);
  if(action==="resolve") manager(c,row.project_id);
  else requireValue(row.owner===c.user.id,"forbidden",403);
  const status=action==="resolve"?"resolved":action==="reply"?"answered":"acknowledged";
  requireValue(action!=="acknowledge"||data.status==="open","stale",409);
  const responses=data.responses??[];
  requireValue(responses.length<50&&(action!=="reply"||Boolean(message)),"invalid");
  const result=await update(q,c,row,{...data,...row.data,status,responses:message?[...responses,{user:c.user.id,message,at:new Date(workspaceNow(c)).toISOString()}]:responses},"member");
  const recipient=action==="resolve"?row.owner:c.space.owner;
  if(recipient!==c.user.id&&action!=="acknowledge") {
    await insert(q,c,"notification",{category:"followup",target:id,read:false},{owner:recipient,project:row.project_id,visibility:"private"});
  }
  await touch(q,c);
  return result;
}
export async function feedbackFollowups(q:Query,c:Context,target:string,note:string) {
  for(const row of ofKind(c.rows,"followup").filter(entry=>entry.data.target===target&&entry.data.status!=="resolved"&&
    (entry.owner===c.user.id||canManage(c,entry.project_id)))) {
    const responses=(row.data.responses as unknown[]|undefined)??[];
    await update(q,c,row,{...row.data,status:"answered",responses:[...responses,{user:c.user.id,message:note,at:new Date(workspaceNow(c)).toISOString()}].slice(-50)},"member");
  }
}

export async function recordOutcome(q:Query,c:Context,id:string,version:number,outcome:string,rule:string,activate=false) {
  const proposal=get(c,id,"proposal") as Entry<"proposal">;
  manager(c,proposal.project_id);
  requireValue(proposal.version===version&&proposal.data.status==="applied","stale",409);
  const target=get(c,String(proposal.data.target),"handover") as Entry<"handover">;
  const candidate=proposal.data.candidate as {type:string;change:{expected:string|null;windowEnd:string|null};available?:number;required?:number;remaining?:unknown[]};
  const plannedDelivery=candidate.change.expected;
  const actualDelivery=target.data.actual;
  const deliveryDelta=plannedDelivery&&actualDelivery?Math.round((Date.parse(actualDelivery)-Date.parse(plannedDelivery))/60000):null;
  const receivingTeam=ofKind(c.rows,"team").find(team=>team.id===target.data.protocol?.receiverTeam||
    team.data.members.some(member=>assignedUser(member,ofKind(c.rows,"person"))===assignedUser(target.data.receiver,ofKind(c.rows,"person"))));
  const existing=typeof proposal.data.memoryId==="string"?get(c,proposal.data.memoryId,"memory") as Entry<"memory">:null;
  const data=schemas.memory.parse({...existing?.data,title:target.data.title,scope:receivingTeam?"team":proposal.project_id?"project":"personal",
    target:receivingTeam?.id??proposal.project_id,decision:JSON.stringify(candidate.change),outcome,rule,
    cityGroup:existing?.data.cityGroup??experienceGroup(outcome+" "+rule+" "+target.data.title)??"handover",
    enabled:Boolean(rule&&(activate||existing?.data.rule===rule&&existing?.data.enabled))});
  const memory=existing?await update(q,c,existing,data,"scheduler"):await insert(q,c,"memory",data,{project:proposal.project_id,visibility:proposal.project_id?"shared":"private",source:"scheduler"});
  const execution={target:target.id,plannedDelivery,actualDelivery,deliveryDelta,confirmedAt:target.data.acknowledged,state:target.data.state,
    beforeRiskHours:candidate.required??null,forecastReviewHours:candidate.available??null,
    confirmedAcceptance:["accepted","connected"].includes(target.data.state)&&Boolean(actualDelivery)};
  const updated=await update(q,c,proposal,{...proposal.data,outcome,execution,memoryId:memory.id},"member");
  await feedbackFollowups(q,c,id,outcome);
  await touch(q,c);
  return updated;
}

export async function coordinationBrief(q:Query,c:Context) {
  const rows=visible(c),risks=await risksFor(q,c);
  const person=(value:string|null)=>assignedUser(value,ofKind(rows,"person"))===c.user.id;
  const projects=ofKind(rows,"project").filter(row=>!row.data.archived).map(project=>{
    const tasks=ofKind(rows,"task").filter(row=>row.project_id===project.id&&row.data.status!=="done"&&(canManage(c,project.id)||person(row.data.assignee)));
    const transfers=ofKind(rows,"handover").filter(row=>row.project_id===project.id&&row.data.state!=="connected"&&(canManage(c,project.id)||person(row.data.provider)||person(row.data.receiver)));
    const decisions=ofKind(rows,"proposal").filter(row=>row.project_id===project.id&&
      (canManage(c,project.id)?["awaiting","ready"].includes(String(row.data.status)):
        row.data.status==="awaiting"&&!((row.data.approvals as {user:string}[]|undefined)??[]).some(item=>item.user===c.user.id)));
    const attention=[...tasks,...transfers];
    return {id:project.id,title:project.data.title,tasks:tasks.length,handovers:transfers.length,decisions:decisions.length,
      risks:risks.filter(risk=>attention.some(row=>row.id===risk.id)).length};
  }).filter(row=>row.tasks||row.handovers||row.decisions);
  return {role:c.space.role,projects};
}

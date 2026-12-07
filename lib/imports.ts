import { randomUUID } from "node:crypto";
import type { Query } from "./db";
import { ofKind, schemas, type Entry } from "./model";
import { hash, requireValue } from "./security";
import { draftSchema } from "./zhihu";
import { get, insert, manager, schedulingInput, touch, update, validateRecord, workspaceNow, type Context } from "./workspace";
import {evaluate,hasCycle} from "./schedule";

const normalize=(label:string)=>label.normalize("NFKC").trim().toLowerCase();
export async function checkProjectDraft(q:Query,c:Context,id:string,version:number,input:unknown) {
  const row=get(c,id,"draft") as Entry<"draft">;
  manager(c);
  requireValue(row.owner===c.user.id&&row.data.agentProject===true,"forbidden",403);
  requireValue(row.version===version&&row.data.status==="draft","stale",409);
  const draft=draftSchema.parse(input);
  const taskIds=new Map(draft.tasks.map(item=>[normalize(item.title),randomUUID()]));
  requireValue(taskIds.size===draft.tasks.length,"mergeRequired",409);
  const person=(name:string|null)=>{
    if(!name)return null;
    const key=normalize(name);
    const matched=ofKind(c.rows,"person").find(person=>normalize(person.data.title)===key);
    const users=c.members.filter(member=>normalize(member.name)===key);
    return matched?.id??(users.length===1?users[0].id:null);
  };
  const base={workspace_id:c.space.id,project_id:null,owner:c.user.id,version:1,visibility:"private" as const,source:"agent",created_at:"",updated_at:""};
  const taskRows=draft.tasks.map((item):Entry<"task">=>({...base,kind:"task",id:taskIds.get(normalize(item.title))!,
    data:schemas.task.parse({title:item.title,city:item.city,assignee:person(item.assignee),hours:item.hours,due:item.due,percent:item.percent,
      dependencies:item.dependencies.map(dependency=>requireValue(taskIds.get(normalize(dependency)),"badReference"))})}));
  requireValue(!hasCycle(taskRows),"cycle");
  const transfers=draft.handovers.map((item):Entry<"handover">=>({...base,kind:"handover",id:randomUUID(),
    data:schemas.handover.parse({title:item.title,provider:person(item.provider),receiver:person(item.receiver),hours:item.hours,
      expected:item.expected,windowEnd:item.windowEnd,before:item.before?requireValue(taskIds.get(normalize(item.before)),"badReference"):null,
      after:item.after?requireValue(taskIds.get(normalize(item.after)),"badReference"):null})}));
  const schedule=await schedulingInput(q,c);
  const risks=evaluate([...schedule.rows,...taskRows,...transfers],workspaceNow(c),schedule.busy);
  return [...taskRows,...transfers].flatMap(task=>{
    const found=risks.filter(risk=>risk.id===task.id).filter(risk=>risk.code!=="dependency").map(({code,available,required})=>({code,available,required}));
    if(task.kind==="task"&&task.data.due&&task.data.dependencies.some(dep=>{
      const parent=taskRows.find(item=>item.id===dep);
      return parent?.data.due&&Date.parse(parent.data.due)>=Date.parse(task.data.due!);
    }))found.push({code:"draftDeadlineOrder",available:undefined,required:undefined});
    return found.length?[{title:task.data.title,risks:found}]:[];
  });
}
export async function confirmDraft(q:Query,c:Context,id:string,version:number,input:unknown,target:string|null,merge:boolean) {
  const row=get(c,id,"draft") as Entry<"draft">;
  manager(c,target);
  requireValue(row.owner===c.user.id,"forbidden",403);
  requireValue(row.version===version&&row.data.status==="draft","stale",409);
  const draft=draftSchema.parse(input);
  const report=String(row.data.report);
  requireValue([...draft.tasks,...draft.members,...draft.handovers,...draft.rules].every(item=>report.includes(item.evidence)),"invalid");
  const title=requireValue(draft.project??(target?"existing":null),"projectRequired");
  const source=row.data.agentProject===true?"agent":"zhihu";
  const existing=target?get(c,target,"project"):ofKind(c.rows,"project").find(project=>normalize(project.data.title)===normalize(title));
  if(row.data.agentProject===true)requireValue(!existing,"mergeRequired",409);
  if(existing) {manager(c,existing.id);requireValue(merge,"mergeRequired",409);}
  const project=existing??await insert(q,c,"project",schemas.project.parse({title,notes:draft.goal??""}),{source});
  const members=new Map(ofKind(c.rows,"person").map(member=>[normalize(member.data.title),member.id]));
  for(const member of draft.members) {
    const key=normalize(member.name);
    if (members.has(key)) continue;
    const person=await insert(q,c,"person",schemas.person.parse({title:member.name,city:member.city}),{source});
    members.set(key,person.id);
  }
  const member=(label:string|null)=>{
    if(!label)return null;
    const key=normalize(label);
    const native=c.members.filter(member=>normalize(member.name)===key);
    return members.get(key)??(source==="agent"&&native.length===1?native[0].id:null);
  };
  const current=ofKind(c.rows,"task").filter(task=>task.project_id===project.id);
  const tasks=new Map(current.map(task=>[normalize(task.data.title),task.id]));
  requireValue(new Set(draft.tasks.map(task=>normalize(task.title))).size===draft.tasks.length,"mergeRequired",409);
  for(const task of draft.tasks) if(!tasks.has(normalize(task.title))) tasks.set(normalize(task.title),randomUUID());
  for(const task of draft.tasks) {
    const id=tasks.get(normalize(task.title))!;
    const old=current.find(item=>item.id===id);
    if (old) requireValue(merge&&!old.data.locked&&!old.data.hard,"locked",409);
    const data=schemas.task.parse({...old?.data,title:task.title,city:task.city,due:task.due??old?.data.due,
      hours:task.hours??old?.data.hours,percent:task.percent??old?.data.percent,assignee:member(task.assignee)??old?.data.assignee,
      milestone:task.milestone||old?.data.milestone,dependencies:[]});
    if(old) await update(q,c,old,data,source);
    else await insert(q,c,"task",data,{id,project:project.id,source});
    await insert(q,c,"feedback",{target:id,note:task.evidence},{project:project.id,source});
  }
  for(const task of draft.tasks) {
    const id=tasks.get(normalize(task.title))!;
    const item=get(c,id,"task") as Entry<"task">;
    const dependencies=task.dependencies.length?task.dependencies.map(label=>requireValue(tasks.get(normalize(label)),"badReference")):
      current.find(old=>old.id===id)?.data.dependencies??[];
    const data={...item.data,dependencies};
    validateRecord(c,"task",data,project.id,id);
    await update(q,c,item,data,source);
  }
  for(const handover of draft.handovers) {
    const old=ofKind(c.rows,"handover").find(item=>item.project_id===project.id&&normalize(item.data.title)===normalize(handover.title));
    const data=schemas.handover.parse({...old?.data,title:handover.title,provider:member(handover.provider)??old?.data.provider,
      receiver:member(handover.receiver)??old?.data.receiver,before:handover.before?requireValue(tasks.get(normalize(handover.before)),"badReference"):old?.data.before,
      after:handover.after?requireValue(tasks.get(normalize(handover.after)),"badReference"):old?.data.after,expected:handover.expected??old?.data.expected,
      windowEnd:handover.windowEnd??old?.data.windowEnd,hours:handover.hours??old?.data.hours});
    validateRecord(c,"handover",data,project.id,old?.id??randomUUID());
    if(old) {
      requireValue(merge&&!old.data.locked&&!old.data.hard,"locked",409);
      await update(q,c,old,data,source);
    } else await insert(q,c,"handover",data,{project:project.id,source});
  }
  for(const item of draft.rules) await insert(q,c,"memory",schemas.memory.parse({title:item.text.slice(0,160),scope:"project",target:project.id,notes:item.evidence,rule:item.text}),{project:project.id,source});
  await update(q,c,row,{...row.data,status:"confirmed",project:project.id,confirmed:draft,reportHash:hash(report)},source);
  if (source==="agent") {
    await q(`UPDATE agent_runs SET config=config||jsonb_build_object('project',$4::text),state=state||jsonb_build_object('project',$4::text),
      status=CASE WHEN status IN ('paused','cancelled','completed') THEN status ELSE 'queued' END,version=version+1,updated_at=now()
      WHERE workspace_id=$1 AND owner=$2 AND state->>'projectDraft'=$3`,[c.space.id,c.user.id,row.id,project.id]);
  }
  await touch(q,c);
  return project.id;
}

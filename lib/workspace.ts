import { randomUUID } from "node:crypto";
import { type Query } from "./db";
import type { User } from "./auth";
import { type Data, type Entry, type Kind, type Space, assignedUser, ofKind, schemas, publicEntryFields } from "./model";
import {cityWork} from "./city-work";
import { Problem, requireValue } from "./security";
import { allowedTransitions, evaluate, hasCycle, office, type Interval } from "./schedule";
import {at} from "./holidays";

export async function spacesFor(q:Query,user:User) {
  return (await q<Space>("SELECT w.*,m.role FROM workspaces w JOIN memberships m ON w.id=m.workspace_id WHERE m.user_id=$1 ORDER BY w.personal DESC,w.name",[user.id])).rows;
}
export async function context(q:Query,user:User,id:string,lock=false) {
  const {rows:[space]}=await q<Space>(`SELECT w.*,m.role FROM workspaces w JOIN memberships m ON w.id=m.workspace_id WHERE w.id=$1 AND m.user_id=$2 ${lock?"FOR UPDATE OF w":""}`,[id,user.id]);
  requireValue(space,"forbidden",403);
  const {rows:members}=await q<{id:string;name:string;role:Space["role"]}>("SELECT u.id,u.name,m.role FROM memberships m JOIN users u ON m.user_id=u.id WHERE m.workspace_id=$1 ORDER BY u.name",[id]);
  const visit=space.demo?(await q<{day:string;phase:string}>(`SELECT view_day::text AS day,view_phase AS phase
    FROM guided_visits WHERE workspace_id=$1 AND view_day IS NOT NULL`,[id])).rows[0]:undefined;
  const clock=visit?at(visit.day,visit.phase==="evening"?"20:00":visit.phase==="daytime"?"13:00":"08:00"):undefined;
  const rows=clock===undefined?(await q<Entry>(`SELECT ${publicEntryFields} FROM records WHERE workspace_id=$1 ORDER BY created_at DESC,id`,[id])).rows:
    (await q<{payload:Entry}>(`SELECT payload FROM (SELECT DISTINCT ON (record_id) payload FROM guided_record_history
      WHERE workspace_id=$1 AND effective_at<=$2 ORDER BY record_id,effective_at DESC,version DESC) history
      WHERE payload IS NOT NULL ORDER BY payload->>'created_at' DESC,payload->>'id'`,[id,new Date(clock).toISOString()])).rows.map(row=>row.payload);
  return {space,rows,members,user,clock};
}
export type Context = Awaited<ReturnType<typeof context>>;
export const workspaceNow=(c:Context)=>c.clock??Date.now();
async function keepGuidedVersion(q:Query,c:Context,row:Entry,deleted=false) {
  if(c.clock===undefined)return;
  await q(`INSERT INTO guided_record_history(workspace_id,record_id,version,effective_at,payload) VALUES ($1,$2,$3,$4,$5)`,
    [c.space.id,row.id,row.version+(deleted?1:0),new Date(c.clock).toISOString(),deleted?null:JSON.stringify(row)]);
}
export const canManage = (c:Context,project?:string|null) => {
  if(c.space.role==="admin") return true;
  if (!project) return c.space.role==="lead";
  const row=ofKind(c.rows,"project").find(item=>item.id===project);
  return row?.data.lead===c.user.id || (c.space.role==="lead" && Boolean(row && (!row.data.restricted||row.owner===c.user.id||row.data.members.includes(c.user.id))));
};
export const manager = (c:Context,project?:string|null)=>requireValue(canManage(c,project),"forbidden",403);
function shareMode(row:Entry,c:Context):"full"|"status"|"collaboration"|"none" {
  const sharing=(row.data as {sharing?:Data<"event">["sharing"]}).sharing;
  if(row.owner===c.user.id||c.space.role==="admin")return "full";
  if(!sharing||sharing.mode==="full"){
    const project=ofKind(c.rows,"project").find(item=>item.id===row.project_id&&item.id!==row.id);
    return project?shareMode(project,c):"full";
  }
  if(sharing.mode!=="team")return sharing.mode;
  const team=ofKind(c.rows,"team").find(item=>item.id===sharing.team);
  const people=ofKind(c.rows,"person");
  return team?.data.members.some(member=>assignedUser(member,people)===c.user.id)?"full":"none";
}
export function canSee(c:Context,row:Entry):boolean {
  if (row.visibility==="private" && row.owner!==c.user.id) return false;
  if(shareMode(row,c)==="none")return false;
  if(["feedback","proposal","audit","notification","negotiation","followup"].includes(row.kind)){
    const target=c.rows.find(item=>item.id===(row.data as {target?:string}).target);
    if(target&&["task","event","handover"].includes(target.kind)&&(!canSee(c,target)||shareMode(target,c)!=="full"||target.visibility==="busy"&&target.owner!==c.user.id))return false;
  }
  if ((row.kind==="memory"||row.kind==="rule") && (row.data as Record<string,unknown>).scope==="team" && !canManage(c)) {
    const team=ofKind(c.rows,"team").find(item=>item.id===(row.data as Record<string,unknown>).target);
    const people=ofKind(c.rows,"person");
    if(!team?.data.members.some(member=>assignedUser(member,people)===c.user.id)) return false;
  }
  const project=row.kind==="project"?row as Entry<"project">:ofKind(c.rows,"project").find(item=>item.id===row.project_id);
  if(project&&project.id!==row.id&&shareMode(project,c)==="none")return false;
  if (project?.data.restricted && !canManage(c,project.id) && !project.data.members.includes(c.user.id)) return false;
  if (row.kind==="negotiation") return canManage(c,row.project_id)||((row.data as {participants?:string[]}).participants??[]).includes(c.user.id);
  if (row.kind==="followup") return row.owner===c.user.id||canManage(c,row.project_id);
  if (row.kind==="notification") return row.owner===c.user.id;
  if (row.kind==="insight") {
    const data=row.data as {target?:string;facts?:{id:string}[]};
    const references=[data.target,...(data.facts??[]).map(fact=>fact.id)].filter(Boolean);
    return references.every(id=>c.rows.some(record=>record.id===id&&["event","task","handover"].includes(record.kind)&&
      !(record.kind==="event"&&record.visibility==="busy"&&record.owner!==c.user.id)&&canSee(c,record)&&shareMode(record,c)==="full"));
  }
  if (row.kind==="draft"||row.kind==="audit") return row.owner===c.user.id||canManage(c,row.project_id);
  if (row.kind==="proposal" && row.data && "planKind" in row.data && row.data.planKind==="calendarBatch") {
    const data=row.data as {moves?:{id:string}[];requiredUsers?:string[]};
    if(row.owner!==c.user.id&&!data.requiredUsers?.includes(c.user.id))return false;
    return Boolean(data.moves?.length&&data.moves.every(move=>c.rows.some(event=>
      event.kind==="event"&&event.id===move.id&&event.visibility==="shared"&&!(event.data as Data<"event">).sharing&&canSee(c,event)&&shareMode(event,c)==="full")));
  }
  if(row.kind==="proposal"&&"planKind" in row.data&&row.data.planKind==="portfolioBatch"){
    const data=row.data as {moves?:{id:string}[];impact?:{project:string}[];requiredUsers?:string[]};
    if(row.owner!==c.user.id&&!data.requiredUsers?.includes(c.user.id))return false;
    const ids=[...data.moves?.map(move=>move.id)??[],...data.impact?.map(item=>item.project)??[]];
    return ids.length>0&&ids.every(id=>c.rows.some(item=>item.id===id&&["task","project"].includes(item.kind)&&
      item.visibility==="shared"&&canSee(c,item)&&shareMode(item,c)==="full"));
  }
  if (row.kind==="proposal") return canManage(c,row.project_id)||(row.data as {requiredUser?:string}).requiredUser===c.user.id||((row.data as {requiredUsers?:string[]}).requiredUsers??[]).includes(c.user.id);
  return true;
}
export function visible(c:Context):Entry[] {
  return c.rows.filter(row=>canSee(c,row)).map(row=>{
    if(row.kind==="audit"&&row.owner!==c.user.id&&"recordKind" in row.data&&row.data.recordKind==="event") {
      return {...row,data:{...row.data,previous:null,after:null}};
    }
    if(row.kind==="proposal"&&"histories" in row.data&&Array.isArray(row.data.histories)) {
      const histories=row.data.histories.filter((item:{id:string})=>c.rows.some(memory=>memory.id===item.id&&memory.kind==="memory"&&canSee(c,memory)));
      return {...row,data:{...row.data,histories}};
    }
    if(row.visibility==="busy"&&row.owner!==c.user.id&&row.kind==="event") {
      const {start,end}=(row as Entry<"event">).data;
      return {...row,source:"busy",project_id:null,data:schemas.event.parse({title:"busy",start,end,locked:true})};
    }
    const share=shareMode(row,c);
    if(share==="status"||share==="collaboration"){
      const data=row.data as Record<string,unknown>;
      if(share==="status"){
        const safe=Object.fromEntries(["start","end","due","expected","windowEnd","status","state","percent"].flatMap(key=>data[key]===undefined?[]:[[key,data[key]]]));
        if(row.kind==="event")return {...row,source:"busy",project_id:null,data:schemas.event.parse({title:"busy",start:safe.start,end:safe.end,locked:true})};
        if(row.kind==="task"||row.kind==="project"||row.kind==="handover")
          return {...row,source:"statusOnly",data:schemas[row.kind].parse({...safe,title:"status"})} as Entry;
      }
      const safe={...data,notes:"",blocker:"",note:"",prerequisites:undefined,protocol:undefined,criteria:""};
      return {...row,source:"collaborationOnly",data:safe} as Entry;
    }
    if(row.kind==="person"&&!canManage(c)) return {...row,data:{...row.data,email:null}};
    return row;
  });
}
export async function schedulingInput(q:Query,c:Context) {
  const {rows:settings}=await q<{id:string;availability:boolean;profile:unknown}>(
    "SELECT id,settings->>'privateAvailability'='true' AS availability,settings->'cityWork' AS profile FROM users WHERE id=ANY($1::uuid[])",
    [c.members.map(member=>member.id)]);
  const allowed=new Set([c.user.id,...settings.filter(user=>user.availability).map(user=>user.id)]);
  const {rows}=await q<{owner:string;data:Data<"event">;assignee:string|null}>(`SELECT r.owner,r.data,COALESCE(p.data->>'user',r.data->>'assignee') AS assignee
    FROM records r LEFT JOIN records p ON p.workspace_id=r.workspace_id AND p.kind='person' AND p.id::text=r.data->>'assignee'
    WHERE r.kind='event' AND r.workspace_id<>$1 AND (r.owner=ANY($2::uuid[]) OR COALESCE(p.data->>'user',r.data->>'assignee')=ANY($3::text[]))`,
    [c.space.id,[...allowed],[...allowed]]);
  const busy=new Map<string,Interval[]>();
  const add=(id:string,data:Data<"event">)=>{
    const items=busy.get(id)??[];
    items.push([Date.parse(data.start),Date.parse(data.end)]);
    busy.set(id,items);
  };
  for(const row of rows) {
    const assigned=row.assignee??row.owner;
    if(allowed.has(assigned)&&allowed.has(row.owner)) add(assigned,row.data);
  }
  const people=ofKind(c.rows,"person");
  const readable=c.rows.filter(row=>{
    const canRead=canSee(c,row);
    if(row.kind!=="event") return canRead;
    if(canRead&&(row.owner===c.user.id||row.visibility==="shared")) return true;
    const event=row as Entry<"event">;
    const assigned=assignedUser(event.data.assignee,people)??row.owner;
    if(row.visibility==="busy"||allowed.has(row.owner)) add(assigned,event.data);
    return false;
  });
  for(const account of settings){
    if(!account.profile)continue;
    const config=cityWork(account.profile);
    readable.push({id:"office-plan-"+account.id,kind:"rule",workspace_id:c.space.id,owner:account.id,project_id:null,
      version:1,visibility:"private",source:"officePlan",created_at:"",updated_at:"",
      data:{...schemas.rule.parse({...office,title:"Office plan",scope:"personal",target:account.id}),officePlan:config} as Data<"rule">});
  }
  return {rows:readable,busy};
}
export async function risksFor(q:Query,c:Context) {
  const publicRows=visible(c);
  const ids=new Set(publicRows.filter(row=>!["busy","statusOnly"].includes(row.source)).map(row=>row.id));
  const input=await schedulingInput(q,c);
  return evaluate(input.rows,workspaceNow(c),input.busy).filter(risk=>ids.has(risk.id))
    .map(risk=>risk.related&&!ids.has(risk.related)?{...risk,related:undefined}:risk);
}
export async function insert(q:Query,c:Context,kind:Entry["kind"],data:unknown,opts:{id?:string;owner?:string;project?:string|null;visibility?:Entry["visibility"];source?:string}={}) {
  const dates=recordDates(kind,data);
  const clock=c.clock===undefined?null:new Date(c.clock).toISOString();
  const {rows:[row]}=await q<Entry>(`INSERT INTO records(workspace_id,id,kind,owner,project_id,visibility,source,data,starts_at,ends_at,due_at,created_at,updated_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,COALESCE($12::timestamptz,now()),COALESCE($12::timestamptz,now())) RETURNING ${publicEntryFields}`,
    [c.space.id,opts.id??randomUUID(),kind,opts.owner??c.user.id,opts.project??null,opts.visibility??"shared",opts.source??"manual",JSON.stringify(data),...dates,clock]);
  await keepGuidedVersion(q,c,row);
  c.rows.unshift(row);
  return row;
}
function recordDates(kind:Entry["kind"],raw:unknown) {
  const data=raw as Record<string,unknown>;
  return [kind==="event"?data.start:kind==="handover"?data.expected:null,kind==="event"?data.end:null,kind==="task"?data.due:kind==="handover"?data.windowEnd:null];
}
export async function update(q:Query,c:Context,row:Entry,data:unknown,source:string,project=row.project_id,visibility=row.visibility) {
  const {rows:[next]}=await q<Entry>(`UPDATE records SET data=$1,source=$2,project_id=$3,visibility=$4,starts_at=$5,ends_at=$6,due_at=$7,version=version+1,updated_at=COALESCE($11::timestamptz,now())
    WHERE workspace_id=$8 AND id=$9 AND version=$10 RETURNING ${publicEntryFields}`,
    [JSON.stringify(data),source,project,visibility,...recordDates(row.kind,data),row.workspace_id,row.id,row.version,c.clock===undefined?null:new Date(c.clock).toISOString()]);
  requireValue(next,"stale",409);
  await keepGuidedVersion(q,c,next);
  c.rows=c.rows.map(candidate=>candidate.id===row.id?next:candidate);
  return next;
}
export async function audit(q:Query,c:Context,action:string,row:Entry,before:Entry|null) {
  const shared=row.visibility==="shared"&&!(row.data as {sharing?:{mode:string}}).sharing&&!(before?.data as {sharing?:{mode:string}}|undefined)?.sharing&&(!before||(before.visibility==="shared"&&before.project_id===row.project_id));
  return insert(q,c,"audit",{action,target:row.id,previous:before?.data??null,after:action==="deleted"?null:row.data,appliedVersion:row.version,recordKind:row.kind},
    {project:row.kind==="project"?null:row.project_id,visibility:shared?"shared":"private"});
}
export async function touch(q:Query,c:Context) {
  await q("UPDATE workspaces SET revision=revision+1 WHERE id=$1",[c.space.id]);
}
export function get(c:Context,id:string,kind?:Entry["kind"]) {
  return requireValue(c.rows.find(row=>row.id===id&&(!kind||row.kind===kind)&&canSee(c,row)&&shareMode(row,c)==="full"),"missingRecord",404);
}
function assignment(c:Context,id:string|null) {
  if (!id) return;
  requireValue(c.members.some(member=>member.id===id)||ofKind(c.rows,"person").some(person=>person.id===id),"badReference");
}
export function validateRecord(c:Context,kind:Kind,data:Data<Kind>,project:string|null,id:string) {
  if (project) get(c,project,"project");
  const access=(data as Data<"event">).sharing;
  if(access?.mode==="team")get(c,access.team,"team");
  switch(kind) {
    case "event": {
      const event=data as Data<"event">;
      assignment(c,event.assignee);
      event.participants?.forEach(member=>assignment(c,member));
      requireValue(Date.parse(event.end)>Date.parse(event.start),"badTime");
      break;
    }
    case "task": {
      const task=data as Data<"task">;
      assignment(c,task.assignee);
      if(task.team) get(c,task.team,"team");
      task.dependencies.forEach(dep=>get(c,dep,"task"));
      const tasks=ofKind(c.rows,"task").filter(row=>row.id!==id);
      requireValue(!hasCycle([...tasks,{id,data:task}]),"cycle");
      break;
    }
    case "handover": {
      const handover=data as Data<"handover">;
      assignment(c,handover.provider);assignment(c,handover.receiver);
      for(const target of [handover.before,handover.after]) if(target) requireValue(get(c,target,"task").project_id===project,"badReference");
      if(handover.protocol){
        for(const id of [handover.protocol.senderTeam,handover.protocol.receiverTeam])if(id)get(c,id,"team");
        assignment(c,handover.protocol.escalate);
      }
      if(handover.batch) requireValue(handover.allowBatch,"invalid");
      if(handover.before) requireValue(handover.before!==handover.after,"cycle");
      break;
    }
    case "project": {
      const projectData=data as Data<"project">;
      for(const member of [...projectData.members,projectData.lead].filter(Boolean)) requireValue(c.members.some(item=>item.id===member),"badReference");
      break;
    }
    case "team": (data as Data<"team">).members.forEach(member=>assignment(c,member));break;
    case "person": {
      const person=data as Data<"person">;
      if(person.user) requireValue(c.members.some(member=>member.id===person.user),"badReference");
      break;
    }
    case "rule": {
      const rule=data as Data<"rule">;
      requireValue(rule.start<rule.end&&rule.breakStart<=rule.breakEnd&&rule.start<=rule.breakStart&&rule.breakEnd<=rule.end,"badTime");
      if (rule.scope==="personal" && rule.target) assignment(c,rule.target);
      if (rule.scope==="team"||rule.scope==="project") get(c,requireValue(rule.target),rule.scope);
      break;
    }
    case "memory": {
      const memory=data as Data<"memory">;
      if (memory.scope!=="personal") get(c,requireValue(memory.target),memory.scope);
      break;
    }
  }
}
export async function saveRecord(q:Query,c:Context,input:{kind:Kind;data:unknown;id?:string;version?:number;project?:string|null;visibility?:Entry["visibility"]}) {
  const {kind}=input;
  const data=schemas[kind].parse(input.data);
  const before=input.id?get(c,input.id,kind):null;
  if(before) requireValue(before.version===input.version,"stale",409);
  const project=input.project===undefined?before?.project_id??null:input.project;
  const privacy=input.visibility??before?.visibility??"shared";
  const personal=(kind==="memory" && (data as Data<"memory">).scope==="personal")||(kind==="rule"&&(data as Data<"rule">).scope==="personal"&&(!(data as Data<"rule">).target||(data as Data<"rule">).target===c.user.id));
  const ownEvent=kind==="event"&&(!before||before.owner===c.user.id)&&(!(data as Data<"event">).assignee||(data as Data<"event">).assignee===c.user.id);
  if(!personal&&!ownEvent) {
    manager(c,project);
    if(before) manager(c,before.project_id);
  }
  if(kind==="project"&&before) manager(c,before.id);
  requireValue(!before||before.owner===c.user.id||before.visibility==="shared","forbidden",403);
  if(privacy!=="shared") requireValue(kind==="event","invalid");
  if(kind==="event"&&privacy!=="shared")requireValue(ownEvent&&(data as Data<"event">).participants?.every(id=>id===c.user.id)!==false,"forbidden",403);
  if(kind==="handover") {
    const next=data as Data<"handover">;
    if(!before) requireValue(next.state==="waiting","invalid");
    else requireValue(next.state===(before as Entry<"handover">).data.state,"invalid");
  }
  if(kind==="task"&&(data as Data<"task">).status==="done")requireValue(!(data as Data<"task">).prerequisites?.some(item=>item.required&&!item.done),"prerequisiteMissing",409);
  if(kind==="person") requireValue((data as Data<"person">).user===(before?(before as Entry<"person">).data.user:null),"forbidden",403);
  if(before && (before.data as {locked?:boolean}).locked) {
    requireValue(kind==="event"||kind==="task"||kind==="handover","locked",409);
    const changed={...data,locked:true};
    requireValue(Object.keys(changed).every(key=>JSON.stringify((changed as Record<string,unknown>)[key])===JSON.stringify((before.data as Record<string,unknown>)[key]))&&project===before.project_id&&privacy===before.visibility,"locked",409);
  }
  const id=before?.id??randomUUID();
  validateRecord(c,kind,data,project,id);
  const entryVisibility=personal?"private":privacy;
  const row=before?await update(q,c,before,data,"manual",project,entryVisibility):await insert(q,c,kind,data,{id,project,visibility:entryVisibility});
  if(kind==="event"||kind==="handover"||kind==="task") await audit(q,c,"saved",row,before);
  await touch(q,c);
  return row;
}
export async function removeRecord(q:Query,c:Context,id:string,version:number) {
  const row=get(c,id);
  requireValue(["event","task","handover","team","person","rule","memory"].includes(row.kind),"invalid");
  requireValue(row.owner===c.user.id||row.visibility==="shared","forbidden",403);
  if(!(row.owner===c.user.id&&(row.kind==="event"||row.visibility==="private"))) manager(c,row.project_id);
  requireValue(row.version===version,"stale",409);
  requireValue(!(row.data as {locked?:boolean}).locked,"locked",409);
  const referenced=c.rows.some(item=>item.id!==id&&["task","handover","event","team","rule","memory"].includes(item.kind)&&
    ["dependencies","assignee","team","before","after","provider","receiver","members","target"].some(field=>{
      const value=(item.data as Record<string,unknown>)[field];
      return value===id||(Array.isArray(value)&&value.includes(id));
    }));
  requireValue(!referenced,"inUse",409);
  await audit(q,c,"deleted",row,row);
  const deleted=await q("DELETE FROM records WHERE workspace_id=$1 AND id=$2 AND version=$3 RETURNING id",[c.space.id,id,version]);
  requireValue(deleted.rows.length,"stale",409);
  await keepGuidedVersion(q,c,row,true);
  await touch(q,c);
}
export async function recordProgress(q:Query,c:Context,row:Entry<"task">,data:Pick<Data<"task">,"status"|"percent"|"eta"|"blocker"|"note">,source:"member"|"guest") {
  if(source==="member") requireValue(canManage(c,row.project_id)||assignedUser(row.data.assignee,ofKind(c.rows,"person"))===c.user.id,"forbidden",403);
  if(data.status==="done")requireValue(!row.data.prerequisites?.some(item=>item.required&&!item.done),"prerequisiteMissing",409);
  const next=await update(q,c,row,{...row.data,...data,confirmed:false},source);
  await insert(q,c,"feedback",{target:row.id,...data},{project:row.project_id,source});
  await audit(q,c,"feedback",next,row);
  await touch(q,c);
  return next;
}
export async function transitionHandover(q:Query,c:Context,row:Entry<"handover">,state:Data<"handover">["state"],version:number,note:string,clock=workspaceNow(c)) {
  const actor=state==="submitted" ? row.data.provider : row.data.receiver;
  requireValue(canManage(c,row.project_id)||assignedUser(actor,ofKind(c.rows,"person"))===c.user.id,"forbidden",403);
  requireValue(row.version===version,"stale",409);
  requireValue(allowedTransitions[row.data.state].includes(state),"badTransition",409);
  const now=new Date(clock).toISOString();
  const next=await update(q,c,row,{...row.data,state,actual:state==="submitted"?now:state==="returned"?null:row.data.actual,
    acknowledged:state==="received"?now:["returned","submitted"].includes(state)?null:row.data.acknowledged},"member");
  await insert(q,c,"feedback",{target:row.id,state,note},{project:row.project_id,source:"member"});
  await audit(q,c,"handover",next,row);
  await touch(q,c);
  return next;
}
export async function createSpace(q:Query,user:User,name:string,demo=false) {
  const {rows:[row]}=await q<Space>("INSERT INTO workspaces(owner,name,demo) VALUES($1,$2,$3) RETURNING *",[user.id,name,demo]);
  await q("INSERT INTO memberships VALUES($1,$2,'admin')",[row.id,user.id]);
  return row.id;
}
export function checkMemberVersion(row:Entry,version:number) {
  if(row.version!==version) throw new Problem("stale",409);
}

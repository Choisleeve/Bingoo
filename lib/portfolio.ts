import type {Query} from "./db";
import {DAY,at,dateKey,HOUR} from "./holidays";
import {assignedUser,ofKind,type Entry} from "./model";
import {keys,stamp} from "./plan-comparison";
import {portfolioPlan,type PortfolioCandidate,type PortfolioMove,type PortfolioResult} from "./portfolio-contract";
import {available,evaluate,merge,resolveWorking,workingIntervals,type Interval,type Risk} from "./schedule";
import {hash,requireValue} from "./security";
import {audit,canManage,canSee,get,insert,schedulingInput,touch,update,workspaceNow,type Context} from "./workspace";

type Task=Entry<"task">;
type Schedule=Awaited<ReturnType<typeof schedulingInput>>;
type Member=Context["members"][number];
const minTasks=2,maxMoves=8,beamSize=28;
const concerned=(r:Risk)=>["capacity","hours","delay","ruleConflict","missing","commute","overlap","cityOutsideDelivery"].includes(r.code);
const weight=(risk:Risk)=>1+Math.max(0,(risk.required??0)-(risk.available??0));
function patched(rows:Entry[],moves:PortfolioMove[]) {
  const changes=new Map(moves.map(move=>[move.id,move.to]));
  return rows.map(row=>row.kind==="task"&&changes.has(row.id)?{...row,data:{...row.data,due:changes.get(row.id)}} as Task:row);
}
function releases(rows:Entry[],task:Task) {
  const due=stamp(task.data.due);
  const checkpoints=ofKind(rows,"event").filter(event=>event.project_id===task.project_id&&(event.data.locked||event.data.hard)&&stamp(event.data.start)>=due);
  return Math.min(...checkpoints.map(event=>stamp(event.data.start)));
}
function dependenciesFit(rows:Entry[],moves:PortfolioMove[],baseline:Entry[]) {
  const tasks=ofKind(rows,"task"), before=new Map(ofKind(baseline,"task").map(row=>[row.id,row]));
  const changed=new Set(moves.map(move=>move.id));
  const byId=new Map(tasks.map(row=>[row.id,row]));
  for(const task of tasks){
    const updated=changed.has(task.id);
    for(const parent of task.data.dependencies){
      if(!updated&&!changed.has(parent))continue;
      const dependency=byId.get(parent);
      if(!dependency)return false;
      if(dependency.data.status==="done")continue;
      const first=stamp(dependency.data.due),last=stamp(task.data.due);
      if(!Number.isFinite(first)||!Number.isFinite(last)||first>=last)return false;
    }
    if(updated&&stamp(task.data.due)>releases(baseline,before.get(task.id)!))return false;
  }
  return true;
}
function sharedCapacity(schedule:Schedule,rows:Entry[],moves:PortfolioMove[],now:number) {
  const people=ofKind(rows,"person"),tasks=ofKind(rows,"task"),events=ofKind(rows,"event");
  const owner=(task:Task)=>assignedUser(task.data.assignee,people);
  for(const move of moves){
    const task=tasks.find(item=>item.id===move.id)!;
    const person=owner(task);
    const limit=stamp(move.to),day=dateKey(limit);
    if(!person)return false;
    const busy=[...schedule.busy.get(person)??[],...events.filter(event=>(assignedUser(event.data.assignee,people)??event.owner)===person||
      event.data.participants?.some(participant=>assignedUser(participant,people)===person))
      .map<Interval>(event=>[stamp(event.data.start),stamp(event.data.end)])];
    const assigned=tasks.filter(item=>item.data.status!=="done"&&item.data.due&&owner(item)===person&&dateKey(stamp(item.data.due))===day)
      .sort((a,b)=>stamp(a.data.due)-stamp(b.data.due));
    const allocations:Interval[]=[];
    let committed=0;
    for(const item of assigned){
      if(item.data.hours===null)return false;
      const hours=item.data.hours*(1-(item.data.percent??0)/100);
      committed+=hours;
      if(hours<=0)continue;
      const rule=resolveWorking(rows,person,item.project_id,item.data.team,item.data.city);
      const work=rule&&available(Math.max(now,at(day)),stamp(item.data.due),rule,busy);
      if(work===null||work+1e-6<committed)return false;
      const predecessor=tasks.filter(parent=>item.data.dependencies.includes(parent.id)&&parent.data.status!=="done")
        .map(parent=>stamp(parent.data.due));
      if(predecessor.some(value=>!Number.isFinite(value)))return false;
      const release=Math.max(now,at(day),...predecessor);
      const windows=workingIntervals(release,stamp(item.data.due),rule!);
      if(!windows)return false;
      const occupied=merge([...busy,...allocations]);
      let remaining=hours*HOUR;
      for(const [start,end] of windows){
        let cursor=start;
        for(const [from,to] of [...occupied,[end,end] as Interval]){
          if(from>=end&&cursor>=end)break;
          const length=Math.min(remaining,Math.max(0,Math.min(end,from)-cursor));
          if(length>0){allocations.push([cursor,cursor+length]);remaining-=length;}
          if(remaining<=1)break;
          cursor=Math.max(cursor,to);
        }
        if(remaining<=1)break;
      }
      if(remaining>1)return false;
    }
  }
  return true;
}
function risksImprove(before:Risk[],after:Risk[],moves:PortfolioMove[]) {
  const prior=new Map(before.map(risk=>[keys(risk),weight(risk)])), ids=new Set(moves.map(move=>move.id));
  return after.every(risk=>!concerned(risk)||((prior.get(keys(risk))??0)>=weight(risk)&&!(ids.has(risk.id)&&["missing","ruleConflict","capacity","delay"].includes(risk.code))))&&
    after.filter(concerned).reduce((sum,risk)=>sum+weight(risk),0)<before.filter(concerned).reduce((sum,risk)=>sum+weight(risk),0);
}
function combine(schedule:Schedule,moves:PortfolioMove[],now:number,initial:Risk[]) {
  const rows=patched(schedule.rows,moves),after=evaluate(rows,now,schedule.busy);
  return {rows,after,valid:dependenciesFit(rows,moves,schedule.rows)&&sharedCapacity(schedule,rows,moves,now)&&risksImprove(initial,after,moves)};
}
function movable(c:Context,row:Task,now:number) {
  return Boolean(row.project_id&&canManage(c,row.project_id)&&row.visibility==="shared"&&!row.data.sharing&&!row.data.locked&&!row.data.hard&&
    row.data.status!=="done"&&row.data.hours!==null&&row.data.assignee&&row.data.due&&stamp(row.data.due)>now&&
    c.members.some(member=>member.id===assignedUser(row.data.assignee,ofKind(c.rows,"person"))));
}
function allCanSee(c:Context,row:Entry,member?:Member) {
  const context=member?{...c,user:{...c.user,id:member.id},space:{...c.space,role:member.role}}:c;
  return canSee(context,row)&&!(row.data as {sharing?:unknown}).sharing&&row.visibility==="shared";
}
export async function portfolioOptions(q:Query,c:Context,now=workspaceNow(c)):Promise<PortfolioResult> {
  const schedule=await schedulingInput(q,c);
  const projects=ofKind(c.rows,"project").filter(p=>!p.data.archived&&allCanSee(c,p));
  const projectIds=new Set(projects.map(row=>row.id));
  const tasks=ofKind(schedule.rows,"task"),people=ofKind(schedule.rows,"person");
  const baseline=evaluate(schedule.rows,now,schedule.busy);
  const assignees=new Map<string,Set<string>>();
  for(const task of tasks){
    const person=assignedUser(task.data.assignee,people);
    if(!person||!task.project_id||!projectIds.has(task.project_id)||task.data.status==="done")continue;
    const set=assignees.get(person)??new Set<string>();
    set.add(task.project_id);assignees.set(person,set);
  }
  const projectByTask=new Map(tasks.map(row=>[row.id,row.project_id]));
  const cross=tasks.filter(task=>task.project_id&&projectIds.has(task.project_id)&&
    (task.data.dependencies.some(parent=>Boolean(projectByTask.get(parent)&&projectByTask.get(parent)!==task.project_id))||
      (assignees.get(assignedUser(task.data.assignee,people)??"")?.size??0)>1));
  const conflicts=new Set(baseline.filter(concerned).map(risk=>risk.id));
  const priority=(project:string|null)=>projects.find(row=>row.id===project)?.data.priority??3;
  const candidates=cross.filter(task=>movable(c,task,now)).sort((a,b)=>Number(conflicts.has(b.id))-Number(conflicts.has(a.id))||
    stamp(a.data.due)-stamp(b.data.due));
  const focus=candidates.slice(0,maxMoves);
  const seeded={moves:[] as PortfolioMove[],cost:0,score:0};
  let beam=[seeded];
  for(const task of focus){
    const from=task.data.due!,project=task.project_id!;
    const day=at(dateKey(stamp(from))),cutoff=releases(schedule.rows,task);
    const days=[-3,-2,-1,1,2,3,4,5].map(delta=>day+delta*DAY);
    const alternatives=days.map(day=>at(dateKey(day),"18:00")).filter(time=>time>now&&time<=cutoff&&(!task.data.eta||time>=stamp(task.data.eta)));
    beam=beam.flatMap(branch=>[branch,...alternatives.map(time=>{
      const move={id:task.id,project,version:task.version,from,to:new Date(time).toISOString()};
      const moves=[...branch.moves,move];
      const cost=branch.cost+Math.abs(time-stamp(from))/HOUR*(time>stamp(from)?priority(project):.25);
      const remaining=evaluate(patched(schedule.rows,moves),now,schedule.busy);
      const score=remaining.filter(concerned).reduce((sum,risk)=>sum+weight(risk)*100,0)+cost;
      return {moves,cost,score};
    })]).map(branch=>branch===seeded?{...branch,score:baseline.filter(concerned).reduce((sum,risk)=>sum+weight(risk)*100,0)}:branch)
      .sort((a,b)=>a.score-b.score).slice(0,beamSize);
  }
  const options:PortfolioCandidate[]=[];
  for(const branch of beam){
    if(!branch.moves.length)continue;
    const outcome=combine(schedule,branch.moves,now,baseline);
    if(!outcome.valid)continue;
    const impacted=new Set(branch.moves.map(move=>move.project));
    for(const move of branch.moves){
      const task=tasks.find(row=>row.id===move.id)!;
      for(const id of assignees.get(assignedUser(task.data.assignee,people)??"")??[])impacted.add(id);
      for(const item of tasks.filter(row=>row.data.dependencies.includes(move.id)||task.data.dependencies.includes(row.id)))
        if(item.project_id&&projectIds.has(item.project_id))impacted.add(item.project_id);
    }
    const resourceOf=(risk:Risk)=>schedule.rows.find(row=>row.id===risk.id)?.project_id;
    const impact=projects.filter(p=>impacted.has(p.id)).map(p=>({project:p.id,
      before:baseline.filter(risk=>concerned(risk)&&resourceOf(risk)===p.id).length,
      after:outcome.after.filter(risk=>concerned(risk)&&resourceOf(risk)===p.id).length}));
    if(impact.length<minTasks||impact.length>30)continue;
    if(!approvals(c,branch.moves,impact))continue;
    const preview=hash(JSON.stringify({moves:branch.moves,impact}));
    options.push({preview,moves:branch.moves,impact});
    if(options.length===3)break;
  }
  const blocked=cross.filter(task=>conflicts.has(task.id)&&c.rows.some(row=>row.id===task.id&&allCanSee(c,row))).map(task=>task.id).slice(0,8);
  return {options,blocked,projectCount:projects.length,limited:candidates.length>maxMoves};
}
function approvals(c:Context,moves:PortfolioMove[],impacts:PortfolioPlanImpact) {
  const who=new Set<string>();
  for(const move of moves){
    const task=get(c,move.id,"task") as Task;
    const assignee=assignedUser(task.data.assignee,ofKind(c.rows,"person"));
    if(assignee)who.add(assignee);
  }
  for(const impact of impacts){
    const project=get(c,impact.project,"project") as Entry<"project">;
    if(project.data.archived)return null;
    if(project.data.lead)who.add(project.data.lead);
  }
  who.delete(c.user.id);
  const reviewers=[...who].sort();
  return reviewers.every(id=>{
    const member=c.members.find(member=>member.id===id);
    return member&&[...moves.map(move=>get(c,move.id)),...impacts.map(impact=>get(c,impact.project))].every(row=>allCanSee(c,row,member));
  })?reviewers:null;
}
type PortfolioPlanImpact=PortfolioCandidate["impact"];
export async function submitPortfolio(q:Query,c:Context,preview:string) {
  const option=requireValue((await portfolioOptions(q,c)).options.find(item=>item.preview===preview),"planStale",409);
  const existing=ofKind(c.rows,"proposal").find(row=>row.owner===c.user.id&&row.data.planKind==="portfolioBatch"&&row.data.preview===preview&&
    ["awaiting","ready","applied"].includes(String(row.data.status)));
  if(existing)return existing;
  const requiredUsers=requireValue(approvals(c,option.moves,option.impact),"reviewerAccess",409);
  const record={planKind:"portfolioBatch",target:option.moves[0].id,moves:option.moves,impact:option.impact,
    requiredUsers,approvals:[],status:requiredUsers.length?"awaiting":"ready"} as const;
  const row=await insert(q,c,"proposal",{...portfolioPlan.parse(record),preview},{source:"scheduler"});
  for(const owner of requiredUsers)await insert(q,c,"notification",{category:"decision",target:row.id,read:false},{owner,visibility:"private"});
  await touch(q,c);
  return row;
}
export async function decidePortfolio(q:Query,c:Context,row:Entry<"proposal">,version:number,action:"approve"|"reject"|"apply") {
  requireValue(row.version===version,"stale",409);
  const data=portfolioPlan.parse(row.data);
  const owner=row.owner===c.user.id;
  if(action==="reject"){
    requireValue((owner||data.requiredUsers.includes(c.user.id))&&["awaiting","ready"].includes(data.status),"forbidden",403);
    await update(q,c,row,{...data,status:"rejected"},"member");
  }else if(action==="approve"){
    requireValue(data.status==="awaiting"&&data.requiredUsers.includes(c.user.id)&&!data.approvals.some(item=>item.user===c.user.id),"forbidden",403);
    for(const move of data.moves)requireValue(get(c,move.id,"task").version===move.version,"planStale",409);
    const approvals=[...data.approvals,{user:c.user.id,at:new Date(workspaceNow(c)).toISOString()}];
    await update(q,c,row,{...data,approvals,status:approvals.length===data.requiredUsers.length?"ready":"awaiting"},"member");
  }else{
    requireValue(owner,"forbidden",403);
    requireValue(data.status==="ready"&&data.requiredUsers.every(id=>data.approvals.some(approval=>approval.user===id)),"approvalRequired",409);
    const now=workspaceNow(c);
    const changed=data.moves.map(move=>{
      const task=get(c,move.id,"task") as Task;
      requireValue(task.version===move.version&&task.project_id===move.project&&task.data.due===move.from,"planStale",409);
      requireValue(movable(c,task,now)&&stamp(move.to)>now&&(!task.data.eta||stamp(move.to)>=stamp(task.data.eta)),"locked",409);
      return {task,move};
    });
    const current=approvals(c,data.moves,data.impact);
    requireValue(JSON.stringify(current)===JSON.stringify(data.requiredUsers),"reviewerAccess",409);
    const schedule=await schedulingInput(q,c);
    const before=evaluate(schedule.rows,now,schedule.busy);
    requireValue(combine(schedule,data.moves,now,before).valid,"noPlan",409);
    const appliedVersions:Record<string,number>={};
    for(const {task,move} of changed){
      const updated=await update(q,c,task,{...task.data,due:move.to},"scheduler");
      appliedVersions[task.id]=updated.version;
      await audit(q,c,"portfolioApplied",updated,task);
    }
    await update(q,c,row,{...data,status:"applied",appliedVersions},"scheduler");
  }
  await touch(q,c);
}

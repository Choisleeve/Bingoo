import { z } from "zod";
import {
  agentCommand, agentPreferenceCommand, defaultPolicy, type AgentBrief, type AgentBriefFeed, type AgentHome, type AgentPolicy, type AgentRun,
} from "./agent-contract";
import { createCalendarDraft,isCalendarPlan } from "./calendar-plan";
import { projectDraftData } from "./agent-project-draft";
import { hash } from "./security";
import { agentFingerprint, agentRows, analyzeGoal, makeBrief, researchTopic, topics, understand } from "./agent-tools";
import type { User } from "./auth";
import { negotiate, recordOutcome } from "./collaboration";
import { transaction, type Query } from "./db";
import { DAY, dateKey } from "./holidays";
import { ofKind, schemas, type Entry } from "./model";
import { followup } from "./notifications";
import { editCandidate, propose, savePlanDraft } from "./planning";
import { limit, Problem, requireValue } from "./security";
import { context, get, visible, insert, manager, touch, update, workspaceNow, type Context } from "./workspace";
import { search, type Source } from "./zhihu";
import {planInput,requestOpenGoal,type PlanInput} from "./open-goal";
import {evaluate} from "./schedule";

const fields = "id,version,goal,status,config,state,updated_at,created_at";
const active = ["queued","understanding","planning","running","researching"];
const terminal = ["completed","cancelled"];
const researchLease = 38_000;
type Preference = { policy:AgentPolicy; version:number; dismissed:string[] };
type BriefRecord=AgentBrief&{researchTopic?:keyof typeof topics};
async function preference(q:Query,c:Context) {
  const {rows:[row]}=await q<Preference>("SELECT policy,version,dismissed FROM agent_preferences WHERE workspace_id=$1 AND owner=$2",[c.space.id,c.user.id]);
  return row ?? {policy:defaultPolicy,version:0,dismissed:[]};
}
async function keepGuidedRun(q:Query,c:Context,run:AgentRun) {
  if(c.clock===undefined)return;
  await q(`INSERT INTO guided_agent_history(workspace_id,owner,run_id,version,effective_at,payload)
    VALUES($1,$2,$3,$4,$5,$6)`,[c.space.id,c.user.id,run.id,run.version,new Date(c.clock).toISOString(),JSON.stringify(run)]);
}

export async function readAgentHome(q:Query,c:Context):Promise<AgentHome> {
  const prefs = await preference(q,c);
  const runs=c.clock===undefined?(await q<AgentRun>(`SELECT ${fields} FROM agent_runs WHERE workspace_id=$1 AND owner=$2
    ORDER BY updated_at DESC LIMIT 12`,[c.space.id,c.user.id])).rows:(await q<{payload:AgentRun}>(`SELECT payload FROM (
      SELECT DISTINCT ON (run_id) payload,effective_at FROM guided_agent_history WHERE workspace_id=$1 AND owner=$2 AND effective_at<=$3
      ORDER BY run_id,effective_at DESC,version DESC) recent ORDER BY effective_at DESC LIMIT 12`,[c.space.id,c.user.id,new Date(c.clock).toISOString()])).rows.map(row=>row.payload);
  const allowed = new Set(agentRows(c).map(row=>row.id));
  const fingerprint=agentFingerprint(c);
  const {rows:briefs}=prefs.policy.level>=2?await q<{data:AgentBrief}>(`SELECT data FROM agent_briefs
    WHERE workspace_id=$1 AND owner=$2 ORDER BY day DESC,phase ASC LIMIT 2`,[c.space.id,c.user.id]):{rows:[]};
  const {rows:learning}=prefs.policy.learn?await q<{option:string;count:number}>(`SELECT option, COUNT(*)::int AS count FROM agent_choices
    WHERE workspace_id=$1 AND owner=$2 AND decision IN ('approve','apply') AND created_at>now()-interval '90 days'
    GROUP BY option HAVING COUNT(*)>=3 ORDER BY count DESC LIMIT 4`,[c.space.id,c.user.id]):{rows:[]};
  return {
    runs:runs.map(run=>{
      if ([...run.state.refs??[],...run.state.target?[run.state.target]:[],...run.state.project?[run.state.project]:[]].some(id=>!allowed.has(id))) {
        return {...run,state:{need:"agentScopeChanged",stale:true}};
      }
      const approval=ofKind(visible(c),"proposal").find(row=>row.id===run.state.approval);
      const state={...run.state,stale:Boolean(run.state.fingerprint && run.state.fingerprint!==fingerprint)};
      let status=run.status;
      if(["approval","review","tracking"].includes(status)&&approval){
        if(approval.data.status==="applied")status="tracking";
        else if(["awaiting","ready"].includes(String(approval.data.status)))status="approval";
        else if(["rejected","reverted"].includes(String(approval.data.status)))status="review";
      }
      return {...run,state,status};
    }),
    policy:prefs.policy,policyVersion:prefs.version,learning,rejected:prefs.dismissed,
    briefs:briefs.map(({data})=>filterBrief(data,allowed,prefs.policy.backgroundResearch)),
  };
}

export async function saveAgentPreference(q:Query,c:Context,input:unknown) {
  const {version,policy}=agentPreferenceCommand.parse(input);
  const current=await preference(q,c);
  requireValue(current.version===version,"stale",409);
  await q(`INSERT INTO agent_preferences(workspace_id,owner,policy) VALUES($1,$2,$3)
    ON CONFLICT(workspace_id,owner) DO UPDATE SET policy=EXCLUDED.policy, version=agent_preferences.version+1`,
    [c.space.id,c.user.id,JSON.stringify(policy)]);
  if (!policy.learn) {
    await q("DELETE FROM agent_choices WHERE workspace_id=$1 AND owner=$2",[c.space.id,c.user.id]);
    await q("UPDATE agent_preferences SET dismissed='[]' WHERE workspace_id=$1 AND owner=$2",[c.space.id,c.user.id]);
  }
  if (policy.level<2) await q("DELETE FROM agent_briefs WHERE workspace_id=$1 AND owner=$2",[c.space.id,c.user.id]);
  return preference(q,c);
}

export async function dismissAgentPreference(q:Query,c:Context,input:unknown) {
  const option=z.enum(["earlier","review","extend","moveMeeting","batchPlan","customPlan"]).parse(input);
  const current=await preference(q,c);
  requireValue(current.policy.learn,"forbidden",403);
  await q("UPDATE agent_preferences SET dismissed=$3,version=version+1 WHERE workspace_id=$1 AND owner=$2",
    [c.space.id,c.user.id,JSON.stringify([...new Set([...current.dismissed,option])])]);
}

export async function observeDecision(q:Query,c:Context,proposal:Entry<"proposal">,decision:"approve"|"reject"|"apply") {
  if (!(await preference(q,c)).policy.learn) return;
  const option=String((proposal.data.candidate as {type?:string}|undefined)?.type??"");
  if (!["earlier","review","extend","moveMeeting","batchPlan","customPlan"].includes(option)) return;
  await q(`INSERT INTO agent_choices(workspace_id,owner,proposal,option,decision) VALUES($1,$2,$3,$4,$5)
    ON CONFLICT(workspace_id,owner,proposal) DO UPDATE SET decision=EXCLUDED.decision WHERE agent_choices.decision<>'reject'`,
    [c.space.id,c.user.id,proposal.id,option,decision]);
}

async function load(q:Query,c:Context,id:string) {
  const {rows:[run]}=await q<AgentRun>(`SELECT ${fields} FROM agent_runs WHERE workspace_id=$1 AND owner=$2 AND id=$3 FOR UPDATE`,[c.space.id,c.user.id,id]);
  requireValue(run&&(c.clock===undefined||Date.parse(run.updated_at)<=c.clock),"missingRecord",404);
  return run;
}
async function save(q:Query,c:Context,run:AgentRun) {
  const {rows:[next]}=await q<AgentRun>(`UPDATE agent_runs SET version=version+1, status=$5,goal=$6,config=$7,state=$8,updated_at=COALESCE($9::timestamptz,now())
    WHERE workspace_id=$1 AND owner=$2 AND id=$3 AND version=$4 RETURNING ${fields}`,
    [c.space.id,c.user.id,run.id,run.version,run.status,run.goal,JSON.stringify(run.config),JSON.stringify(run.state),c.clock===undefined?null:new Date(c.clock).toISOString()]);
  requireValue(next,"stale",409);
  await keepGuidedRun(q,c,next);
  return next;
}
function record(run:AgentRun,tool:string,count?:number,issue?:string) {
  run.state.steps=[...run.state.steps??[],{tool,at:new Date().toISOString(),count,issue}].slice(-30);
}
function review(run:AgentRun, issue?:string) {
  if (issue) run.state.error=issue;
  run.status=run.config.track?"tracking":"review";
}
function requeue(run:AgentRun) {
  run.status="queued";
  run.state={steps:run.state.steps,negotiation:run.state.negotiation,approval:run.state.approval,
    rounds:run.state.rounds,projectDraft:run.state.projectDraft,calendarDraft:run.state.calendarDraft,draft:run.state.draft,draftType:run.state.draftType,outcome:run.state.outcome,changes:run.state.changes,
    researchAt:run.config.dynamicPlan?undefined:run.state.researchAt,result:run.state.result?.knowledge?{knowledge:run.state.result.knowledge}:undefined};
}

async function step(q:Query,c:Context,run:AgentRun) {
  const rows=agentRows(c);
  if (run.status==="queued") {run.status="understanding";return;}
  if (run.status==="understanding") {
    const {delayHours,location,newProject,...intent}=understand(run,c,rows);
    run.state={...run.state,...intent};
    if (delayHours) run.config.delayHours=delayHours;
    if(location)run.config.locationScenario=location;
    if(newProject)run.config.newProject=newProject;
    record(run,"understand");
    run.status=intent.need?"needsInput":"planning";
    return;
  }
  if (run.status==="planning") {run.status="running";return;}
  if (run.status==="running") {
    if(run.state.intent==="openProject"){
      record(run,"read_projects",ofKind(rows,"project").length);
      record(run,"read_preferences");
      run.state.fingerprint=agentFingerprint(c);
      run.status="researching";
      return;
    }
    const analysis=await analyzeGoal(q,c,run,rows,(name,count)=>record(run,name,count));
    run.state.result={...analysis.result,knowledge:run.state.result?.knowledge};
    run.state.target=analysis.target;
    run.state.refs=analysis.refs;
    run.state.fingerprint=agentFingerprint(c);
    if (run.state.intent==="scenario"&&!analysis.result.scenario) {
      run.state.need="agentScenarioStarted";
      run.status="needsInput";
      return;
    }
    const needsKnowledge=run.state.intent==="research"||run.state.intent==="negotiation"||!analysis.result.memory?.length;
    if (run.config.research && needsKnowledge && !run.state.researchAt && !run.state.result.knowledge) run.status="researching";
    else review(run);
    return;
  }
  if (run.status==="researching" && run.state.researchAt && Date.now()-run.state.researchAt>researchLease) {
    record(run,"search_knowledge",0,"aiTimeout");
    review(run,"aiTimeout");
  }
}
const researchSchema=z.array(z.object({title:z.string().max(500),url:z.url().nullable(),excerpt:z.string().max(6000)})).max(5);
type Research = {topic:keyof typeof topics; began:number; open?:PlanInput};
type Command = z.infer<typeof agentCommand>;

export async function runAgent(actor:User,spaceId:string,raw:unknown,background=false) {
  const command=agentCommand.parse(raw);
  const pending: { research?:Research }={};
  const run=await transaction(async q=>{
    const c=await context(q,actor,spaceId,true);
    if (command.action==="create") {
      const {rows:[old]}=await q<AgentRun>(`SELECT ${fields} FROM agent_runs WHERE workspace_id=$1 AND owner=$2 AND id=$3`,[spaceId,actor.id,command.id]);
      if(old){requireValue(c.clock===undefined||Date.parse(old.updated_at)<=c.clock,"missingRecord",404);return old;}
      requireValue(await limit(q,"agent-run/"+actor.id,15,3600_000),"rateLimit",429);
      const config=command.config;
      if(config.project)get(c,config.project,"project");
      if(config.target)get(c,config.target,"handover");
      const {rows:[created]}=await q<AgentRun>(`INSERT INTO agent_runs(workspace_id,owner,id,goal,status,config,created_at,updated_at)
        VALUES($1,$2,$3,$4,'queued',$5,COALESCE($6::timestamptz,now()),COALESCE($6::timestamptz,now())) RETURNING ${fields}`,[spaceId,actor.id,command.id,command.goal,JSON.stringify(config),c.clock===undefined?null:new Date(c.clock).toISOString()]);
      await keepGuidedRun(q,c,created);
      return created;
    }
    const current=await load(q,c,command.id);
    requireValue(current.version===command.version,"stale",409);
    if(background)requireValue(current.config.track&&(await preference(q,c)).policy.level===3,"forbidden",403);
    await updateRun(q,c,current,command,pending);
    return save(q,c,current);
  }).catch(async error=>{
    if(command.action!=="advance"||!(error instanceof Problem)||["stale","forbidden","missingRecord","invalid"].includes(error.code))throw error;
    return transaction(async q=>{
      const c=await context(q,actor,spaceId,true), current=await load(q,c,command.id);
      if(current.version!==command.version)return current;
      current.status="failed"; current.state.error=error.code;
      return save(q,c,current);
    });
  });
  if (!pending.research) return run;
  const {topic,began,open}=pending.research;
  const cacheKey=open?"open/"+actor.id+"/"+hash(open.goal):topic;
  let sources:Source[]=[];
  let issue:string|undefined;
  try {
    const {rows:[cached]}=open?await transaction(q=>q<{sources:Source[]}>("SELECT sources FROM agent_research_cache WHERE topic=$1 AND expires_at>now()",[cacheKey])):{rows:[]};
    sources=researchSchema.parse(cached?.sources??await search(open?"工作实践与验收标准 "+open.goal.slice(0,180):topics[topic],false,8_000));
    if(!sources.length) issue="agentNoSources";
  } catch(error) {issue=error instanceof Problem?error.code:"aiUnavailable";}
  let outline:Awaited<ReturnType<typeof requestOpenGoal>>=null;
  let designIssue:string|undefined;
  if(open)try{
    outline=await requestOpenGoal(open,sources);
    if(!outline)designIssue="aiOutput";
  }catch(error){designIssue=error instanceof Problem?error.code:"aiUnavailable";}
  return transaction(async q=>{
    const c=await context(q,actor,spaceId,true);
    if(sources.length) await q(`INSERT INTO agent_research_cache(topic,sources,expires_at) VALUES($1,$2,now()+interval '12 hours')
      ON CONFLICT(topic) DO UPDATE SET sources=EXCLUDED.sources,expires_at=EXCLUDED.expires_at`,[cacheKey,JSON.stringify(sources)]);
    const current=await load(q,c,run.id);
    if(current.status!=="researching"||current.state.researchAt!==began)return current;
    current.state.result={...current.state.result,knowledge:{topic,sources,unavailable:!sources.length}};
    record(current,"search_knowledge",sources.length,issue);
    if(open){
      if(outline){
        const draft=outline;
        const ids=new Map(draft.stages.map(stage=>[stage.title,crypto.randomUUID()]));
        const drafts=draft.stages.map(stage=>({id:ids.get(stage.title)!,workspace_id:spaceId,owner:actor.id,project_id:null,kind:"task" as const,
          data:schemas.task.parse({title:stage.title,city:stage.city,dependencies:stage.dependsOn.map(name=>ids.get(name)!)}),
          visibility:"private" as const,version:1,source:"agent",created_at:"",updated_at:""}));
        // Unknown resources remain unassigned, so this check reports incomplete scheduling inputs.
        draft.needsSchedule=evaluate(drafts).filter(risk=>risk.code==="missing").length;
        current.state.result.projectDraft=draft;
        record(current,"outline_project",draft.stages.length);
        record(current,"calculate_availability",draft.needsSchedule);
      }else record(current,"outline_project",0,designIssue);
    }
    review(current,designIssue??issue);
    return save(q,c,current);
  });
}

async function updateRun(q:Query,c:Context,run:AgentRun,command:Exclude<Command,{action:"create"}>,pending:{research?:Research}) {
  const {action}=command;
  if(action==="pause"){
    requireValue(!terminal.includes(run.status)&&run.status!=="paused","invalid");
    run.state.resume=run.status;
    run.status="paused";
    return;
  }
  if(action==="resume"){
    requireValue(run.status==="paused","invalid");
    run.status=run.state.resume??"queued";
    if(run.status==="researching"&&run.state.researchAt)review(run,"aiTimeout");
    return;
  }
  if(action==="cancel"){
    requireValue(!terminal.includes(run.status),"invalid");
    run.status="cancelled";
    return;
  }
  if(action==="revise"||action==="refresh"){
    requireValue(!terminal.includes(run.status),"invalid");
    if(action==="revise"){
      if(command.config.project)get(c,command.config.project,"project");
      if(command.config.target)get(c,command.config.target,"handover");
      requireValue(!run.state.approval&&!run.state.negotiation,"invalid");
      run.goal=command.goal;
      run.config=command.config;
    }
    requeue(run);
    return;
  }
  if(action==="complete"){
    const applied=run.state.approval&&ofKind(visible(c),"proposal").some(row=>row.id===run.state.approval&&row.data.status==="applied");
    requireValue(["review","tracking"].includes(run.status)||applied,"invalid");
    run.status="completed";
    return;
  }
  if(action==="advance"){
    requireValue(active.includes(run.status),"invalid");
    if(run.status==="researching"&&!run.state.researchAt){
      const topic=researchTopic(run);
      if(run.state.intent==="openProject"){
        if(!process.env.ZHIHU_ACCESS_SECRET||!await limit(q,"agent-open-plan/"+c.user.id,6,3600_000))review(run,"aiUnavailable");
        else {
          run.state.researchAt=Date.now();
          pending.research={topic,began:run.state.researchAt,open:planInput(run,agentRows(c))};
        }
        return;
      }
      const {rows:[cached]}=await q<{sources:Source[]}>("SELECT sources FROM agent_research_cache WHERE topic=$1 AND expires_at>now()",[topic]);
      if(cached){
        run.state.result={...run.state.result,knowledge:{topic,sources:cached.sources,cached:true}};
        record(run,"search_knowledge",cached.sources.length);
        review(run);
      } else if(!process.env.ZHIHU_ACCESS_SECRET||!await limit(q,"agent-research/"+c.user.id,3,3600_000)){
        record(run,"search_knowledge",0,"aiUnavailable");
        review(run,"aiUnavailable");
      } else {
        run.state.researchAt=Date.now();
        pending.research={topic,began:run.state.researchAt};
      }
      return;
    }
    requireValue(run.status!=="researching"||Boolean(run.state.researchAt&&Date.now()-run.state.researchAt>researchLease),"stale",409);
    await step(q,c,run);
    return;
  }
  requireValue(!terminal.includes(run.status)&&run.status!=="paused","invalid");
  if (action==="feedback") {
    const approval=run.state.approval?(get(c,run.state.approval,"proposal") as Entry<"proposal">):undefined;
    if (approval?.data.status==="applied") await recordOutcome(q,c,approval.id,approval.version,command.note,command.lesson);
    run.state.result={...run.state.result,feedback:command.note};
    run.state.outcome=command.note;
    record(run,"record_feedback");
    if(approval?.data.status==="applied")record(run,"propose_memory");
    return;
  }
  requireValue(run.state.fingerprint===agentFingerprint(c),"planStale",409);
  if(action==="projectDraft"){
    manager(c);
    const draft=requireValue(projectDraftData(run),"invalid");
    const old=ofKind(visible(c),"draft").find(row=>row.id===run.state.projectDraft);
    if(old&&old.data.status==="draft")return;
    requireValue(!old,"stale",409);
    requireValue(!ofKind(c.rows,"project").some(row=>row.data.title.normalize("NFKC").toLowerCase()===draft.project?.normalize("NFKC").toLowerCase()),"mergeRequired",409);
    const created=await insert(q,c,"draft",{draft,report:run.goal,reportHash:hash(run.goal),status:"draft",agentProject:true},
      {visibility:"private",source:"agent"});
    run.state.projectDraft=created.id;
    record(run,"create_draft");
    await touch(q,c);
    return;
  }
  if(action==="calendarDraft"){
    const choice=requireValue(run.state.result?.location?.options.find(option=>option.id===command.option&&option.moves.length>0),"noPlan",409);
    const existing=ofKind(visible(c),"proposal").find(row=>row.id===run.state.calendarDraft&&isCalendarPlan(row)&&row.data.status==="draft");
    if(existing&&JSON.stringify(existing.data.moves)===JSON.stringify(choice.moves))return;
    requireValue(!run.state.calendarDraft||existing,"stale",409);
    const draft=await createCalendarDraft(q,c,choice.moves,existing);
    run.state.calendarDraft=draft.id;
    // Calendar plans use the same approval tracking once the user submits them.
    run.state.approval=draft.id;
    record(run,"create_draft");
    return;
  }
  const target=get(c,requireValue(run.state.target),"handover");
  if(action==="negotiate"){
    if(run.state.negotiation){
      const prior=(get(c,run.state.negotiation,"negotiation") as Entry<"negotiation">);
      if(prior.data.status==="open")return;
    }
    requireValue((run.state.rounds??0)<3,"agentRoundLimit",409);
    const transfer=target as Entry<"handover">;
    const people=ofKind(agentRows(c),"person");
    const participants=[transfer.data.provider,transfer.data.receiver].map(who=>people.find(person=>person.id===who)?.data.user??who);
    requireValue(c.members.some(member=>member.id!==c.user.id&&participants.includes(member.id)),"agentNoRecipients",409);
    const request=await negotiate(q,c,target.id,command.message);
    run.state.negotiation=request.id;
    run.state.rounds=(run.state.rounds??0)+1;
    run.status="members";
    record(run,"initiate_negotiation");
    return;
  }
  if(action==="scenarioDraft"){
    const scenario=requireValue(run.state.result?.scenario,"noPlan",409);
    requireValue(scenario.comparisons?.some(item=>item.end===command.end&&item.valid),"noPlan",409);
    const edit={expected:scenario.expected,windowEnd:command.end};
    await editCandidate(q,c,target.id,target.version,edit);
    const existing=ofKind(visible(c),"proposal").find(row=>row.id===run.state.draft&&row.data.status==="draft");
    if(existing&&JSON.stringify(existing.data.edit)===JSON.stringify(edit))return;
    const draft=await savePlanDraft(q,c,target.id,target.version,edit,"ai",undefined,existing?{id:existing.id,version:existing.version}:undefined);
    run.state.draft=draft.id;
    run.state.draftType="customPlan";
    record(run,"create_draft");
    return;
  }
  if(action==="draft"){
    const choice=requireValue(run.state.result?.plans?.find(plan=>plan.type===command.option&&plan.validated),"noPlan",409);
    const existing=ofKind(visible(c),"proposal").find(row=>row.id===run.state.draft&&row.data.status==="draft");
    if(existing&&run.state.draftType===choice.type&&existing.data.basePreview===choice.preview)return;
    const {expected,windowEnd}=choice.change;
    const draft=await savePlanDraft(q,c,target.id,target.version,{expected:expected??undefined,windowEnd:windowEnd??undefined},
      "ai",choice.preview,existing?{id:existing.id,version:existing.version}:undefined);
    run.state.draft=draft.id;
    run.state.draftType=choice.type;
    record(run,"create_draft");
    return;
  }
  if(action==="approve"){
    if(run.state.approval){
      const prior=(get(c,run.state.approval,"proposal") as Entry<"proposal">);
      if(["awaiting","ready","applied"].includes(String(prior.data.status)))return;
    }
    if(run.state.negotiation){
      const request=(get(c,run.state.negotiation,"negotiation") as Entry<"negotiation">);
      requireValue(request.data.status==="resolved","agentWaitForMembers",409);
      const replies=new Map<string,string>();
      const messages=z.array(z.object({user:z.string(),stance:z.enum(["accept","decline","conditions"]).optional()})).parse(request.data.messages);
      for(const reply of messages)if(reply.stance)replies.set(reply.user,reply.stance);
      requireValue([...replies.values()].every(stance=>stance==="accept"),"agentNegotiationDisagreement",409);
    }
    const choice=requireValue(run.state.result?.plans?.find(plan=>plan.type===command.option&&plan.validated),"noPlan",409);
    const draft=ofKind(visible(c),"proposal").find(row=>row.id===run.state.draft&&row.data.status==="draft");
    const proposal=await propose(q,c,target.id,choice.type,target.version,choice.preview,undefined,undefined,"ai",
      draft?{id:draft.id,version:draft.version}:undefined);
    await update(q,c,proposal,{...proposal.data,agentRun:run.id,negotiationId:run.state.negotiation,
      knowledgeSources:run.state.result?.knowledge?.sources.map(({title,url})=>({title,url}))},"scheduler");
    run.state.approval=proposal.id;
    run.status="approval";
    record(run,"request_approval");
  }
}

function localClock(timeZone:string,now:number) {
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(now);
  const get=(name:string)=>parts.find(part=>part.type===name)?.value??"";
  return {day:[get("year"),get("month"),get("day")].join("-"),clock:get("hour")+":"+get("minute")};
}
function quiet(settings:User["settings"],clock:string) {
  const {quietStart:start,quietEnd:end}=settings;
  return Boolean(start&&end&&start!==end&&(start<end?clock>=start&&clock<end:clock>=start||clock<end));
}

function filterBrief(brief:AgentBrief,allowed:Set<string>,knowledge=false):AgentBrief {
  const keep=(ids:string[]|undefined)=>(ids??[]).filter(id=>allowed.has(id));
  return {...brief,knowledge:knowledge?brief.knowledge:undefined,
    agenda:keep(brief.agenda),done:keep(brief.done),focus:keep(brief.focus),decisions:keep(brief.decisions),
    followups:keep(brief.followups),differences:keep(brief.differences),
    riskItems:brief.riskItems?.filter(item=>allowed.has(item.id))};
}
function dueBriefs(clock:string):AgentBrief["phase"][] {
  return clock>="18:00"?["morning","evening"]:clock>="07:00"?["morning"]:[];
}
async function storeBrief(q:Query,c:Context,policy:AgentPolicy,day:string,phase:AgentBrief["phase"],now:number,refresh=false) {
  const key=[c.space.id,c.user.id,day,phase];
  const {rows:[existing]}=await q<{data:BriefRecord}>(`SELECT data FROM agent_briefs
    WHERE workspace_id=$1 AND owner=$2 AND day=$3 AND phase=$4`,key);
  if(existing?.data.generatedAt&&!refresh)return {data:existing.data,created:false};
  const {data,topic}=await makeBrief(q,c,day,phase,policy.timeZone,now);
  const record:BriefRecord={...data,researchTopic:topic,
    knowledge:existing?.data.knowledge?.topic===topic?existing?.data.knowledge:undefined};
  await q(`INSERT INTO agent_briefs(workspace_id,owner,day,phase,data) VALUES($1,$2,$3,$4,$5)
    ON CONFLICT (workspace_id,owner,day,phase) DO UPDATE SET data=EXCLUDED.data`,[...key,JSON.stringify(record)]);
  return {data:record,created:!existing};
}
export async function agentBriefFeed(q:Query,c:Context,refresh:boolean,demo=false,now=workspaceNow(c)):Promise<AgentBriefFeed> {
  const {policy}=await preference(q,c);
  const {day,clock}=localClock(policy.timeZone,now);
  if(demo&&c.clock!==undefined){
    const preview=(await makeBrief(q,c,day,clock>="18:00"?"evening":"morning",policy.timeZone,now)).data;
    return {today:day,briefs:[],preview};
  }
  const due=dueBriefs(clock);
  const latest=due.at(-1)??"morning";
  if(!demo&&policy.level>=2&&!quiet(c.user.settings,clock))
    for(const phase of due)await storeBrief(q,c,policy,day,phase,now,refresh&&phase===latest);
  const {rows}=await q<{data:AgentBrief}>(`SELECT data FROM agent_briefs WHERE workspace_id=$1 AND owner=$2
    AND ($3 OR day<=$4) ORDER BY day DESC, (phase='evening') DESC LIMIT 8`,[c.space.id,c.user.id,demo,day]);
  const today=demo?rows[0]?.data.day??day:day;
  const allowed=new Set(agentRows(c).map(row=>row.id));
  const briefs=policy.level>=2?rows.map(({data})=>filterBrief(data,allowed,policy.backgroundResearch)):[];
  const preview=!demo&&!briefs.some(brief=>brief.day===today&&brief.phase===latest)
    ?filterBrief((await makeBrief(q,c,day,latest,policy.timeZone,now)).data,allowed):undefined;
  return {today,briefs,preview};
}

export async function runAgentCron(now=Date.now()) {
  const jobs=await transaction(async q=>(await q<User & {workspace_id:string;policy:AgentPolicy}>(`SELECT u.id,u.name,u.email,u.settings,p.workspace_id,p.policy
    FROM agent_preferences p JOIN users u ON u.id=p.owner JOIN memberships m ON m.workspace_id=p.workspace_id AND m.user_id=p.owner
    WHERE (p.policy->>'level')::int>=2 AND NOT EXISTS (SELECT 1 FROM guided_visits g WHERE g.owner=p.owner)
    ORDER BY p.owner,p.workspace_id`)).rows);
  let briefs=0, progressed=0, failures=0;
  let researched=false;
  type BriefResearch={day:string;topic:keyof typeof topics};
  for(const job of jobs.slice(Math.floor(now/300_000)%Math.max(1,Math.ceil(jobs.length/8))*8).slice(0,8)){
    try {
      const counts=await transaction(async q=>{
        const c=await context(q,job,job.workspace_id,true);
        const {policy}=await preference(q,c);
        if(policy.level<2)return {briefs:0,progressed:0};
        const {day,clock}=localClock(policy.timeZone,now);
        let count=0;
        let briefResearch:BriefResearch|undefined;
        if(!quiet(job.settings,clock)){
          for(const phase of dueBriefs(clock)){
            const {data,created}=await storeBrief(q,c,policy,day,phase,now);
            const topic=data.researchTopic;
            if(created)count++;
            if(phase==="morning"&&topic&&policy.backgroundResearch&&!data.knowledge){
              const {rows:[cached]}=await q<{sources:Source[]}>("SELECT sources FROM agent_research_cache WHERE topic=$1 AND expires_at>now()",[topic]);
              if(cached)await q(`UPDATE agent_briefs SET data=data||$4::jsonb WHERE workspace_id=$1 AND owner=$2 AND day=$3 AND phase='morning'`,
                [c.space.id,c.user.id,day,JSON.stringify({knowledge:{topic,sources:cached.sources}})]);
              else if(!researched&&process.env.ZHIHU_ACCESS_SECRET&&await limit(q,"agent-brief-research/"+job.id,1,24*3600_000))briefResearch={day,topic};
            }
          }
        }
        if(policy.level<3||quiet(job.settings,clock))return {briefs:count,progressed:0,briefResearch};
        const {rows:[run]}=await q<AgentRun>(`SELECT ${fields} FROM agent_runs WHERE workspace_id=$1 AND owner=$2
          AND config->>'track'='true' AND status=ANY($3::text[]) AND updated_at<now()-interval '30 seconds'
          AND (created_at>now()-interval '30 days' OR status IN ('tracking','members','approval'))
          ORDER BY updated_at LIMIT 1 FOR UPDATE`,[c.space.id,job.id,[...active,"tracking","members","approval"]]);
        if(!run)return {briefs:count,progressed:0,briefResearch};
        if(run.status==="researching"&&!run.state.researchAt){
          if(!researched&&!briefResearch&&run.config.research)return {briefs:count,progressed:0,research:{id:run.id,version:run.version}};
          return {briefs:count,progressed:0,briefResearch};
        }
        if(active.includes(run.status))await step(q,c,run);
        else {
          const approval=ofKind(visible(c),"proposal").find(row=>row.id===run.state.approval);
          if(approval?.data.status==="applied"){run.status="tracking";run.state.applied=true;}
          if(approval?.data.status==="rejected"||approval?.data.status==="reverted"){run.state.need=undefined;run.status="review";}
          const negotiation=ofKind(visible(c),"negotiation").find(row=>row.id===run.state.negotiation);
          if(run.status==="members"&&negotiation?.data.status==="resolved")requeue(run);
          if(run.status==="tracking"&&run.state.fingerprint!==agentFingerprint(c)){
            run.state.changes=(run.state.changes??0)+1;
            record(run,"track_goal");
            const target=agentRows(c).find(row=>row.id===run.state.target);
            if(target)await followup(q,c,job.id,"agentGoalChanged",target,day);
            requeue(run);
          }
        }
        await save(q,c,run);
        return {briefs:count,progressed:1,briefResearch};
      });
      briefs+=counts.briefs;
      progressed+=counts.progressed;
      if(counts.briefResearch){
        researched=true;
        const {day,topic}=counts.briefResearch;
        const sources=researchSchema.parse(await search(topics[topic],false,8_000));
        if(sources.length)await transaction(async q=>{
          const c=await context(q,job,job.workspace_id,true);
          const {policy}=await preference(q,c);
          if(policy.level<2||!policy.backgroundResearch)return;
          await q(`INSERT INTO agent_research_cache(topic,sources,expires_at) VALUES($1,$2,now()+interval '12 hours')
            ON CONFLICT(topic) DO UPDATE SET sources=EXCLUDED.sources,expires_at=EXCLUDED.expires_at`,[topic,JSON.stringify(sources)]);
          await q(`UPDATE agent_briefs SET data=data||$4::jsonb WHERE workspace_id=$1 AND owner=$2 AND day=$3 AND phase='morning'`,
            [c.space.id,c.user.id,day,JSON.stringify({knowledge:{topic,sources}})]);
        });
      }
      if(counts.research){
        researched=true;
        await runAgent(job,job.workspace_id,{action:"advance",...counts.research},true);
        progressed++;
      }
    }catch {failures++;}
  }
  return {briefs,progressed,failures};
}

export async function pruneAgentBriefs(q:Query, now=Date.now()) {
  await q("DELETE FROM agent_briefs WHERE day<$1",[dateKey(now-14*DAY)]);
  await q("DELETE FROM agent_choices WHERE created_at<now()-interval '90 days'");
}

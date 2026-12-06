"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowRight, CalendarClock, Check, ChevronRight, CircleAlert, ClipboardList, Clock3, GitCompareArrows, Pause, Play } from "lucide-react";
import { defaultPolicy, type LocationResult, type AgentHome, type AgentPolicy, type AgentResult, type AgentRun } from "@/lib/agent-contract";
import { formatDate } from "@/lib/i18n";
import { ofKind } from "@/lib/model";
import { api, errorCode, titleOf, type Actions, type AgentSeed } from "./client";
import { canSimulateHandover } from "./client";
import { riskKey } from "./risk-groups";
import { PlanDiff } from "./records";
import { Notice, Status } from "./ui";
import { PortfolioPreview } from "./portfolio";

const advancing = ["queued","understanding","planning","running","researching"];
const ending = ["completed","cancelled"];
const key = (value:string) => "agent_" + value;
const timestamp = (value:string|number,actions:Actions) =>
  formatDate(value,actions.locale,{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});

function useAgentHome(actions:Actions) {
  const workspace=actions.snapshot.space.id;
  const [home,setHome]=useState<AgentHome>();
  const [error,setError]=useState("");
  const refresh=useCallback(async()=>{
    try {
      setHome(await api<AgentHome>("workspace/"+workspace+"/agent"));
      setError("");
    } catch(error){setError(errorCode(error));}
  },[workspace]);
  useEffect(()=>{const timer=window.setTimeout(()=>void refresh(),0);return ()=>window.clearTimeout(timer);},[refresh]);
  return {home,error,refresh};
}

export function AgentGoals({actions,active,seed,knowledgeAvailable}:{actions:Actions;active:boolean;seed?:AgentSeed;knowledgeAvailable:boolean}) {
  const {t,snapshot}=actions;
  const {home,error:readError,refresh}=useAgentHome(actions);
  const [goal,setGoal]=useState(seed?.goal??"");
  const [project,setProject]=useState(seed?.project??"");
  const [target,setTarget]=useState(seed?.target??"");
  const [day,setDay]=useState(seed?.day??"");
  const [place,setPlace]=useState("online");
  const [experiment,setExperiment]=useState<""|"cluster"|"leave"|"excludeCity"|"newProject">("");
  const [scenarioCity,setScenarioCity]=useState<"HK"|"SZ">("HK");
  const [team,setTeam]=useState("");
  const [leaveDays,setLeaveDays]=useState(1);
  const [projectTitle,setProjectTitle]=useState("");
  const [delay,setDelay]=useState("");
  const [track,setTrack]=useState(false);
  const [research,setResearch]=useState(false);
  const [creating,setCreating]=useState(Boolean(seed&&!seed.id));
  const [editing,setEditing]=useState<AgentRun>();
  const [selected,setSelected]=useState(seed?.id??"");
  const [current,setCurrent]=useState<AgentRun>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [creationId,setCreationId]=useState("");
  const loaded=home?.runs.find(item=>item.id===selected)??home?.runs[0];
  const run=current&&(!loaded||loaded.id===current.id&&current.version>loaded.version)?current:loaded;
  const endpoint="workspace/"+snapshot.space.id+"/agent";
  const invoke=useCallback(async(body:Record<string,unknown>)=>{
    const value=await api<AgentRun>(endpoint,body);
    setCurrent(value);
    setSelected(value.id);
    return value;
  },[endpoint]);

  const runId=run?.id, version=run?.version, phase=run?.status, researchAt=run?.state.researchAt;
  useEffect(()=>{
    if(!runId||!version||!phase||!advancing.includes(phase)||busy||error||run?.state.stale&&run.state.need==="agentScopeChanged")return;
    let online=true;
    const delay=phase==="researching"&&researchAt?Math.max(350,researchAt+38_100-Date.now()):260;
    const timer=window.setTimeout(()=>{
      void invoke({action:"advance",id:runId,version}).catch(reason=>{
        if(!online)return;
        if(errorCode(reason)==="stale")void refresh();
        else setError(errorCode(reason));
      });
    },delay);
    return ()=>{online=false;window.clearTimeout(timer);};
  },[active,busy,error,invoke,phase,refresh,researchAt,runId,version,run?.state.need,run?.state.stale]);

  useEffect(()=>{
    if(!active)return;
    const timer=window.setInterval(()=>{void refresh();},15_000);
    return ()=>window.clearInterval(timer);
  },[active,refresh]);

  async function send(action:string,fields:Record<string,unknown>={},intendedRun=run) {
    setBusy(true);
    setError("");
    try {
      const body=action!=="create"&&intendedRun?{id:intendedRun.id,version:intendedRun.version}:{};
      const payload={action,...body,...fields};
      if(["calendarDraft","projectDraft","draft","approve","negotiate","feedback","scenarioDraft"].includes(action)){
        const value=await actions.act("agent",payload) as AgentRun;
        setCurrent(value);
        setSelected(value.id);
        return value;
      }
      return await invoke(payload);
    } catch(error){
      setError(errorCode(error));
      if(errorCode(error)==="stale")void refresh();
    } finally {setBusy(false);}
  }
  function editGoal(value:AgentRun) {
    setEditing(value);
    setGoal(value.goal);
    setProject(value.config.project ?? value.state.project ?? "");
    setTarget(value.config.target ?? value.state.target ?? "");
    const scenario=value.config.locationScenario;
    setExperiment(scenario?.kind??(value.config.newProject?"newProject":""));
    setDay(scenario?.day??value.config.day??"");
    setScenarioCity(scenario&&scenario.kind!=="leave"?scenario.city:"HK");
    setTeam(scenario?.kind==="leave"?scenario.team:"");
    setLeaveDays(scenario?.kind==="leave"?scenario.days:1);
    setProjectTitle(value.config.newProject??"");
    setPlace(value.config.place??"online");
    setDelay(value.config.delayHours?String(value.config.delayHours):"");
    setResearch(value.config.research);
    setTrack(value.config.track);
    setCreating(true);
  }
  async function submit() {
    const id=creationId||crypto.randomUUID();
    setCreationId(id);
    const locationScenario=experiment==="leave"?{kind:experiment,day,team,days:leaveDays}:
      experiment==="cluster"||experiment==="excludeCity"?{kind:experiment,day,city:scenarioCity}:undefined;
    const config={project:experiment==="newProject"?undefined:project||undefined,target:experiment?undefined:target||undefined,
      research,track,day:day||undefined,place,delayHours:!experiment&&delay?Number(delay):undefined,
      locationScenario,newProject:experiment==="newProject"&&projectTitle?projectTitle:undefined,
      dynamicPlan:research&&!experiment&&!project&&!target||research&&experiment==="newProject",
      locale:actions.locale};
    const saved=await send(editing?"revise":"create",{goal,config,...(!editing?{id}:{})},editing);
    if(saved){setCreating(false);setEditing(undefined);setCreationId("");void refresh();}
  }
  const projects=ofKind(snapshot.rows,"project").filter(row=>!row.data.archived&&row.source!=="statusOnly");
  const handovers=ofKind(snapshot.rows,"handover").filter(row=>(!project||row.project_id===project)&&row.source!=="statusOnly");
  const entries=home?.runs??[];
  const startNew=()=>{setExperiment("");setProjectTitle("");setTeam("");setLeaveDays(1);setGoal("");setProject("");setTarget("");setDay("");setDelay("");setEditing(undefined);setCreationId("");setCreating(true);};
  return <section className="assistant-section agent-goals stack">
    <Status t={t} error={error||readError}/>
    {(creating||(!run&&!readError&&home))&&<form className="agent-composer stack" onSubmit={event=>{event.preventDefault();void submit();}}>
      <label>{t("agentGoalLabel")}<textarea autoFocus={Boolean(seed)} required minLength={4} maxLength={500} rows={3}
        placeholder={t("agentGoalPlaceholder")} value={goal} onChange={event=>setGoal(event.target.value)}/></label>
      {!goal&&<div className="button-group agent-mode-shortcuts">
        {(["cluster","leave","newProject"] as const).map(mode=><button className="secondary" type="button" key={mode}
          onClick={()=>{setExperiment(mode);setGoal(t("agentMode_"+mode));}}>{t("agentMode_"+mode)}</button>)}
      </div>}
      <details open={Boolean(editing?.state.need||seed?.target||experiment)} className="agent-disclosure">
        <summary>{t("agentScope")}</summary>
        <div className="formgrid">
          <label>{t("agentWorkMode")}<select value={experiment} onChange={event=>setExperiment(event.target.value as typeof experiment)}>
            <option value="">{t("agentModeAuto")}</option>
            {(["cluster","leave","excludeCity","newProject"] as const).map(mode=><option key={mode} value={mode}>{t("agentMode_"+mode)}</option>)}
          </select></label>
          {experiment==="newProject"?<label>{t("agentNewProjectName")}<input required maxLength={160} value={projectTitle} onChange={event=>setProjectTitle(event.target.value)}/></label>:<>
          <label>{t("project")}<select value={project} onChange={event=>{setProject(event.target.value);setTarget("");}}>
            <option value="">{t("agentMatchProject")}</option>{projects.map(row=><option key={row.id} value={row.id}>{row.data.title}</option>)}
          </select></label>
          {!experiment&&<label>{t("handover")}<select value={target} onChange={event=>setTarget(event.target.value)}>
            <option value="">{t("agentMatchHandover")}</option>{handovers.map(row=><option key={row.id} value={row.id}>{row.data.title}</option>)}
          </select></label>}
          {!experiment&&<label>{t("agentDelayHours")}<input type="number" min={1} max={168} value={delay} onChange={event=>setDelay(event.target.value)}/></label>}
          <label>{t(experiment?"agentScenarioDay":"agentWorkDate")}<input type="date" required={Boolean(experiment)} value={day} onChange={event=>setDay(event.target.value)}/></label>
          {experiment==="leave"&&<>
            <label>{t("team")}<select required value={team} onChange={event=>setTeam(event.target.value)}>
              <option value="">{t("agentChooseTeam")}</option>{ofKind(snapshot.rows,"team").map(row=><option value={row.id} key={row.id}>{row.data.title}</option>)}
            </select></label>
            <label>{t("agentLeaveDays")}<input required type="number" value={leaveDays} min={1} max={7} onChange={event=>setLeaveDays(Number(event.target.value))}/></label>
          </>}
          {(experiment==="cluster"||experiment==="excludeCity")&&<label>{t("city")}<select value={scenarioCity} onChange={event=>setScenarioCity(event.target.value as typeof scenarioCity)}>
            <option value="HK">{t("HK")}</option><option value="SZ">{t("SZ")}</option>
          </select></label>}
          {!experiment&&<label>{t("place")}<select value={place} onChange={event=>setPlace(event.target.value)}>
            {["online","SZ","HK"].map(option=><option value={option} key={option}>{t(option)}</option>)}
          </select></label>}</>}
        </div>
      </details>
      <div className="agent-options">
      {knowledgeAvailable&&<label className="checkbox"><input type="checkbox" checked={research} onChange={event=>setResearch(event.target.checked)}/>
        {t((!experiment&&!project&&!target||experiment==="newProject")?"agentOpenConsent":"agentResearchConsent")}</label>}
        {home?.policy.level===3&&<label className="checkbox"><input type="checkbox" checked={track} onChange={event=>setTrack(event.target.checked)}/>{t("agentTrackConsent")}</label>}
      </div>
      <div className="button-group">
        <button className="primary" disabled={busy||goal.trim().length<4}>{t(editing?"agentSaveGoal":"agentStart")}<ArrowRight size={16}/></button>
        {run&&<button className="secondary" type="button" onClick={()=>{setCreating(false);setEditing(undefined);}}>{t("cancel")}</button>}
      </div>
    </form>}
    {run&&!creating&&<>
      <div className="agent-selector">
        {entries.length>1&&<label><select aria-label={t("agentSwitchGoal")} value={run.id} onChange={event=>{setCurrent(undefined);setSelected(event.target.value);setError("");}}>
          <option value={run.id}>{t("agentSwitchGoal")}</option>{entries.filter(item=>item.id!==run.id).map(item=><option value={item.id} key={item.id}>{item.goal}</option>)}
        </select></label>}
        <button type="button" className="secondary" onClick={startNew}>{t("agentNewGoal")}</button>
      </div>
      <AgentRunView key={run.id} actions={actions} run={run} busy={busy} send={send} editGoal={()=>editGoal(run)}/>
    </>}
    {!home&&!readError&&<Status t={t} status="loading"/>}
  </section>;
}

function AgentRunView({actions,run,busy,send,editGoal}:{actions:Actions;run:AgentRun;busy:boolean;
  send:(action:string,fields?:Record<string,unknown>)=>Promise<AgentRun|undefined>;editGoal:()=>void}) {
  const {t,snapshot}=actions;
  const [message,setMessage]=useState("");
  const [note,setNote]=useState("");
  const [lesson,setLesson]=useState("");
  const [option,setOption]=useState("");
  const result=run.state.result;
  const related=(id?:string|null)=>snapshot.rows.find(row=>row.id===id);
  const target=ofKind(snapshot.rows,"handover").find(row=>row.id===run.state.target);
  const negotiation=ofKind(snapshot.rows,"negotiation").find(row=>row.id===run.state.negotiation);
  const proposal=ofKind(snapshot.rows,"proposal").find(row=>row.id===run.state.approval);
  const draft=ofKind(snapshot.rows,"proposal").find(row=>row.id===run.state.draft);
  const projectDraft=ofKind(snapshot.rows,"draft").find(row=>row.id===run.state.projectDraft);
  const calendarDraft=ofKind(snapshot.rows,"proposal").find(row=>row.id===run.state.calendarDraft);
  const activeProposal=proposal&&["awaiting","ready","applied"].includes(String(proposal.data.status));
  const pendingMembers=negotiation?.data.status==="open";
  const responses=new Map<string,string>();
  if(Array.isArray(negotiation?.data.messages)){
    for(const message of negotiation.data.messages as {user:string;stance?:string}[])if(message.stance)responses.set(message.user,message.stance);
  }
  const unresolved=[...responses.values()].some(stance=>stance!=="accept");
  const validPlans=result?.plans?.filter(plan=>plan.validated)??[];
  const choice=validPlans.find(plan=>plan.type===option)??validPlans[0];
  const canAct=!ending.includes(run.status)&&run.status!=="paused";
  const actual=run.status==="approval"&&proposal?.data.status==="applied"?"tracking":run.status;
  const taskCount=result?.tasks?.length??0;
  const completed=result?.tasks?.filter(task=>task.done).length??0;
  const num=new Intl.NumberFormat(actions.locale,{maximumFractionDigits:2});
  const title=(id:string)=>{const row=related(id);return row?titleOf(row,t):t("unknown");};
  const rowLink=(id:string)=>{const row=related(id);return row?<button className="plain agent-link" type="button" onClick={()=>actions.open(row)}>{title(id)}<ChevronRight size={14}/></button>:null;};
  return <article className="agent-run stack">
    <header className="agent-run-heading">
      <span className="agent-status" data-phase={actual} role="status">{t(key(actual))}</span>
      <h3>{run.goal}</h3>
      {run.state.project&&<small>{title(run.state.project)}</small>}
    </header>
    {run.state.need&&<Notice tone="warning">{t(run.state.need)}</Notice>}
    {run.state.stale&&result&&<Notice tone="warning">{t("agentStale")}</Notice>}
    {run.state.error&&<Notice tone={actual==="failed"?"error":"info"}>{t(run.state.error)}</Notice>}
    {result?.projectDraft&&<section className="agent-scenario stack">
      <h4><ClipboardList size={16}/>{result.projectDraft.title}</h4>
      <p>{t("agentNewDraftMissing")}</p>
      {!result.projectDraft.method&&<small>{t("agentOutlineBasis")}</small>}
      {!!result.projectDraft.completion?.length&&<div className="stack"><strong>{t("agentDoneWhen")}</strong>
        <ul>{result.projectDraft.completion.map((item,i)=><li key={i}>{item}</li>)}</ul></div>}
      <ol className="agent-stage-list">{result.projectDraft.stages.map(stage=><li key={stage.title}>
        <strong>{stage.title}</strong>{stage.dependsOn.length>0&&<small>{t("sandboxNeedsFirst")} {stage.dependsOn.join(" · ")}</small>}
      </li>)}</ol>
      {result.projectDraft.handover&&<section className="agent-project-handover">
        <h5>{result.projectDraft.handover.title}</h5>
        <p>{result.projectDraft.handover.before} <ArrowRight size={15} aria-hidden/> {result.projectDraft.handover.after}</p>
      </section>}
      {!!result.projectDraft.questions?.length&&<details className="agent-disclosure"><summary>{t("draftMissing")}</summary>
        <ul>{result.projectDraft.questions.map((item,i)=><li key={i}>{item}</li>)}</ul></details>}
      {projectDraft?<button className="secondary" type="button" onClick={()=>actions.open(projectDraft)}>{t(projectDraft.data.status==="draft"?"agentReviewProjectDraft":"agentProjectCreated")}<ChevronRight size={15}/></button>:
        canAct&&<button className="primary" type="button" disabled={busy||run.state.stale} onClick={()=>void send("projectDraft")}>{t("agentSaveProjectDraft")}</button>}
    </section>}
    {result?.portfolio&&<PortfolioPreview result={result.portfolio} actions={actions} onSubmit={async option=>{
      const row=await actions.act("portfolio",{preview:option.preview}) as import("@/lib/model").Entry<"proposal">;
      actions.open(row);
    }}/>}
    {result?.location&&<LocationComparison result={result.location} actions={actions} busy={busy}
      select={canAct&&!run.state.stale&&(!calendarDraft||calendarDraft.data.status==="draft")?id=>void send("calendarDraft",{option:id}):undefined}/>}
    {calendarDraft?.data.status==="draft"&&<button className="secondary" onClick={()=>actions.open(calendarDraft)}>{t("agentReviewCalendarDraft")}<ChevronRight size={15}/></button>}
    {result?.scenario&&<Scenario result={result.scenario} actions={actions} saveDraft={canAct&&!run.state.stale&&!busy&&target&&canSimulateHandover(actions,target)?
      end=>void send("scenarioDraft",{end}):undefined}/>}
    {target&&canSimulateHandover(actions,target)&&result?.scenario&&<button className="secondary" type="button"
      onClick={()=>actions.simulate(target,{origin:"ai",draft:draft?.data.status==="draft"?draft:undefined})}><GitCompareArrows size={16}/>{t("agentOpenSandbox")}</button>}
    {taskCount>0&&<section className="agent-progress">
      <div><strong>{t("agentTaskProgress")}</strong><span>{completed} / {taskCount}</span></div>
      <progress aria-label={t("agentTaskProgress")} value={completed} max={taskCount}/>
      {result?.risks?.length?<small>{t("agentRisks").replace("{count}",num.format(result.risks.length))}</small>:null}
    </section>}
    {run.state.draft&&!activeProposal&&<p className="agent-next">{t("agentDraftSaved")}</p>}
    {proposal&&<div className="agent-next">
      <strong>{t(String(proposal.data.status))}</strong><button type="button" className="secondary" onClick={()=>actions.open(proposal)}>{t("agentOpenApproval")}<ChevronRight size={15}/></button>
    </div>}
    {negotiation&&<div className="agent-next">
      <strong>{t(pendingMembers?"agent_members":"agentNegotiationResolved")}</strong>
      {unresolved&&<Notice tone="warning">{t("agentNegotiationDisagreement")}</Notice>}
      <small>{t("agentReplyCount").replace("{count}",String(Math.max(0,(Array.isArray(negotiation.data.messages)?negotiation.data.messages.length:1)-1)))}</small>
      <button type="button" className="secondary" onClick={()=>actions.open(negotiation)}>{t("agentOpenNegotiation")}<ChevronRight size={15}/></button>
    </div>}
    {target&&result&&!activeProposal&&(
      validPlans.length>0?<section className="agent-plan-options stack">
        <h4>{t(result.scenario?"agentCurrentOptions":"agentOptions")}</h4>
        {validPlans.map(plan=><details className="agent-disclosure" key={plan.type}><summary>
          <span>{t(plan.type)}</span>{plan.available!==null&&<strong>{num.format(plan.available)} h</strong>}
        </summary><PlanDiff plan={plan} actions={actions}/>
          {plan.impact?.travel&&<small>{t("cityTripCompare")} {plan.impact.travel.before.trips} → {plan.impact.travel.after.trips}</small>}
          {canAct&&!run.state.stale&&<button className="secondary" type="button" onClick={()=>setOption(plan.type)} aria-pressed={choice?.type===plan.type}>{t("agentSelectOption")}</button>}
        </details>)}
        {canAct&&!run.state.stale&&!result.scenario&&choice&&<div className="button-group">
          <button className="secondary" type="button" disabled={busy} onClick={()=>void send("draft",{option:choice.type})}>{t("agentSaveDraft")}</button>
          {!pendingMembers&&!unresolved&&<button className="primary" type="button" disabled={busy}
            onClick={()=>void send("approve",{option:choice.type})}>{t("agentRequestApproval")}<ArrowRight size={15}/></button>}
        </div>}
      </section>:<p className="agent-next">{t("agentNoOptions")}</p>
    )}
    {target&&canSimulateHandover(actions,target)&&result&&!result.scenario&&<button className="secondary" type="button"
      onClick={()=>actions.simulate(target,{origin:"ai",draft:draft?.data.status==="draft"?draft:undefined,candidateType:choice?.type,candidatePreview:choice?.preview})}><GitCompareArrows size={16}/>{t("agentOpenSandbox")}</button>}
    {target&&canSimulateHandover(actions,target)&&canAct&&result&&!pendingMembers&&!activeProposal&&!run.state.stale&&<details className="agent-disclosure">
      <summary>{t("agentPrepareNegotiation")}</summary>
      <form className="stack" onSubmit={event=>{event.preventDefault();void send("negotiate",{message});}}>
        <label>{t("agentNegotiationMessage")}<textarea rows={3} required maxLength={500} value={message} onChange={event=>setMessage(event.target.value)}/></label>
        {!message&&<button type="button" className="secondary" onClick={()=>setMessage(t("agentNegotiationDraft").replace("{title}",target.data.title))}>{t("agentUseDraft")}</button>}
        <button className="primary" disabled={busy||!message.trim()}>{t("agentSendNegotiation")}</button>
      </form>
    </details>}
    {result?.window&&<section className="agent-windows">
      <strong><CalendarClock size={16}/>{t("cityCommonTime")}</strong>
      <small>{formatDate(result.window.day+"T12:00:00+08:00",actions.locale,{month:"long",day:"numeric",weekday:"short"})}</small>
      {result.window.joint.length>0?<div>{result.window.joint.slice(0,5).map(([start,end])=><span key={start}>
        {formatDate(start,actions.locale,{hour:"2-digit",minute:"2-digit",hourCycle:"h23"})}–{formatDate(end,actions.locale,{hour:"2-digit",minute:"2-digit",hourCycle:"h23"})}
      </span>)}</div>:<small>{t("cityNoWindowTitle")}</small>}
    </section>}
    {result?.knowledge?.sources.length? <section className="agent-knowledge">
      <h4>{t("agentKnowledge")}</h4>
      <ul>{(result.knowledge.topic==="meeting"?["CheckParticipants","CheckMaterials","CheckFallback"]:["CheckOwner","CheckDeadline","CheckFallback"]).map(item=><li key={item}><Check size={15}/>{t("agent"+item)}</li>)}</ul>
      <details className="agent-disclosure"><summary>{t("agentSources")} ({result.knowledge.sources.length})</summary>
        {result.knowledge.sources.map((source,index)=><p key={index}>{source.url?<a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>:source.title}</p>)}
      </details>
    </section>:null}
    {result&&<details className="agent-disclosure">
      <summary>{t("agentRelatedWork")}</summary>
      {result.projects?.map(project=><div key={project.id} className="agent-related-project"><strong>{title(project.id)}</strong>
        <small>{t("agentProjectCounts").replace("{active}",String(project.active)).replace("{risk}",String(project.atRisk))}</small></div>)}
      <ul className="agent-task-list">{result.tasks?.map(task=><li key={task.id}>
        <span>{task.done?<Check size={16}/>:<Clock3 size={16}/>}</span><div>{rowLink(task.id)}
        {task.due&&<small>{timestamp(task.due,actions)}</small>}
        {task.blocking.length>0&&<small>{t("sandboxNeedsFirst")} {task.blocking.map(title).join(" · ")}</small>}</div>
      </li>)}</ul>
      {result.risks?.slice(0,8).map(risk=><p key={risk.id+risk.code}>{rowLink(risk.id)}<small>{t(riskKey(risk.code))}</small></p>)}
      {result.memory?.length?<><strong>{t("agentUsedMemory")}</strong>{result.memory.map(id=><div key={id}>{rowLink(id)}</div>)}</>:null}
      {result.preferences&&<p className="muted">{t("agentOfficeBase")} {t(result.preferences.base)}</p>}
    </details>}
    {!!run.state.steps?.length&&<details className="agent-disclosure"><summary>{t("agentSteps")} ({run.state.steps.length})</summary>
      <ul className="agent-step-list">{run.state.steps.map((step,index)=><li key={index}>
        {step.issue?<CircleAlert size={15}/>:<Check size={15}/>}<span>{t(key(step.tool))}</span>{step.count!==undefined&&<strong>{step.count}</strong>}
      </li>)}</ul>
    </details>}
    {run.state.outcome&&<p className="agent-next">{run.state.outcome}</p>}
    {canAct&&["review","tracking","approval"].includes(actual)&&<details className="agent-disclosure">
      <summary>{t("agentRecordOutcome")}</summary>
      <form className="stack" onSubmit={async event=>{event.preventDefault();if(await send("feedback",{note,lesson})){setNote("");setLesson("");}}}>
        <label>{t("agentOutcome")}<textarea required maxLength={1800} value={note} onChange={event=>setNote(event.target.value)}/></label>
        {proposal?.data.status==="applied"&&<label>{t("agentLesson")}<input maxLength={500} value={lesson} onChange={event=>setLesson(event.target.value)}/></label>}
        <button className="primary" disabled={busy||!note.trim()}>{t("save")}</button>
      </form>
    </details>}
    {!ending.includes(run.status)&&<div className="agent-actions button-group">
      {run.status==="paused"?<button className="secondary" disabled={busy} onClick={()=>void send("resume")}><Play size={15}/>{t("agentResume")}</button>:
        <button className="secondary" disabled={busy} onClick={()=>void send("pause")}><Pause size={15}/>{t("agentPause")}</button>}
      {(run.state.stale||actual==="failed"||negotiation?.data.status==="resolved")&&<button className="secondary" disabled={busy} onClick={()=>void send("refresh")}>{t("agentRecalculate")}</button>}
      {!negotiation&&!proposal&&!advancing.includes(actual)&&<button className="plain" type="button" onClick={editGoal}>{t("agentEditGoal")}</button>}
      {["review","tracking"].includes(actual)&&<button className="plain" disabled={busy} onClick={()=>void send("complete")}>{t("agentFinish")}</button>}
      <details><summary>{t("agentMore")}</summary><button className="secondary" disabled={busy} onClick={()=>void send("cancel")}>{t("agentCancelGoal")}</button></details>
    </div>}
  </article>;
}

function Scenario({result,actions,saveDraft}:{result:NonNullable<AgentResult["scenario"]>;actions:Actions;saveDraft?:(end:string)=>void}) {
  const {t}=actions;
  const num=new Intl.NumberFormat(actions.locale,{maximumFractionDigits:2});
  const hours=(value:number|null)=>value===null?"—":num.format(value)+" h";
  const width=(value:number|null)=>Math.min(100,Math.max(0,(value??0)/Math.max(result.required??0,result.availableBefore??0,result.availableAfter??0,1)*100));
  return <section className="agent-scenario">
    <h4><GitCompareArrows size={16}/>{t("agentScenarioResult")}</h4>
    <p>{t(result.availableAfter===null||result.required===null?"agentScenarioUnknown":result.availableAfter<result.required?"agentScenarioShort":"agentScenarioEnough")}</p>
    {result.locked&&<small>{t("agentScenarioLocked")}</small>}
    <dl>
      {([[t("sandboxOriginalDelivery"),result.before,result.availableBefore],[t("agentScenarioDelivery"),result.expected,result.availableAfter]] as const).map(([label,date,value],index)=>
        <div key={label} data-hypothesis={index===1}><dt>{label}</dt><dd>{timestamp(date,actions)}</dd>
          <dd><div className="agent-hours-bar" aria-hidden="true"><span style={{width:width(value)+"%"}}/></div><strong>{hours(value)}</strong></dd></div>)}
    </dl>
    <small>{t("requiredHours")} {hours(result.required)}</small>
    {!!result.comparisons?.length&&<details className="agent-disclosure"><summary>{t("agentCompareDeadlines")}</summary>
      {result.comparisons.map(item=><div className="agent-related-project" key={item.end}>
        <strong>{timestamp(item.end,actions)} · {hours(item.hours)}</strong>
        <small>{t(item.valid?"validated":"sandboxValidationFailed")}</small>
        {item.valid&&saveDraft&&<button type="button" className="secondary" onClick={()=>saveDraft(item.end)}>{t("agentSaveDraft")}</button>}
      </div>)}
    </details>}
    <details className="agent-disclosure"><summary>{t("agentAffectedItems")} ({result.affected.length})</summary>
      {result.affected.map(id=>{const row=actions.snapshot.rows.find(row=>row.id===id);return row?<p key={id}><button className="plain agent-link" onClick={()=>actions.open(row)}>{titleOf(row,t)}<ChevronRight size={14}/></button></p>:null;})}
    </details>
  </section>;
}

export function AgentPreferences({actions}:{actions:Actions}) {
  const {t,snapshot,user}=actions;
  const {home,error,refresh}=useAgentHome(actions);
  const [draft,setDraft]=useState<AgentPolicy>();
  const [issue,setIssue]=useState("");
  const [busy,setBusy]=useState(false);
  const policy=draft??home?.policy??defaultPolicy;
  const endpoint="workspace/"+snapshot.space.id+"/";
  const personal=ofKind(snapshot.rows,"memory").filter(row=>row.owner===user.id&&row.data.scope==="personal");
  async function save() {
    setBusy(true);setIssue("");
    try{await api(endpoint+"agentPreference",{version:home?.policyVersion??0,policy});await refresh();setDraft(undefined);}
    catch(error){setIssue(errorCode(error));}
    finally{setBusy(false);}
  }
  return <section className="surface form-panel stack agent-settings">
    <h2>{t("agentAutonomy")}</h2>
    <Status t={t} error={issue||error} status={!home?"loading":""}/>
    {home&&<form className="stack" onSubmit={event=>{event.preventDefault();void save();}}>
      <div className="agent-levels">{([1,2,3] as const).map(level=><label className="agent-level" key={level} data-selected={policy.level===level}>
        <input name="agentLevel" type="radio" checked={policy.level===level} onChange={()=>setDraft({...policy,level})}/>
        <span><strong>{t("agentLevel"+level)}</strong><small>{t("agentLevelHelp"+level)}</small></span>
      </label>)}</div>
      <label>{t("agentTimeZone")}<select value={policy.timeZone} onChange={event=>setDraft({...policy,timeZone:event.target.value})}>
        {[...new Set(["Asia/Hong_Kong","Asia/Shanghai","Asia/Singapore","Europe/London","America/New_York","UTC",policy.timeZone])].map(zone=><option key={zone}>{zone}</option>)}
      </select></label>
      {policy.level>=2&&<label className="checkbox"><input type="checkbox" checked={policy.backgroundResearch??false}
        onChange={event=>setDraft({...policy,backgroundResearch:event.target.checked})}/>{t("agentBackgroundResearch")}</label>}
      <label className="checkbox"><input type="checkbox" checked={policy.learn} onChange={event=>setDraft({...policy,learn:event.target.checked})}/>{t("agentLearn")}</label>
      <button className="primary" disabled={busy||!draft}>{t("save")}</button>
    </form>}
    <div className="agent-settings-memory stack">
      <h3>{t("agentMemory")}</h3>
      <button className="secondary" onClick={()=>actions.edit({kind:"memory",data:{scope:"personal",enabled:true}})}>{t("agentAddMemory")}</button>
      {personal.map(item=><button type="button" className="plain agent-link" key={item.id} onClick={()=>actions.open(item)}>
        {item.data.title}<span className="pill">{t(item.data.enabled?"agentMemoryOn":"agentMemoryOff")}</span>
      </button>)}
      {home&&<AgentLearning actions={actions} home={home} refresh={refresh}/>}
    </div>
  </section>;
}

function AgentLearning({actions,home,refresh}:{actions:Actions;home:AgentHome;refresh:()=>Promise<void>}) {
  const {t,snapshot,user}=actions;
  const [error,setError]=useState("");
  const [pending,setPending]=useState("");
  const confirmed=ofKind(snapshot.rows,"memory").filter(row=>row.owner===user.id&&row.data.scope==="personal"&&row.data.enabled);
  const samples=home.learning.filter(item=>!home.rejected.includes(item.option)&&!confirmed.some(row=>row.data.title===t(item.option)));
  return samples.length?<div className="stack agent-learn">
    <h4>{t("agentSuggestedMemory")}</h4><Status t={t} error={error}/>
    {samples.map(item=><div className="agent-next" key={item.option}>
      <strong>{t(item.option)}</strong>
      <small>{t("agentLearningEvidence").replace("{count}",String(item.count))}</small>
      <div className="button-group">
        <button className="secondary" type="button" onClick={()=>actions.edit({kind:"memory",data:{scope:"personal",title:t(item.option),options:item.option,enabled:true,rule:t("agentLearningRule").replace("{option}",t(item.option))}})}>{t("agentReviewMemory")}</button>
        <button className="plain" type="button" disabled={Boolean(pending)} onClick={async()=>{
          setPending(item.option);setError("");
          try{await api("workspace/"+snapshot.space.id+"/agentDismiss",item.option);await refresh();}
          catch(error){setError(errorCode(error));}finally{setPending("");}
        }}>{t("agentDismissMemory")}</button>
      </div>
    </div>)}
  </div>:null;
}
export function AgentSuggestion({actions}:{actions:Actions}) {
  const {home,refresh}=useAgentHome(actions);
  return home?<AgentLearning actions={actions} home={home} refresh={refresh}/>:null;
}
export function AgentProjectGoals({actions,project}:{actions:Actions;project:string}) {
  const {home}=useAgentHome(actions);
  const {t}=actions;
  const tracked=home?.runs.filter(run=>(run.state.project??run.config.project)===project&&!ending.includes(run.status))??[];
  return <div className="agent-project-goals">
    {tracked.length?tracked.slice(0,3).map(run=><button className="plain agent-link" key={run.id} type="button"
      onClick={()=>actions.startAgent?.({id:run.id,goal:run.goal,project})}>{run.goal}<small>{t(key(run.status))}</small><ChevronRight size={15}/></button>):
      <button className="secondary" type="button" onClick={()=>actions.startAgent?.({project,goal:t("agentProjectGoal")})}>
        <ClipboardList size={15}/>{t("agentPlanProject")}
      </button>}
  </div>;
}

function LocationComparison({result,actions,busy,select}:{result:LocationResult;actions:Actions;busy:boolean;select?:(id:string)=>void}) {
  const {t,snapshot,locale}=actions;
  const [index,setIndex]=useState(0);
  const option=result.options[Math.min(index,result.options.length-1)];
  const label=(id:string)=>snapshot.rows.find(row=>row.id===id);
  const date=(value:string)=>formatDate(value+"T12:00:00+08:00",locale,{weekday:"short",month:"short",day:"numeric"});
  const num=new Intl.NumberFormat(locale,{maximumFractionDigits:2});
  const hours=(value:number|null)=>value===null?"—":num.format(value)+" h";
  return <section className="agent-scenario agent-location">
    <h4><GitCompareArrows size={17}/>{t("agentOutcome_"+result.input.kind)}</h4>
    <p>{result.affected.length?t("agentLocationAffected").replace("{count}",num.format(result.affected.length)):t("agentLocationClear")}</p>
    {option&&<>
      <div className="segmented agent-scenario-tabs" aria-label={t("agentCandidateDays")}>
        {result.options.map((item,i)=><button type="button" key={item.id} aria-pressed={i===index} onClick={()=>setIndex(i)}>{date(item.day)}</button>)}
      </div>
      <dl className="agent-move-metrics">
        <div><dt>{t("agentCandidateMoves")}</dt><dd>{num.format(option.moves.length)}</dd></div>
        <div><dt>{t("cityTripCompare")}</dt><dd>{option.beforeTrips??"—"} <ArrowRight size={16}/> {option.afterTrips??"—"}</dd></div>
      </dl>
      {option.moves.length>0&&<ol className="agent-moves">
        {option.moves.map(move=><li key={move.id}>
          <strong>{label(move.id)?titleOf(label(move.id)!,t):t("unknown")}</strong>
          <span><time dateTime={move.before}>{timestamp(move.before,actions)}</time><ArrowRight size={14}/><time dateTime={move.start}>{timestamp(move.start,actions)}</time></span>
        </li>)}
      </ol>}
      {option.blocked.length>0&&<details className="agent-disclosure">
        <summary>{t("agentUnplaced").replace("{count}",String(option.blocked.length))}</summary>
        <ul className="agent-stage-list">{option.blocked.map(id=>{const row=label(id);return row?<li key={id}><button className="plain agent-link" type="button" onClick={()=>actions.open(row)}>{titleOf(row,t)}<ChevronRight size={14}/></button></li>:null;})}</ul>
      </details>}
      {option.moves.length>0&&select&&<button className="primary" type="button" disabled={busy} onClick={()=>select(option.id)}>{t("agentSaveCalendarDraft")}</button>}
    </>}
    {result.impacts.length>0&&<details open className="agent-disclosure"><summary>{t("agentReviewImpact")}</summary>
      <ul className="agent-moves">{result.impacts.map(item=><li key={item.id}><strong>{label(item.id)?titleOf(label(item.id)!,t):t("unknown")}</strong>
        <span>{hours(item.before)} <ArrowRight size={14}/> {hours(item.after)}</span><small>{t("requiredHours")} {hours(item.required)}</small>
      </li>)}</ul>
    </details>}
    {!!result.affected.length&&<details className="agent-disclosure"><summary>{t("agentAffectedItems")}</summary>
      {result.affected.map(id=>{const row=label(id);return row?<div key={id}><button className="plain agent-link" type="button" onClick={()=>actions.open(row)}>{titleOf(row,t)}<ChevronRight size={14}/></button></div>:null;})}
    </details>}
  </section>;
}

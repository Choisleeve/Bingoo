"use client";
import {HandoverProtocol,LanguageCues} from "./city-record-fields";
import {HandoffTimeline,HandoffTranslation} from "./handoff-timeline";
import { useEffect, useId, useState, type CSSProperties } from "react";
import { ArrowLeftRight, CalendarDays, Check, ChevronDown, Clock3, History, Link2, LockKeyhole, MapPin, Pencil, TriangleAlert, UserRound, WandSparkles } from "lucide-react";
import { formatDate } from "@/lib/i18n";
import { assignedUser, ofKind, type Entry,type Data } from "@/lib/model";
import { canSimulateHandover,errorCode,fromInput,localInput,scheduleItemMatchesHandover,titleOf,type Actions, type Simulation } from "./client";
import { ProgressForm,handoverActions } from "./editor";
import { Dialog,Notice,Status } from "./ui";
import { useToast } from "./toast";
import { SandboxPreview, type SandboxPlan as Plan } from "./sandbox-preview";
import { riskKey } from "./risk-groups";
import type { InsightResult } from "@/lib/insight";
import { InsightPanel,InsightHistory } from "./insight-panel";
import { ScheduleChanges } from "./schedule-changes";
import { OverlapRisk } from "./overlap-risk";

type Preview=Plan&{required:number|null;preview:string};
export type ProposalData={target:string;insightId?:string;expectedVersion?:number;origin?:"manual"|"ai";edit?:{expected?:string;windowEnd?:string};status:string;requiredUser:string|null;requiredUsers?:string[];approvals?:{user:string;at:string}[];outcome?:string;candidate:Plan;revises?:{id:string;version:number};histories:{id:string;title:string;rule:string;outcome:string;needsReview?:boolean}[];
  negotiationId?:string;knowledgeSources?:{title:string;url:string|null}[];
  execution?:{plannedDelivery:string|null;actualDelivery:string|null;deliveryDelta:number|null;confirmedAt:string|null;state:string;confirmedAcceptance:boolean}};
type LogData={target:string;action:string;recordKind:string;reverted?:boolean;previous?:unknown;after?:unknown};
export function TimelineList({rows,actions,colorByCity=false}:{rows:Entry[];actions:Actions;colorByCity?:boolean}) {
  const {t,locale,open,snapshot}=actions;
  return <ul className={colorByCity?"timeline-list project-timeline":"timeline-list"}>{rows.map(row=>{
    const data=row.data as Record<string,unknown>;
    const date=data.start??data.due??data.expected;
    const risky=snapshot.risks.some(risk=>risk.id===row.id);
    const city=data.city==="SZ"||data.city==="HK"||data.city==="both"?data.city:undefined;
    const status=data.status??data.state;
    const tone=risky||["blocked","delayed","returned"].includes(String(status))?"risk":["done","accepted","connected","completed"].includes(String(status))?"done":"pending";
    const dateLabel=typeof date==="string"?formatDate(date,locale,{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}):null;
    return <li key={row.id} data-city={colorByCity?city:undefined} data-risk={colorByCity&&risky||undefined}><button onClick={()=>open(row)}>
      <span className={`timeline-dot tone-${data.city??"unknown"}`} aria-hidden="true"/>
      <span className="timeline-name"><strong>{titleOf(row,t)}</strong>{!colorByCity&&<small>{t(row.kind)}{dateLabel?" · "+dateLabel:""}</small>}</span>
      {colorByCity&&<small className="timeline-meta">{t(row.kind)}{city?" · "+t(city):""}</small>}
      {colorByCity&&<span className="timeline-time">{dateLabel&&<time dateTime={String(date)}>{dateLabel}{typeof data.end==="string"&&" – "+formatDate(data.end,locale,{hour:"2-digit",minute:"2-digit",hourCycle:"h23"})}</time>}</span>}
      <span className="timeline-state">
        {data.locked===true&&<LockKeyhole size={15} aria-label={t("locked")}/>}
        {risky&&<TriangleAlert size={16} aria-label={t("risk")}/>}
        {typeof status==="string"&&<span data-tone={tone} className="pill">{t(status)}</span>}
      </span>
    </button></li>;
  })}</ul>;
}
const dateText=(value:string|null|undefined,actions:Actions)=>value?formatDate(value,actions.locale,{year:"numeric",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}):actions.t("unknown");
export function PlanDiff({plan,actions}:{plan:Plan;actions:Actions}) {
  const {t,locale}=actions;
  const versions=[[t("original"),plan.before,plan.linked?.before],[t("proposed"),plan.change,plan.linked?.after]] as const;
  const dates=versions.flatMap(([,values,linked])=>[...Object.values(values),...Object.values(linked??{})]).flatMap(value=>value?[Date.parse(value)]:[]).filter(Number.isFinite);
  const from=Math.min(...dates),to=Math.max(...dates);
  const percent=(value:string)=>Math.min(99,Math.max(1,(Date.parse(value)-from)/Math.max(to-from,1)*100));
  const dateLabel=(stamp:number)=>formatDate(stamp,locale,{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  const linkedRow=actions.snapshot.rows.find(row=>row.id===plan.linked?.id);
  return <section className="plan-comparison">
    <h4>{t("scheduledTimeline")}</h4>
    {dates.length>0&&<><div className="plan-scale">{(from===to?[from]:[from,from+(to-from)/2,to]).map(stamp=><span key={stamp}>{dateLabel(stamp)}</span>)}</div>
      {versions.map(([label,values,linked],i)=><div className="plan-track-row" key={label}>
        <strong>{label}</strong><div className={"plan-track "+(i?"plan-track-next":"")} role="img" aria-label={[label,...Object.values(values).filter(Boolean).map(value=>dateText(value,actions))].join(" · ")}>
          {values.expected&&values.windowEnd&&<span className="plan-window" style={{left:percent(values.expected)+"%",width:Math.abs(percent(values.windowEnd)-percent(values.expected))+"%"}}/>}
          {Object.values(values).filter((value):value is string=>Boolean(value)).map((value,index)=><i className="plan-point" key={index} style={{"--point":percent(value)+"%"} as CSSProperties}/>)}
          {Object.values(linked??{}).filter((value):value is string=>Boolean(value)).map((value,index)=><i className="plan-point linked-point" key={index} style={{"--point":percent(value)+"%"} as CSSProperties}/>)}
        </div>
      </div>)}</>}
    <ScheduleChanges actions={actions} rows={[
      {label:t("expected"),before:plan.before.expected,after:plan.change.expected},
      {label:t("windowEnd"),before:plan.before.windowEnd,after:plan.change.windowEnd},
      ...Object.keys(plan.linked?.after??{}).map(key=>({label:(linkedRow?titleOf(linkedRow,t):t(plan.linked!.kind))+" · "+t(key),
        before:plan.linked?.before[key],after:plan.linked?.after[key]})),
    ]}/>
  </section>;
}
function PlanHours({plan,actions}:{plan:Plan;actions:Actions}) {
  const {t,locale}=actions;
  const room=typeof plan.required==="number"&&typeof plan.available==="number"?plan.available-plan.required:null;
  const value=(amount:number|null|undefined)=>typeof amount==="number"?new Intl.NumberFormat(locale,{maximumFractionDigits:2}).format(amount)+" h":t("unknown");
  return <>
    <dl className="plan-hours">{([["requiredHours",plan.required],["availableHours",plan.available],["remaining",room]] as const).map(([label,amount])=><div key={label}><dt>{t(label)}</dt><dd data-room={label==="remaining"&&typeof amount==="number"?(amount< -1e-6?"negative":Math.abs(amount)<1e-6?"zero":"positive"):undefined}>{value(amount)}</dd></div>)}</dl>
    {room!==null&&Math.abs(room)<1e-6&&<Notice tone="warning">{t("noBuffer")}</Notice>}
  </>;
}
export function RecordDetail({row,actions,close,simulation,aiAvailable}:{row:Entry;actions:Actions;close:()=>void;simulation?:Simulation;aiAvailable:boolean}) {
  const {snapshot,t,edit,act,user}=actions;
  const data=row.data as Record<string,unknown>;
  const [savedDraft,setSavedDraft]=useState(simulation?.draft);
  const [candidateType,setCandidateType]=useState("");
  const [insightAttachment,setInsightAttachment]=useState<{id:string;preview:string}|null>(null);
  const draftFormId=useId();
  const [plans,setPlans]=useState<Preview[]|null>(simulation?[]:null),[error,setError]=useState(""),[busy,setBusy]=useState(Boolean(simulation));
  const toast=useToast();
  const [progress,setProgress]=useState(false),[history,setHistory]=useState(false),[transition,setTransition]=useState(""),[note,setNote]=useState("");
  const [sandbox,setSandbox]=useState<{base?:Preview;edit:Record<string,string>;result?:Preview}|null>(null);
  const [stance,setStance]=useState("");
  const [message,setMessage]=useState(""),[negotiating,setNegotiating]=useState(false),[outcome,setOutcome]=useState("");
  const storedMemory=ofKind(snapshot.rows,"memory").find(item=>item.id===data.memoryId);
  const [rule,setRule]=useState(storedMemory?.data.rule??"");
  const [activateRule,setActivateRule]=useState(false);
  const [riskDetails,setRiskDetails]=useState("");
  const [guest,setGuest]=useState(""),[days,setDays]=useState(7);
  const project=ofKind(snapshot.rows,"project").find(item=>item.id===row.project_id);
  const manager=snapshot.space.role==="admin"||project?.data.lead===user.id||snapshot.space.role==="lead";
  const people=ofKind(snapshot.rows,"person");
  const assigned=(value:unknown)=>assignedUser(typeof value==="string"?value:null,people);
  const labelPerson=(value:unknown)=>typeof value==="string"?people.find(item=>item.id===value)?.data.title??snapshot.members.find(item=>item.id===value)?.name??t("unknown"):t("unknown");
  const locks=data.locked===true||data.hard===true;
  const canEdit=!["busy","statusOnly","collaborationOnly"].includes(row.source)&&(manager||row.owner===user.id&&["event","rule","memory"].includes(row.kind));
  const logs=ofKind(snapshot.rows,"audit").filter(item=>item.data.target===row.id);
  const risks=snapshot.risks.filter(risk=>risk.id===row.id&&(risk.code!=="overlap"||row.kind!=="event"));
  const proposal=row.kind==="proposal"&&data.status!=="draft"?data as ProposalData:null;
  const previousProposal=proposal?.revises?snapshot.rows.find(item=>item.kind==="proposal"&&item.id===proposal.revises?.id):undefined;
  const reviewers=proposal?.requiredUsers??(proposal?.requiredUser?[proposal.requiredUser]:[]);
  const canApprove=reviewers.includes(user.id)&&!proposal?.approvals?.some(item=>item.user===user.id);
  const collaboration=["negotiation","followup"].includes(row.kind);
  const showComparison=Boolean(plans||sandbox);
  const showSandbox=showComparison||Boolean(proposal);
  const visiblePlans=plans?.length?[plans.find(plan=>plan.type===candidateType)??plans[0]]:[];
  const detailVariant=showSandbox?"sandbox":row.kind==="handover"?"handover":row.kind==="event"?"event-detail":collaboration?"followup":undefined;
  const entries=(data.messages??data.responses??[]) as {user:string;message:string;at:string;stance?:string}[];
  const related=snapshot.rows.find(item=>item.id===data.target);
  const linkedPlan=proposal?.candidate?.linked;
  const proposalStale=Boolean(proposal&&["awaiting","ready"].includes(proposal.status)&&
    (!related||related.version!==proposal.expectedVersion||linkedPlan?.version!==undefined&&snapshot.rows.find(item=>item.id===linkedPlan.id)?.version!==linkedPlan.version));
  const labelRecord=(id:unknown)=>{const target=snapshot.rows.find(item=>item.id===id);return target?titleOf(target,t):t("unknown");};
  function editing(base?:Preview) {
    const dates=base?.linked?.after;
    setSandbox({base,edit:Object.fromEntries(Object.entries({expected:base?.change.expected??data.expected,windowEnd:base?.change.windowEnd??data.windowEnd,
      linkedStart:dates?.start??dates?.expected,linkedEnd:dates?.end??dates?.windowEnd,linkedDue:dates?.due})
      .filter((entry):entry is [string,string]=>typeof entry[1]==="string").map(([key,value])=>[key,localInput(value)]))});
  }
  useEffect(()=>{
    if(!simulation)return;
    let live=true;
    void act("candidates",{target:row.id}).then(value=>{
      if(!live)return;
      const candidates=value as Preview[];
      if(simulation.candidatePreview&&!candidates.some(candidate=>candidate.preview===simulation.candidatePreview)){
        setPlans([]);setError("planStale");return;
      }
      setPlans(candidates);
      if(simulation.candidateType) {
        const selected=candidates.find(candidate=>candidate.type===simulation.candidateType);
        if(selected)setCandidateType(selected.type);
        else setError("planStale");
      } else if(simulation.focusItem)setCandidateType(candidates.find(candidate=>candidate.linked?.id===simulation.focusItem)?.type??"");
      const stored=simulation.draft?.data as {edit?:Record<string,string>;basePreview?:string}|undefined;
      const previous=simulation.revises?.data as {candidate?:Preview;basePreview?:string}|undefined;
      if(stored||previous) {
        const basePreview=stored?.basePreview??previous?.basePreview??previous?.candidate?.preview;
        const base=candidates.find(candidate=>candidate.preview===basePreview);
        const original=previous?.candidate??base;
        const linked=original?.linked?.after;
        const dates={
          ...original?.change,
          linkedDue:linked?.due,
          linkedStart:linked?.start??linked?.expected,
          linkedEnd:linked?.end??linked?.windowEnd,
          ...stored?.edit,
        };
        if(basePreview&&!base&&(linked||dates.linkedDue||dates.linkedStart||dates.linkedEnd)) {
          setError("stale");
        } else {
          setSandbox({base,edit:Object.fromEntries(Object.entries(dates).flatMap(([key,value])=>value?[[key,localInput(value)]]:[]))});
        }
      }
    }).catch(error=>{if(live){setError(errorCode(error));setPlans([]);}}).finally(()=>{if(live)setBusy(false);});
    return ()=>{live=false;};
    // A new simulation remounts this detail. Snapshot polling must not overwrite a local edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[row.id,simulation]);
  const relatedHandovers=["event","task"].includes(row.kind)?ofKind(snapshot.rows,"handover").filter(item=>
    canSimulateHandover(actions,item)&&scheduleItemMatchesHandover(actions,row,item)):[];
  const origin=simulation?.origin??"manual";
  const reference=(entry?:Entry)=>entry?{id:entry.id,version:entry.version}:undefined;
  const draftPayload=(plan?:Preview)=>({
    target:row.id,version:row.version,origin,draft:reference(savedDraft),revises:reference(simulation?.revises),
    edit:Object.fromEntries(Object.entries(sandbox?.edit??{}).filter(([,value])=>value).map(([key,value])=>[key,fromInput(value)])),
    basePreview:sandbox?.base?.preview,
    insightId:insightAttachment?.preview===plan?.preview?insightAttachment?.id:simulation?.insightId,
  });
  const displayDate=(key:string)=>typeof data[key]==="string"?dateText(String(data[key]),actions):t("unknown");
  async function run(action:string,payload:unknown,done?:(value:unknown)=>void) {
    setBusy(true);setError("");
    try {
      const result=await act(action,payload);
      done?.(result);
      if(["handover","respondNegotiation","respondFollowup","recordOutcome","undo"].includes(action))toast(t("saved"));
    }
    catch(error){setError(errorCode(error));}
    finally{setBusy(false);}
  }
  const backToHandover=()=>{setPlans(null);setSandbox(null);setNegotiating(false);setError("");};
  const presentCandidate=(plan:Preview)=>void run("propose",{...draftPayload(plan),option:plan.type,preview:plan.preview},value=>actions.open(value as Entry));
  const emptyAction=plans?.length===0&&(
    negotiating?<form className="stack" onSubmit={event=>{event.preventDefault();void run("negotiate",{target:row.id,message},value=>actions.open(value as Entry));}}>
      <label>{t("negotiationMessage")}<textarea value={message} onChange={event=>setMessage(event.target.value)} required maxLength={500}/></label>
      <button className="primary" disabled={busy}>{t("startNegotiation")}</button>
    </form>:<div className="button-group"><button className="secondary" onClick={()=>editing()}>{t("customPlan")}</button><button className="secondary" onClick={()=>setNegotiating(true)}>{t("startNegotiation")}</button></div>
  );
  function draftForm() {
    if(!sandbox)return null;
    return <form id={draftFormId} className="stack surface compact-block sandbox-preview-editor" onSubmit={event=>{
      event.preventDefault();
      const payload=draftPayload(sandbox.result);
      if(sandbox.result)void run("propose",{...payload,option:"customPlan",preview:sandbox.result.preview},value=>actions.open(value as Entry));
      else void run("editCandidate",payload,value=>setSandbox({...sandbox,result:value as Preview}));
    }}>
      <h3>{t("customPlan")}</h3><div className="formgrid">
        {(["expected","windowEnd",...(sandbox.base?.linked?.kind==="task"?["linkedDue"]:sandbox.base?.linked?["linkedStart","linkedEnd"]:[])]).map(key=><label key={key}>
          {t(key)}<input type="datetime-local" value={sandbox.edit[key]??""} disabled={key==="expected"&&Boolean(data.actual)} onChange={event=>{
            setSandbox({...sandbox,edit:{...sandbox.edit,[key]:event.target.value},result:undefined});
            setError("");
          }}/>
        </label>)}
      </div>
    </form>;
  }
  const selectedCandidate=visiblePlans[0];
  function saveSelected(plan:Preview) {
    const linked=plan.linked?.after;
    const edit={...plan.change,linkedDue:linked?.due,linkedStart:linked?.start??linked?.expected,linkedEnd:linked?.end??linked?.windowEnd};
    void run("savePlanDraft",{...draftPayload(plan),edit,basePreview:plan.preview},value=>{
      setSavedDraft(value as Entry);
      toast(t("saved"));
    });
  }
  const draftDelivery=typeof data.actual==="string"?Date.parse(data.actual):Date.parse((sandbox?.edit.expected??"")+"+08:00");
  const draftDeadline=Date.parse((sandbox?.edit.windowEnd??"")+"+08:00");
  const requiredHours=(typeof data.hours==="number"?data.hours:sandbox?.base?.required)??0;
  const emptyReviewWindow=error==="noPlan"&&requiredHours>0&&draftDeadline<=draftDelivery;
  const sandboxFooter=sandbox?<><button type="button" className="secondary" disabled={busy} onClick={()=>void run("savePlanDraft",draftPayload(),value=>{setSavedDraft(value as Entry);toast(t("saved"));})}>{t("savePlanDraft")}</button>
    <button className="primary" type="submit" form={draftFormId} disabled={busy||sandbox.result?.validated===false}>{t(sandbox.result?"presentPlan":"validatePlan")}</button></>:
    selectedCandidate?<><button type="button" className="secondary" disabled={busy} onClick={()=>editing(selectedCandidate)}>{t("customPlan")}</button>
      <button type="button" className="secondary" disabled={busy} onClick={()=>saveSelected(selectedCandidate)}>{t("savePlanDraft")}</button>
      <button type="button" className="primary" disabled={busy||!selectedCandidate.validated} onClick={()=>presentCandidate(selectedCandidate)}>{t("presentPlan")}</button></>:null;
  const executed=related?.kind==="handover"?(related as Entry<"handover">).data:undefined;
  const experienceDraft=proposal&&executed?.actual?[
    t("actual")+" "+dateText(executed.actual,actions),
    executed.acknowledged&&t("handoffReceived")+" "+dateText(executed.acknowledged,actions),
    t(executed.state),
  ].filter(Boolean).join(" · "):"";
  const reviewedPlan=sandbox?sandbox.result:visiblePlans[0];
  const savedInsight=proposal?.insightId?snapshot.rows.find(item=>item.id===proposal.insightId&&item.kind==="insight"):undefined;
  return <Dialog wide={showSandbox||row.kind==="handover"} variant={detailVariant} className={showComparison?"sandbox-preview-dialog":undefined}
    title={showSandbox?t("sandbox"):titleOf(row,t)}
    heading={row.kind==="event"&&row.source!=="busy"?t("detailHeading"):!showSandbox&&row.kind==="handover"?t("handover"):undefined}
    icon={showSandbox?<WandSparkles size={20}/>:row.kind==="handover"?<ArrowLeftRight size={20}/>:collaboration?<UserRound size={20}/>:undefined}
    t={t} close={close}><div className={showComparison?"stack sandbox-record-body":"stack"}>
    {row.source==="statusOnly"?<div className="stack"><p>{t("cityStatusOnly")}</p>{typeof data.status==="string"&&<strong>{t(data.status)}</strong>}{typeof data.state==="string"&&<strong>{t(data.state)}</strong>}</div>:
    row.source==="busy"?<dl className="definition"><dt>{t("start")}</dt><dd>{displayDate("start")}</dd><dt>{t("end")}</dt><dd>{displayDate("end")}</dd></dl>:<>
    {row.kind!=="event"&&(!showSandbox||proposal)&&<div className="button-group">
      {typeof data.city==="string"&&data.city!=="unknown"&&<span className={`pill tone-${data.city}`}>{t(data.city)}</span>}
      {typeof (data.state??data.status)==="string"&&<span className="pill">{t(collaboration&&data.status==="acknowledged"?"followupAcknowledged":String(data.state??data.status))}</span>}
      {data.locked===true&&<span className="pill"><LockKeyhole size={14}/>{t("locked")}</span>}
      {(row.source==="zhihu"||data.origin==="ai")&&<span className="pill ai-label">AI</span>}
    </div>}
    {row.kind!=="event"&&row.kind!=="handover"&&typeof data.notes==="string"&&data.notes&&<p>{data.notes}</p>}
    {row.kind==="event"&&<>
      <div className="event-detail-summary">
        <div className="event-detail-intro">
          <div className="event-detail-meta">
            <span className={`pill tone-${String(data.city??"unknown")}`}>{t(String(data.city??"unknown"))}</span>
            {typeof (data.state??data.status)==="string"&&<span className="pill">{t(String(data.state??data.status))}</span>}
            {row.source==="zhihu"&&<span className="pill ai-label">AI</span>}
          </div>
          <div className="event-detail-hero"><span className="dialog-title-icon"><CalendarDays size={23}/></span><div>
            <h3>{titleOf(row,t)}</h3>{project&&<small>{titleOf(project,t)}</small>}
          </div></div>
        </div>
        <div className="event-detail-controls">
          {canEdit?<>
            <label><span>{t("visibility")}</span><select aria-label={t("visibility")} value={row.visibility} disabled={busy||data.locked===true} title={data.locked===true?t("unlockToChangeVisibility"):undefined}
              onChange={event=>void run("save",{kind:"event",id:row.id,version:row.version,project:row.project_id,visibility:event.target.value,data:row.data},value=>actions.open(value as Entry))}>
              {["shared","busy","private"].map(value=><option key={value} value={value} disabled={value!=="shared"&&(row.owner!==user.id||Boolean(data.assignee&&data.assignee!==user.id)||Array.isArray(data.participants)&&data.participants.some(id=>id!==user.id))}>{t(value)}</option>)}
            </select></label>
            <label><span>{t("lockStatus")}</span><select aria-label={t("lockStatus")} value={data.locked?"locked":"unlocked"} disabled={busy}
              onChange={event=>void run("save",{kind:"event",id:row.id,version:row.version,project:row.project_id,visibility:row.visibility,data:{...row.data,locked:event.target.value==="locked"}},value=>actions.open(value as Entry))}>
              <option value="unlocked">{t("unlocked")}</option><option value="locked">{t("locked")}</option>
            </select></label>
          </>:<><span className="pill">{t(row.visibility)}</span><span className="pill">{t(data.locked?"locked":"unlocked")}</span></>}

        </div>
      </div>
      <dl className="event-detail-fields"><div><dt><Clock3 size={16}/>{t("time")}</dt><dd>{displayDate("start")} – {displayDate("end")}</dd></div>
        <div><dt><MapPin size={16}/>{t("place")}</dt><dd>{t(String(data.place))} · {t(String(data.mode))}</dd></div>
        <div><dt><UserRound size={16}/>{t("assignee")}</dt><dd>{labelPerson(data.assignee)}</dd></div>
        {typeof data.notes==="string"&&data.notes&&<div><dt>{t("notes")}</dt><dd>{data.notes}</dd></div>}
      </dl>
    </>}
    {row.kind==="task"&&<dl className="definition"><dt>{t("due")}</dt><dd>{displayDate("due")}</dd><dt>{t("eta")}</dt><dd>{displayDate("eta")}</dd><dt>{t("assignee")}</dt><dd>{labelPerson(data.assignee)}</dd>
      <dt>{t("hours")}</dt><dd>{String(data.hours??t("unknown"))}</dd><dt>{t("percent")}</dt><dd>{typeof data.percent==="number"?data.percent+"%":t("unknown")}</dd>
      {typeof data.blocker==="string"&&data.blocker&&<><dt>{t("blocker")}</dt><dd>{data.blocker}</dd></>}
      {Array.isArray(data.dependencies)&&data.dependencies.length>0&&<><dt>{t("dependencies")}</dt><dd>{data.dependencies.map(id=>snapshot.rows.find(item=>item.id===id)).filter(Boolean).map(item=>titleOf(item!,t)).join(", ")}</dd></>}</dl>}
    {row.kind==="handover"&&!showSandbox&&<>
      <div className="handover-parties" aria-label={t("affectedParties")}>
        <div><UserRound size={18}/><span><small>{t("provider")}</small><strong>{labelPerson(data.provider)}</strong></span></div>
        <ArrowLeftRight size={17}/><div><UserRound size={18}/><span><small>{t("receiver")}</small><strong>{labelPerson(data.receiver)}</strong></span></div>
      </div>
      <h3>{titleOf(row,t)}</h3>{typeof data.notes==="string"&&data.notes&&<p>{data.notes}</p>}
      <dl className="handover-metrics">
        <div><dd><strong>{typeof data.hours==="number"?new Intl.NumberFormat(actions.locale).format(data.hours)+" h":t("unknown")}</strong></dd><dt>{t("requiredHours")}</dt></div>
        {(["expected","windowEnd"] as const).map(key=>{
          const value=data[key];
          return <div key={key}><dd>{typeof value==="string"?<time dateTime={value} aria-label={displayDate(key)}>
            <small>{formatDate(value,actions.locale,{month:"numeric",day:"numeric"})}</small>
            <strong>{formatDate(value,actions.locale,{hour:"2-digit",minute:"2-digit",hourCycle:"h23"})}</strong>
          </time>:<strong>{t("unknown")}</strong>}</dd><dt>{t(key)}</dt></div>;
        })}
      </dl>
      <ol className="handover-steps">{["waiting","submitted","received","accepted","connected"].map((step,index,steps)=>{
        const current=steps.indexOf(String(data.state));
        return <li key={step} aria-current={step===data.state?"step":undefined} className={current>=index?"step-complete":undefined}>
          <i aria-hidden="true">{current>=index?<Check size={11}/>:null}</i><span>{t(step)}</span></li>;
      })}</ol>
      <details className="handover-secondary"><summary>{t("handoverDetails")}</summary>
        <dl className="definition detail-definition">
          <dt>{t("before")}</dt><dd>{labelRecord(data.before)}</dd><dt>{t("after")}</dt><dd>{labelRecord(data.after)}</dd>
          <dt>{t("criteria")}</dt><dd>{String(data.criteria||t("unknown"))}</dd>
          {Boolean(data.actual)&&<><dt>{t("actual")}</dt><dd>{displayDate("actual")}</dd></>}
          {Boolean(data.acknowledged)&&<><dt>{t("acknowledged")}</dt><dd>{displayDate("acknowledged")}</dd></>}
        </dl>
      </details>
    </>}
    {!showSandbox&&row.kind==="handover"&&<HandoffTimeline row={row as Entry<"handover">} actions={actions}/>}
    {!showSandbox&&row.kind==="handover"&&aiAvailable&&<HandoffTranslation key={row.version} row={row} actions={actions}/>}
    {!showSandbox&&row.kind==="task"&&aiAvailable&&ofKind(snapshot.rows,"feedback").filter(item=>item.source==="guest"&&item.data.target===row.id)
      .slice(0,3).map(item=><HandoffTranslation key={item.id} row={item} actions={actions}/>)}
    {!showSandbox&&row.kind==="handover"&&<HandoverProtocol row={row as Entry<"handover">} actions={actions}
      saveTemplate={snapshot.space.role==="admin"?team=>void run("handoverTemplate",{id:row.id,version:row.version,team,
        teamVersion:snapshot.rows.find(item=>item.id===team)?.version},()=>toast(t("saved"))):undefined}/>}
    {!showSandbox&&(row.kind==="event"||row.kind==="task")&&Array.isArray(data.prerequisites)&&data.prerequisites.length>0&&
      <section className="city-checklist stack"><h3>{t("cityPrerequisites")}</h3>{(data.prerequisites as NonNullable<Data<"event">["prerequisites"]>).map((item,index)=>
        <label className="checkbox" key={index}><input type="checkbox" checked={item.done} disabled={busy||!canEdit||locks} onChange={event=>
          void run("save",{kind:row.kind,id:row.id,version:row.version,project:row.project_id,visibility:row.visibility,
            data:{...data,prerequisites:(data.prerequisites as NonNullable<Data<"event">["prerequisites"]>).map((step,i)=>i===index?{...step,done:event.target.checked}:step)}},
            value=>actions.open(value as Entry))}/>{item.label}{item.required&&<small>{t("cityRequired")}</small>}</label>)}</section>}
    {!showSandbox&&(risks.length>0||row.kind==="event")&&<ul className="stack detail-risks">
      {row.kind==="event"&&<OverlapRisk row={row as Entry<"event">} actions={actions} available={aiAvailable}/>}
      {risks.map((risk,index)=><Notice as="li" tone="warning" key={risk.code+index}><button type="button" className="plain risk-solution-toggle" aria-expanded={riskDetails===risk.code} onClick={()=>setRiskDetails(value=>value===risk.code?"":risk.code)}>{t(riskKey(risk.code))}<ChevronDown size={16}/></button>
      {risk.available!==undefined&&risk.required!==undefined&&<small>{t("availableHours")} {Number(risk.available.toFixed(2))} h / {t("requiredHours")} {risk.required} h
        {risk.required>risk.available&&<> · {t("hoursShort")} {Number((risk.required-risk.available).toFixed(2))} h</>}</small>}
      {riskDetails===risk.code&&<div className="risk-solution stack">
        {risk.related&&snapshot.rows.some(item=>item.id===risk.related)&&<button type="button" className="secondary" onClick={()=>actions.open(snapshot.rows.find(item=>item.id===risk.related)!)}>{labelRecord(risk.related)}</button>}
        <div className="button-group">
          {canEdit&&!locks&&<button type="button" className="secondary" onClick={()=>actions.edit({kind:row.kind,row})}>{t(["capacity","hours","delay","commute","overlap"].includes(risk.code)?"editScheduleTime":"edit")}</button>}
          {row.kind==="handover"&&canSimulateHandover(actions,row as Entry<"handover">)&&<button type="button" className="secondary" onClick={()=>actions.simulate(row)}>{t("viewScheduleOptions")}</button>}
        </div>
        {(row.kind==="task"||row.kind==="event"||row.kind==="handover")&&<InsightPanel row={row} actions={actions} available={aiAvailable}/>}
      </div>}</Notice>)}</ul>}
    {proposal&&<>{proposalStale&&<Notice tone="warning">{t("planStale")}</Notice>}<PlanDiff plan={proposal.candidate} actions={actions}/><section className="plan-affected"><h3>{t("affected")}</h3><p>{reviewers.length?reviewers.map(labelPerson).join(", "):labelPerson(proposal.candidate.affected)}</p></section>
      {reviewers.length>0&&<ul className="reviewer-list" aria-label={t("pendingApprovals")}>{reviewers.map(reviewer=><li key={reviewer}><UserRound size={15}/>{labelPerson(reviewer)} <span className="pill">{t(proposal.approvals?.some(item=>item.user===reviewer)||proposal.status==="ready"||proposal.status==="applied"?"reviewed":"awaiting")}</span></li>)}</ul>}
      <PlanHours plan={proposal.candidate} actions={actions}/>
      {previousProposal&&<button className="secondary" onClick={()=>actions.open(previousProposal)}><History size={16}/>{t("planPreviousVersion")}</button>}
      {proposal.histories?.length>0&&<details className="agent-disclosure"><summary>{t("memories")}</summary>{proposal.histories.map(item=>
        <article key={item.id} className="surface compact-block"><strong>{item.title}</strong>{item.rule&&<p>{item.rule}</p>}
          {item.outcome&&<p>{item.outcome}</p>}{item.needsReview&&<small>{t("experienceContextChanged")}</small>}</article>)}</details>}
      <div className="button-group">
        {manager&&related?.kind==="handover"&&["awaiting","ready"].includes(proposal.status)&&<button className="secondary" onClick={()=>actions.simulate(related,{origin:proposal.origin??"manual",revises:row})}>{t("customPlan")}</button>}
        {proposal.status==="applied"&&manager&&typeof data.auditId==="string"&&<button className="secondary" disabled={busy} onClick={()=>void run("undo",{id:data.auditId})}>{t("undo")}</button>}
        {proposal.status==="awaiting"&&canApprove&&!proposalStale&&<button className="primary" disabled={busy} onClick={()=>void run("decision",{id:row.id,version:row.version,action:"approve"})}>{t("approve")}</button>}
        {proposal.status==="ready"&&manager&&!proposalStale&&<button className="primary" disabled={busy} onClick={()=>void run("decision",{id:row.id,version:row.version,action:"apply"})}>{t("apply")}</button>}
        {["ready","awaiting"].includes(proposal.status)&&(manager||reviewers.includes(user.id))&&<button className="secondary" disabled={busy} onClick={()=>void run("decision",{id:row.id,version:row.version,action:"reject"})}>{t("reject")}</button>}
      </div>
      {proposal.outcome&&<p>{t("executionOutcome")} · {proposal.outcome}</p>}
      {proposal.execution&&<dl className="handoff-marks">
        <div><dt>{t("expected")}</dt><dd>{dateText(proposal.execution.plannedDelivery,actions)}</dd></div>
        <div><dt>{t("actual")}</dt><dd>{dateText(proposal.execution.actualDelivery,actions)}</dd></div>
        {proposal.execution.deliveryDelta!==null&&<div><dt>{t("experienceDifference")}</dt><dd>
          {new Intl.NumberFormat(actions.locale,{signDisplay:"exceptZero",style:"unit",unit:"minute"}).format(proposal.execution.deliveryDelta)}</dd></div>}
      </dl>}
      {(proposal.negotiationId||!!proposal.knowledgeSources?.length)&&<details className="agent-disclosure"><summary>{t("experienceDecisionEvidence")}</summary>
        {snapshot.rows.filter(item=>item.id===proposal.negotiationId).map(item=><button className="plain" key={item.id} onClick={()=>actions.open(item)}>{t("negotiation")}</button>)}
        {!!proposal.knowledgeSources?.length&&<ul>{proposal.knowledgeSources.map((source,index)=><li key={index}>{source.url?
          <a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>:source.title}</li>)}</ul>}
      </details>}
      {savedInsight&&<InsightHistory data={savedInsight.data as unknown as InsightResult} t={t}/>}
      {proposal.status==="applied"&&manager&&<form className="stack experience-draft" onSubmit={event=>{
        event.preventDefault();
        const summary=outcome.trim()||proposal.outcome||experienceDraft;
        if(summary)void run("recordOutcome",{id:row.id,version:row.version,outcome:summary.slice(0,500),rule,activate:activateRule},()=>{setOutcome("");setActivateRule(false);});
      }}>
        <h3>{t("experienceSummary")}</h3>
        {!proposal.outcome&&<p>{experienceDraft||t("experienceOutcomeMissing")}</p>}
        <details className="insight-section"><summary>{t("refineExperience")}</summary>
          <label>{t("executionOutcome")}<textarea value={outcome} placeholder={proposal.outcome??experienceDraft} onChange={e=>setOutcome(e.target.value)} maxLength={500}/></label>
          <label>{t("ruleText")}<input value={rule} onChange={e=>setRule(e.target.value)} maxLength={500}/></label>
          {rule.trim()&&<label className="checkbox"><input type="checkbox" checked={activateRule} onChange={e=>setActivateRule(e.target.checked)}/>{t("experienceActivate")}</label>}
        </details>
        <button className="secondary" disabled={busy||!outcome.trim()&&!experienceDraft&&!proposal.outcome||Boolean(proposal.outcome&&!outcome.trim()&&!activateRule&&rule===(storedMemory?.data.rule??""))}>{t("saveOutcome")}</button>
      </form>}
    </>}
    {collaboration&&<section className="stack">
      {!entries.length&&<div className="record-overview"><UserRound size={16}/><strong>{labelPerson(row.owner)}</strong>
        <small>{dateText(row.updated_at,actions)}</small></div>}
      {related&&<button className="plain" onClick={()=>actions.open(related)}>{titleOf(related,t)}</button>}
      {entries.map((entry,index)=><article className="followup-response" key={index}><strong>{labelPerson(entry.user)}</strong> · <small>{dateText(entry.at,actions)}</small>{entry.stance&&<span className="pill">{t("agentReply_"+entry.stance)}</span>}<p>{entry.message}</p><LanguageCues text={entry.message} t={t}/></article>)}
      {data.status!=="resolved"&&<>
        {(row.kind==="negotiation"||row.owner===user.id)&&<form className="stack" onSubmit={event=>{
          event.preventDefault();
          void run(row.kind==="negotiation"?"respondNegotiation":"respondFollowup",{id:row.id,version:row.version,message:message.trim()||((stance==="accept"||stance==="decline")?t("agentReply_"+stance):""),...(row.kind==="followup"?{action:"reply"}:{stance:stance||undefined})},()=>{setMessage("");setStance("");});
        }}>{row.kind==="negotiation"&&Array.isArray(data.participants)&&data.participants.includes(user.id)&&<label>{t("agentReplyChoice")}
          <select value={stance} onChange={event=>setStance(event.target.value)}>
            <option value="">{t("agentReply_comment")}</option>
            {["accept","decline","conditions"].map(value=><option value={value} key={value}>{t("agentReply_"+value)}</option>)}
          </select></label>}
          <label>{t("reply")}<textarea value={message} onChange={e=>setMessage(e.target.value)} maxLength={500} required={stance!=="decline"&&stance!=="accept"}/></label>
          <button className="primary" disabled={busy}>{t("reply")}</button></form>}
        <div className="button-group">
          {row.kind==="followup"&&row.owner===user.id&&data.status==="open"&&<button className="secondary" onClick={()=>void run("respondFollowup",{id:row.id,version:row.version,action:"acknowledge"})}>{t("acknowledge")}</button>}
          {manager&&<button className="secondary" disabled={busy||(row.kind==="negotiation"&&!message.trim())} onClick={()=>void run(row.kind==="negotiation"?"respondNegotiation":"respondFollowup",
            {id:row.id,version:row.version,message:message||undefined,...(row.kind==="negotiation"?{close:true}:{action:"resolve"})},()=>setMessage(""))}>{t("resolve")}</button>}
        </div>
      </>}
    </section>}
    {actions.startAgent&&row.source!=="busy"&&row.source!=="statusOnly"&&row.source!=="collaborationOnly"&&["event","handover"].includes(row.kind)&&
      <div className="button-group"><button type="button" className="secondary" onClick={()=>actions.startAgent?.({
        goal:t(row.kind==="event"?"agentPrepareEvent":"agentWhatIfHandover").replace("{title}",titleOf(row,t)),
        project:row.project_id??undefined,target:row.kind==="handover"?row.id:undefined,
        day:typeof data.start==="string"?new Date(Date.parse(data.start)+8*3600000).toISOString().slice(0,10):undefined,
      })}><WandSparkles size={16}/>{t(row.kind==="event"?"agentMeetingPrep":"agentWhatIf")}</button></div>}
    {!showSandbox&&<div className="button-group">
      {relatedHandovers.map(item=><button key={item.id} className="secondary" onClick={()=>actions.simulate(item,{origin:"manual",focusItem:row.id})}>{t("simulateSchedule")} · {titleOf(item,t)}</button>)}
      {canEdit&&!proposal&&!collaboration&&<button className={row.kind==="event"?"secondary event-detail-edit":"secondary"} onClick={()=>edit({kind:row.kind,row})}><Pencil size={16}/>{t("edit")}</button>}
      {row.kind==="task"&&(manager||assigned(data.assignee)===user.id)&&<button className="secondary" onClick={()=>setProgress(value=>!value)}>{t("progressUpdate")}</button>}
      {row.kind==="task"&&manager&&<button className="secondary" onClick={()=>setGuest(value=>value?"":"pending")}><Link2 size={16}/>{t("newGuest")}</button>}
      {row.kind==="handover"&&manager&&data.state!=="connected"&&<button className="primary" disabled={busy} onClick={()=>void run("candidates",{target:row.id},value=>setPlans(value as Preview[]))}><WandSparkles size={16}/>{t("viewScheduleOptions")}</button>}
      {row.kind==="handover"&&manager&&!locks&&<button className="secondary" onClick={()=>editing()}>{t("customPlan")}</button>}
      {logs.length>0&&<button className="secondary" onClick={()=>setHistory(value=>!value)}><History size={16}/>{t("history")}</button>}
    </div>}
    {progress&&<ProgressForm t={t} initial={data} submit={async progress=>{await act("progress",{id:row.id,version:row.version,progress});}} label={t("submit")}/>}
    {guest==="pending"&&<form className="button-group" onSubmit={event=>{
      event.preventDefault();void run("link",{kind:"guest",target:row.id,days},value=>setGuest(location.origin+"/guest/"+(value as {token:string}).token));
    }}><label>{t("expires")}<input type="number" value={days} min={1} max={30} onChange={e=>setDays(Number(e.target.value))} required/></label><button className="primary" disabled={busy}>{t("newGuest")}</button></form>}
    {guest&&guest!=="pending"&&<div className="stack"><label>{t("taskLink")}<input readOnly value={guest} onFocus={event=>event.target.select()}/></label>
      <button className="secondary" onClick={()=>void navigator.clipboard.writeText(guest).then(()=>toast(t("copied"))).catch(()=>setError("network"))}>{t("copy")}</button></div>}
    {row.kind==="handover"&&!showSandbox&&handoverActions(data.state).some(state=>manager||assigned(state==="submitted"?data.provider:data.receiver)===user.id)&&<form className="stack" onSubmit={event=>{
      event.preventDefault();void run("handover",{id:row.id,version:row.version,state:transition,note},()=>{setTransition("");setNote("");});
    }}>
      <label>{t("status")}<select value={transition} required onChange={e=>setTransition(e.target.value)}><option value="">{t("unknown")}</option>
        {handoverActions(data.state).filter(state=>manager||assigned(state==="submitted"?data.provider:data.receiver)===user.id).map(state=><option key={state} value={state}>{t(state)}</option>)}</select></label>
      <label>{t("note")}<textarea value={note} onChange={e=>setNote(e.target.value)} rows={2} maxLength={2000}/></label>
      <button className="secondary" disabled={!transition||busy}>{t("save")}</button>
    </form>}
    {showComparison&&<SandboxPreview analysis={<details className="insight-section sandbox-insight">
      <summary>{t("insightTitle")}</summary><InsightPanel key={reviewedPlan?.preview??row.id} row={row} actions={actions} available={aiAvailable}
        preview={reviewedPlan?.preview} custom={sandbox&&reviewedPlan?{edit:draftPayload().edit,basePreview:sandbox.base?.preview}:undefined}
        attach={reviewedPlan?id=>setInsightAttachment(current=>current?.id===id?current:{id,preview:reviewedPlan.preview}):undefined}/>
    </details>} row={row} actions={actions} candidates={plans??[]} plan={reviewedPlan}
      setCandidate={type=>{setCandidateType(type);setError("");}} back={backToHandover}
      editor={draftForm()} emptyAction={emptyAction} footer={sandboxFooter} error={emptyReviewWindow?"sandboxEmptyReviewWindow":error} busy={busy}/>}
    {history&&!showComparison&&<section className="stack"><h3>{t("history")}</h3><ul className="history-list">{logs.map(log=>{
      const info=log.data as LogData;
      return <li key={log.id}><div><strong>{t(info.action==="saved"?"savedAction":info.action==="handover"?"handover":info.action)}</strong><small>{dateText(log.created_at,actions)}</small></div>
        {info.action==="applied"&&!info.reverted&&manager&&<button className="secondary" disabled={busy} onClick={()=>void run("undo",{id:log.id})}>{t("undo")}</button>}
        {info.action==="applied"&&info.reverted&&<span className="pill">{t("reverted")}</span>}</li>;
    })}</ul>
      {row.kind==="handover"&&manager&&<button className="secondary" onClick={()=>edit({kind:"memory",project:row.project_id,data:{title:titleOf(row,t),scope:row.project_id?"project":"personal",target:row.project_id}})}>{t("saveRule")}</button>}
    </section>}
    </>}
    {!showComparison&&<Status error={error} status={busy?"requestPending":""} t={t}/>}
  </div></Dialog>;
}

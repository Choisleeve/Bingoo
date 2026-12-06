"use client";
import {LanguageCues} from "./city-record-fields";
import { useId,useState,useSyncExternalStore } from "react";
import { ArrowUpRight, Bell, Check, Clock3, FileText, Inbox as InboxIcon, Layers3, MessageCircle, Sparkles, TriangleAlert } from "lucide-react";
import { formatDate } from "@/lib/i18n";
import { ofKind,type Entry } from "@/lib/model";
import type { Draft } from "@/lib/zhihu";
import { api,errorCode,fromInput,localInput,titleOf,type Actions } from "./client";
import { useToast } from "./toast";
import { SearchableSelect } from "./searchable-select";
import { RiskGroups,riskKey } from "./risk-groups";
import { Dialog,Empty,Notice,Status } from "./ui";

export function DraftReview({row,actions,close}:{row:Entry<"draft">;actions:Actions;close:()=>void}) {
  const {t,act,snapshot}=actions;
  const draft=row.data.draft as Draft;
  const agentProject=row.data.agentProject===true;
  const peopleNames=agentProject?[...snapshot.members.map(member=>member.name),...ofKind(snapshot.rows,"person").map(person=>person.data.title)]:[];
  const [working,setWorking]=useState(draft);
  const [project,setProject]=useState(""),[merge,setMerge]=useState(false),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const [schedule,setSchedule]=useState<{draft:Draft;risks:{title:string;risks:{code:string;available?:number;required?:number}[]}[]}>();
  const formId=useId();
  const footer=<><Status error={error} status={busy?"requestPending":""} t={t}/><div className="form-actions">
    <button type="button" className="secondary" onClick={close}>{t("cancel")}</button>
    {agentProject&&row.data.status==="draft"&&<button type="button" className="secondary" disabled={busy} onClick={async()=>{
      setBusy(true);setError("");
      try {
        const risks=await api<NonNullable<typeof schedule>["risks"]>("workspace/"+snapshot.space.id+"/projectDraftCheck",{id:row.id,version:row.version,draft:working});
        setSchedule({draft:working,risks});
      }catch(error){setError(errorCode(error));}
      finally{setBusy(false);}
    }}>{t("draftCheckSchedule")}</button>}
    <button form={formId} type="submit" className="primary" disabled={busy||row.data.status!=="draft"}>{t(agentProject?"agentConfirmProjectDraft":"confirmDraft")}</button>
  </div></>;
  return <Dialog wide title={t(agentProject?"agentProjectDraftTitle":"draftPreview")} t={t} close={close} footer={footer}><form id={formId} className="stack"
    onInvalidCapture={event=>{
      if(event.target instanceof Element){
        const task=event.target.closest<HTMLDetailsElement>(".agent-project-task");
        if(task)task.open=true;
      }
    }} onSubmit={async event=>{
    event.preventDefault();setError("");setBusy(true);
    try{
      await act("confirmDraft",{id:row.id,version:row.version,draft:working,project:project||null,merge});close();
    }catch(error){setError(errorCode(error));}
    finally {setBusy(false);}
  }}>
    <div className="formgrid"><label>{t("project")}<input required={agentProject} value={working.project??""} maxLength={160} onChange={e=>setWorking({...working,project:e.target.value||null})}/></label>
      <label>{t("projectGoal")}{agentProject?<textarea rows={3} value={working.goal??""} maxLength={2000} onChange={e=>setWorking({...working,goal:e.target.value||null})}/>:
        <input value={working.goal??""} maxLength={2000} onChange={e=>setWorking({...working,goal:e.target.value||null})}/>}</label></div>
    {schedule?.draft===working&&(schedule.risks.length?<ul className="agent-stage-list">{schedule.risks.map((item,index)=><li key={index}>
      <strong>{item.title}</strong><small>{item.risks.map(risk=>t(risk.code==="draftDeadlineOrder"?risk.code:riskKey(risk.code))+
        (risk.available!==undefined&&risk.required!==undefined?" "+risk.available+" / "+risk.required+" h":"")).join(" · ")}</small>
    </li>)}</ul>:<Notice>{t("draftScheduleClear")}</Notice>)}
    {row.data.duplicate===true&&<Notice tone="warning">{t("duplicateReport")}</Notice>}
    {draft.missing.length>0&&<div className="surface compact-block"><strong>{t("draftMissing")}</strong><ul>{draft.missing.map((item,index)=><li key={index}>{item}</li>)}</ul></div>}
    {working.tasks.length>0&&<section className="stack"><h3>{t("task")}</h3>
      {working.tasks.map((item,index)=>{
        const patch=(value:Partial<Draft["tasks"][number]>)=>setWorking(old=>({...old,
          tasks:old.tasks.map((task,i)=>i===index?{...task,...value}:value.title?{...task,dependencies:task.dependencies.map(dep=>dep===item.title?value.title!:dep)}:task),
          handovers:value.title?old.handovers.map(hand=>({...hand,before:hand.before===item.title?value.title!:hand.before,after:hand.after===item.title?value.title!:hand.after})):old.handovers
        }));
        const fields=<>
          <div className="formgrid">
            <label>{t("title")}<input value={item.title} required maxLength={160} onChange={e=>patch({title:e.target.value})}/></label>
            {agentProject?<SearchableSelect label={t("assignee")} t={t} value={item.assignee??""} onChange={value=>patch({assignee:String(value)||null})}
              options={[{value:"",label:t("unknown")},...Array.from(new Set(peopleNames)).map(name=>({value:name,label:name}))]}/>:
              <label>{t("assignee")}<input value={item.assignee??""} maxLength={160} onChange={e=>patch({assignee:e.target.value||null})}/></label>}
            <label>{t("city")}<select value={item.city} onChange={e=>patch({city:e.target.value as typeof item.city})}>
              {["unknown","SZ","HK","both"].map(city=><option key={city} value={city}>{t(city)}</option>)}</select></label>
            <label>{t("due")}<input type="datetime-local" value={localInput(item.due)} onChange={e=>patch({due:fromInput(e.target.value)})}/></label>
            <label>{t("hours")}<input type="number" step=".25" min="0" max="720" value={item.hours??""} onChange={e=>patch({hours:e.target.value===""?null:Number(e.target.value)})}/></label>
            <label>{t("percent")}<input type="number" min="0" max="100" value={item.percent??""} onChange={e=>patch({percent:e.target.value===""?null:Number(e.target.value)})}/></label>
            <label className="checkbox"><input type="checkbox" checked={item.milestone} onChange={e=>patch({milestone:e.target.checked})}/>{t("milestone")}</label>
            <label>{t("dependencies")}<select multiple value={item.dependencies} onChange={e=>patch({dependencies:Array.from(e.target.selectedOptions,value=>value.value)})}>
              {working.tasks.filter((_,i)=>i!==index).map((task,i)=><option key={i} value={task.title}>{task.title}</option>)}</select></label>
          </div>
          {!agentProject&&<small>{t("sourceText")} · {item.evidence}</small>}
          {agentProject&&<button className="secondary" type="button" onClick={()=>setWorking(old=>({...old,
            tasks:old.tasks.filter((_,i)=>i!==index).map(task=>({...task,dependencies:task.dependencies.filter(value=>value!==item.title)})),
            handovers:old.handovers.map(hand=>({...hand,before:hand.before===item.title?null:hand.before,after:hand.after===item.title?null:hand.after})),
          }))}>{t("remove")}</button>}
        </>;
        return agentProject?<details className="surface compact-block agent-project-task" key={index}>
          <summary><strong>{item.title||t("agentUntitledTask")}</strong>{item.assignee&&<small>{item.assignee}</small>}</summary>
          <div className="stack">{fields}</div>
        </details>:<article className="surface compact-block stack" key={index}>{fields}</article>;
      })}
    </section>}
    {agentProject&&<button type="button" className="secondary" disabled={working.tasks.length>=40} onClick={()=>setWorking(old=>({...old,
      tasks:[...old.tasks,{title:"",city:"unknown",assignee:null,due:null,hours:null,percent:null,dependencies:[],milestone:false,evidence:String(row.data.report)}]}))}>{t("agentAddTask")}</button>}
    {working.members.length>0&&<section className="stack"><h3>{t("members")}</h3>{working.members.map((item,index)=><article className="surface compact-block stack" key={index}>
      <div className="formgrid"><label>{t("name")}<input value={item.name} required maxLength={160} onChange={e=>{
        const name=e.target.value;setWorking(old=>({...old,members:old.members.map((member,i)=>i===index?{...member,name}:member),
          tasks:old.tasks.map(task=>task.assignee===item.name?{...task,assignee:name}:task),
          handovers:old.handovers.map(hand=>({...hand,provider:hand.provider===item.name?name:hand.provider,receiver:hand.receiver===item.name?name:hand.receiver}))
        }));
      }}/></label><label>{t("city")}<select value={item.city} onChange={e=>setWorking({...working,members:working.members.map((member,i)=>i===index?{...member,city:e.target.value as typeof item.city}:member)})}>
        {["unknown","SZ","HK","both"].map(city=><option key={city} value={city}>{t(city)}</option>)}</select></label></div>
      <small>{t("sourceText")} · {item.evidence}</small>
    </article>)}</section>}
    {working.handovers.length>0&&<section className="stack"><h3>{t("handover")}</h3>{working.handovers.map((item,index)=>{
      const patch=(value:Partial<Draft["handovers"][number]>)=>setWorking(old=>({...old,handovers:old.handovers.map((hand,i)=>i===index?{...hand,...value}:hand)}));
      const fields=<div className="formgrid">
        <label>{t("title")}<input value={item.title} maxLength={160} required onChange={e=>patch({title:e.target.value})}/></label>
        {(["provider","receiver","before","after"] as const).map(key=>key==="provider"||key==="receiver"?<SearchableSelect key={key} label={t(key)} t={t} value={item[key]??""} onChange={value=>patch({[key]:String(value)||null})} options={[{value:"",label:t("unknown")},...Array.from(new Set([...working.members.map(member=>member.name),...peopleNames])).map(value=>({value,label:value}))]}/>:<label key={key}>{t(key)}<select value={item[key]??""} onChange={e=>patch({[key]:e.target.value||null})}>
          <option value="">{t("unknown")}</option>{working.tasks.map(task=>task.title).map((value,i)=><option key={i} value={value}>{value}</option>)}</select></label>)}
        <label>{t("expected")}<input type="datetime-local" value={localInput(item.expected)} onChange={e=>patch({expected:fromInput(e.target.value)})}/></label>
        <label>{t("windowEnd")}<input type="datetime-local" value={localInput(item.windowEnd)} onChange={e=>patch({windowEnd:fromInput(e.target.value)})}/></label>
        <label>{t("hours")}<input type="number" step=".25" min="0" max="720" value={item.hours??""} onChange={e=>patch({hours:e.target.value===""?null:Number(e.target.value)})}/></label>
        </div>;
      return agentProject?<details className="surface compact-block agent-project-task" key={index}>
        <summary><strong>{item.title}</strong></summary>
        {fields}
      </details>:<article className="surface compact-block stack" key={index}>{fields}<small>{t("sourceText")} · {item.evidence}</small></article>;
    })}</section>}
    {working.rules.length>0&&<section className="stack"><h3>{t("rules")}</h3>
      {working.rules.map((item,index)=><label key={index}>{t("ruleText")}<textarea rows={2} maxLength={500} required value={item.text} onChange={e=>setWorking({...working,rules:working.rules.map((rule,i)=>i===index?{...rule,text:e.target.value}:rule)})}/><small>{t("sourceText")} · {item.evidence}</small></label>)}
    </section>}
    {!agentProject&&<><label>{t("project")}<select value={project} onChange={e=>setProject(e.target.value)}><option value="">{t("createProject")}</option>{ofKind(snapshot.rows,"project").filter(project=>!project.data.archived).map(item=><option value={item.id} key={item.id}>{item.data.title}</option>)}</select></label>
    <label className="checkbox"><input type="checkbox" checked={merge} onChange={e=>setMerge(e.target.checked)}/>{t("merge")}</label></>}
    {!agentProject&&<details open={false}><summary>{t("report")}</summary><p className="preserve-lines">{String(row.data.report??"")}</p></details>}
  </form></Dialog>;
}

const mobileQuery="(max-width:650px)";
function subscribeMobile(notify:()=>void) {
  const query=window.matchMedia(mobileQuery);
  query.addEventListener("change",notify);
  return ()=>query.removeEventListener("change",notify);
}

import { AgentSuggestion } from "./agent-control";

export function Inbox({actions,available,initialNotice,section,reportMode=false,backToProjects}:{actions:Actions;available:boolean;initialNotice?:string;section?:string;reportMode?:boolean;backToProjects?:()=>void}) {
  const {t,act,snapshot,locale,open}=actions;
  const [report,setReport]=useState(""),[consent,setConsent]=useState(false),[deep,setDeep]=useState(false),[busy,setBusy]=useState(false);
  const [error,setError]=useState(""),[draftId,setDraftId]=useState("");
  const toast=useToast();
  const drafts=ofKind(snapshot.rows,"draft");
  const active=drafts.find(row=>row.id===draftId);
  const content=active?.data.draft as Draft|undefined;
  const [editingDraft,setEditingDraft]=useState(false);
  const [actionFilter,setActionFilter]=useState("all");
  const [selectedAction,setSelectedAction]=useState("");
  const [mobileDetail,setMobileDetail]=useState(initialNotice??"");
  const mobile=useSyncExternalStore(subscribeMobile,()=>window.matchMedia(mobileQuery).matches,()=>false);
  const [selecting,setSelecting]=useState(false);
  const [checked,setChecked]=useState<string[]>([]);
  const notices=ofKind(snapshot.rows,"notification").filter(row=>row.data.category!=="risk");
  const proposals=ofKind(snapshot.rows,"proposal").filter(row=>["awaiting","ready","applied","rejected","reverted","superseded"].includes(String(row.data.status)));
  const work=[...ofKind(snapshot.rows,"negotiation"),...ofKind(snapshot.rows,"followup")];
  const [brief,setBrief]=useState<{projects:{id:string;title:string;tasks:number;handovers:number;decisions:number;risks:number}[]} | null>(null);
  const targetOf=(entry:Entry)=>snapshot.rows.find(row=>row.id===(entry.data as {target?:string}).target);
  const lookup=(id:string)=>snapshot.rows.find(row=>row.id===id);
  const groups=[
    {key:"followups",label:"followupRequests",icon:MessageCircle,rows:work.map(row=>({key:row.id,row,target:targetOf(row),text:t(row.kind),state:t(row.data.status==="acknowledged"?"followupAcknowledged":String(row.data.status))}))},
    {key:"notifications",label:"notifications",icon:Bell,rows:notices.map(row=>({key:row.id,row,target:targetOf(row),text:t(row.data.category==="decision"?"planConfirmation":String(row.data.category)),state:row.data.read===true?t("read"):""}))},
    {key:"decisions",label:"decision",icon:Check,rows:proposals.map(row=>({key:row.id,row,target:targetOf(row),text:t("planConfirmation"),state:t(String(row.data.status))}))},
    {key:"risks",label:"risks",icon:TriangleAlert,rows:snapshot.risks.flatMap((risk,index)=>{
      const row=lookup(risk.id);
      return row?[{key:risk.id+index,row,target:row,code:risk.code,text:t(riskKey(risk.code)),state:t("risk")}]:[];
    })},
  ].filter(group=>(actionFilter==="all"||actionFilter===group.key)&&group.rows.length>0);
  const visibleActions=groups.flatMap<{key:string;row:Entry;target:Entry|undefined;text:string;state:string}>(group=>group.rows);
  const selectable=visibleActions.filter(item=>item.row.kind==="notification"&&(item.row.data as {read?:boolean}).read!==true).map(item=>item.key);
  const chosen=selectable.filter(key=>checked.includes(key));
  async function markSelection(){
    setBusy(true);setError("");
    try{
      for(let offset=0;offset<chosen.length;offset+=250)await act("readBatch",{ids:chosen.slice(offset,offset+250)});
      setChecked([]);setSelecting(false);
    }catch(error){setError(errorCode(error));}
    finally{setBusy(false);}
  }
  const currentAction=mobile?visibleActions.find(item=>item.key===mobileDetail):
    visibleActions.find(item=>item.key===(selectedAction||initialNotice))??visibleActions[0];
  const actionRecord=currentAction?.row;
  const actionTarget=actionRecord?.kind==="notification"?currentAction?.target:actionRecord;
  const actionNotes=(currentAction?.target?.data as {notes?:string}|undefined)?.notes;
  const actionProject=currentAction?.target?.project_id?lookup(currentAction.target.project_id):undefined;
  const requested=actionRecord?.kind==="followup";
  const feedback=requested?((actionRecord.data as {responses?:{user:string;message:string;at:string}[]}).responses??[]):[];
  const followupStatus=requested?String((actionRecord.data as {status?:string}).status):"";
  const followupStage=Math.max(0,["open","acknowledged","answered","resolved"].indexOf(followupStatus));
  const markRead=(id:string)=>void act("read",{id}).catch(error=>setError(errorCode(error)));
  const preview=currentAction&&actionRecord&&<article className={"inbox-preview stack"+(mobile?"":" surface")}>
          <header>{currentAction.target&&<span className="pill">{currentAction.text}</span>}<small>{formatDate(actionRecord.updated_at,locale,{dateStyle:"medium",timeStyle:"short"})}</small></header>
          {!mobile&&<h2>{currentAction.target?titleOf(currentAction.target,t):currentAction.text}</h2>}
          {actionProject&&<p className="muted">{titleOf(actionProject,t)}</p>}
          {actionNotes&&<p>{actionNotes}</p>}
          {currentAction.state&&<span className="pill">{currentAction.state}</span>}
          {requested&&<div className="followup-preview stack">
            <h3>{t("memberFeedback")}</h3>
            {feedback.length>0?<ul>{feedback.map((reply,index)=><li key={reply.at+index}><Check size={16}/><div>
              <strong>{snapshot.members.find(member=>member.id===reply.user)?.name??t("unknown")}</strong>
              <small>{formatDate(reply.at,locale,{dateStyle:"short",timeStyle:"short"})}</small><p>{reply.message}</p><LanguageCues text={reply.message} t={t}/>
            </div></li>)}</ul>:<Empty text={t("unknown")}/>}
            <h3>{t("followupStages")}</h3>
            <ol className="handover-steps followup-steps">
              {["open","followupAcknowledged","answered","resolved"].map((step,index)=><li className={index<=followupStage?"step-complete":undefined} aria-current={index===followupStage?"step":undefined} key={step}>
                <i aria-hidden="true">{index<=followupStage&&<Check size={12}/>}</i>{t(step)}</li>)}
            </ol>
          </div>}
          <div className="button-group">
            {actionTarget&&<button className="primary" onClick={()=>{setMobileDetail("");open(actionTarget);}}>{t("openRecord")}<ArrowUpRight size={16}/></button>}
            {actionRecord.kind==="notification"&&(actionRecord.data as {read?:boolean}).read!==true&&<button className="secondary" onClick={()=>markRead(actionRecord.id)}>{t("markRead")}</button>}
          </div>
          {mobile&&<Status error={error} t={t}/>}
        </article>;
  return <>
    <header className="page-heading"><div><h1>{reportMode?<><FileText size={22}/>{t("workReportImport")}</>:<><InboxIcon size={22}/>{t("inbox")}</>}</h1></div>
      {reportMode&&<button className="secondary" onClick={backToProjects}>{t("projects")}</button>}
      {!reportMode&&<div className="inbox-tools button-group">
        <button className="secondary" onClick={()=>void api<NonNullable<typeof brief>>("workspace/"+snapshot.space.id+"/brief").then(setBrief).catch(error=>setError(errorCode(error)))}>{t("coordinationBrief")}</button>
          {snapshot.space.role!=="member"&&<button className="secondary" disabled={busy} onClick={async()=>{
            setBusy(true);setError("");
            try{await act("followups",{});toast(t("followupCheckDone"));}catch(error){setError(errorCode(error));}finally{setBusy(false);}
          }}>{t("followups")}</button>}
      </div>}
    </header>
    {reportMode?<div className="stack surface report-workbench">
      {drafts.length>0&&<header className="report-workbench-title">
        <button type="button" className="secondary report-history-link" onClick={()=>document.getElementById("report-history")?.scrollIntoView({block:"start"})}><Clock3 size={16}/>{t("history")}</button>
      </header>}
      <div className="report-columns">
        <form className="surface form-panel stack report-panel" onSubmit={async event=>{
          event.preventDefault();setBusy(true);setError("");
          try {const row=await act("extract",{report,consent,deep}) as Entry<"draft">;setDraftId(row.id);setEditingDraft(false);}
          catch(error){setError(errorCode(error));}
          finally{setBusy(false);}
        }}>
          <h2><span className="report-step" aria-hidden="true">1</span>{t("report")}</h2>
          <textarea aria-label={t("report")} rows={9} value={report} onChange={e=>setReport(e.target.value)} placeholder={t("reportHint")} minLength={10} maxLength={18000} required/>
          <small className="report-count">{t("reportLength")} {new Intl.NumberFormat(locale).format(report.length)} / 18,000</small>
          <label className="checkbox"><input type="checkbox" checked={consent} onChange={event=>setConsent(event.target.checked)}/>{t("consent")}</label>
          <label className="checkbox"><input type="checkbox" checked={deep} onChange={event=>setDeep(event.target.checked)}/>{t("deep")}</label>
          <button className="primary" disabled={!available||busy||!consent}><Sparkles size={16}/>{t("extract")}</button>
          <Status error={error} status={busy?"requestPending":""} t={t}/>
          {!available&&!error&&<p className="muted report-unavailable">{t("aiUnavailable")}</p>}
        </form>
        <section className={"surface form-panel stack report-panel report-output"+(content?"":" report-output-empty")}>
          <h2><span className="report-step" aria-hidden="true">2</span>{t("reportEvidence")}</h2>
          {content?<><LanguageCues text={String(active?.data.report??"")} t={t}/><ul className="evidence-list">{[...content.tasks,...content.members,...content.handovers,...content.rules].map((item,index)=><li key={index}>
            <strong>{"title" in item?item.title:"name" in item?item.name:item.text}</strong><small>{t("sourceText")}</small><p>{item.evidence}</p></li>)}</ul>
            {content.missing.length>0&&<Notice tone="warning"><strong>{t("draftMissing")}</strong><ul>{content.missing.map((item,index)=><li key={index}>{item}</li>)}</ul></Notice>}
          </>:<Empty text={t("reportEvidenceEmpty")}/>}
        </section>
        <section className={"surface form-panel stack report-panel report-output"+(content?"":" report-output-empty")}>
          <h2><span className="report-step" aria-hidden="true">3</span>{t("draftPreview")}</h2>
          {content&&active?<><div className="report-draft-card">
            <strong>{content.project??t("unknown")}</strong>{content.goal&&<p>{content.goal}</p>}
            {content.tasks.length>0&&<ul className="draft-preview-tasks">{content.tasks.map((task,index)=><li key={index}><Check size={15}/>{task.title}</li>)}</ul>}
            <dl className="definition">{([["task",content.tasks.length],["members",content.members.length],["handover",content.handovers.length],["rules",content.rules.length]] as const).map(([label,count])=><div key={label}><dt>{t(label)}</dt><dd>{count}</dd></div>)}</dl>
          </div>{active.data.duplicate===true&&<Notice tone="warning">{t("duplicateReport")}</Notice>}
          <button className="primary" onClick={()=>setEditingDraft(true)}>{t(active.data.status==="draft"?"edit":"openRecord")}</button>
          </>:<Empty text={t("reportDraftEmpty")}/>}
        </section>
      </div>
      {drafts.length>0&&<section id="report-history" className="stack report-history"><h2>{t("draft")}</h2><ul className="list surface">{drafts.map(row=><li key={row.id}><button className={draftId===row.id?"highlight":undefined} onClick={()=>{setDraftId(row.id);setEditingDraft(false);}}><span><strong>{(row.data.draft as Draft).project??t("draft")}</strong><small>{formatDate(row.created_at,locale,{dateStyle:"medium",timeStyle:"short"})}</small></span>
        <span className="pill">{t(row.data.status==="draft"?"draft":"reviewed")}</span></button></li>)}</ul></section>}
      {active&&editingDraft&&<DraftReview key={active.id} row={active} actions={actions} close={()=>setEditingDraft(false)}/>}
    </div>:<div className={"stack action-inbox"+(section==="sandbox"?" sandbox-entry":"")}>
      <AgentSuggestion actions={actions}/>
      {section==="sandbox"&&<section className="surface form-panel stack"><h2><Layers3 size={18}/>{t("sandbox")}</h2>
        {ofKind(snapshot.rows,"handover").length?<ul className="list">{ofKind(snapshot.rows,"handover").map(row=><li key={row.id}><button onClick={()=>open(row)}><span><strong>{titleOf(row,t)}</strong><small>{t(row.data.state)}</small></span><ArrowUpRight size={15}/></button></li>)}</ul>:<Empty text={t("empty")}/>}</section>}
      <div className="inbox-filter-row segmented inline">
        {([["all","all"],["followupRequests","followups"],["decision","decisions"],["notifications","notifications"],["risks","risks"]] as const).map(([label,value])=>
          <button key={value} aria-pressed={actionFilter===value} onClick={()=>{setActionFilter(value);setChecked([]);setSelecting(false);}}>{t(label)}</button>)}
      </div>
      {(selectable.length>0||selecting)&&<div className="inbox-select-tools button-group">
        <button type="button" className="secondary" aria-pressed={selecting} onClick={()=>{setSelecting(!selecting);setChecked([]);}}>{t(selecting?"cancel":"selectMessages")}</button>
        {selecting&&<><button type="button" className="secondary" disabled={!selectable.length||busy} onClick={()=>setChecked(chosen.length===selectable.length?[]:selectable)}>{t(chosen.length===selectable.length?"clearSelection":"selectAll")}</button>
          <button type="button" className="primary" disabled={!chosen.length||busy} onClick={()=>void markSelection()}>{t("markRead")} ({chosen.length})</button></>}
      </div>}
      <div className={"inbox-workbench"+(actionFilter==="followups"?" followup-workbench":"")}>
        <div className="inbox-records surface stack">
          {groups.map(({key,label,icon:Icon,rows})=>{
            const renderRow=(item:typeof rows[number])=><li key={item.key} className={[item.key===currentAction?.key?"inbox-selected":"",item.row.kind==="notification"&&(item.row.data as {read?:boolean}).read!==true?"inbox-unread":""].join(" ")}>
              {selecting&&selectable.includes(item.key)&&<input type="checkbox" aria-label={item.target?titleOf(item.target,t):item.text} checked={checked.includes(item.key)}
                onChange={event=>setChecked(old=>event.target.checked?[...old,item.key]:old.filter(key=>key!==item.key))}/>}
              <button aria-pressed={mobile?undefined:item.key===currentAction?.key}
                aria-haspopup={mobile?"dialog":undefined}
                onClick={()=>{if(!mobile)setSelectedAction(item.key);else if(key==="risks")open(item.row);else setMobileDetail(item.key);}}>
                <Icon size={17}/><span><strong>{item.target?titleOf(item.target,t):item.text}</strong>
                <small>{item.target?item.text:formatDate(item.row.created_at,locale,{dateStyle:"short"})}</small></span>
                {item.state&&<span className="pill">{item.state}</span>}
              </button>
            </li>;
            return <section key={key} className={"inbox-group inbox-"+key}>
              <h2><Icon size={16}/>{t(label)}<span className="pill">{rows.length}</span></h2>
              {key==="risks"?<RiskGroups t={t} items={rows.filter(item=>"code" in item)} render={renderRow}/>:<ul>{rows.map(renderRow)}</ul>}
            </section>;
          })}
          {visibleActions.length===0&&<Empty text={t("empty")}/>}
        </div>
        {mobile&&currentAction&&preview?<Dialog title={currentAction.target?titleOf(currentAction.target,t):currentAction.text} variant="inbox-message"
          t={t} close={()=>setMobileDetail("")}>{preview}</Dialog>:preview}

      </div>
          {brief&&(brief.projects.length?<ul className="list">{brief.projects.map(project=><li className="list-row" key={project.id}><span><strong>{project.title}</strong>
            <small>{t("task")} {project.tasks} · {t("handover")} {project.handovers} · {t("decision")} {project.decisions} · {t("risks")} {project.risks}</small>
          </span></li>)}</ul>:<Empty text={t("briefEmpty")}/>)}
          <Status error={error} status={busy?"requestPending":""} t={t}/>

    </div>}
  </>;
}

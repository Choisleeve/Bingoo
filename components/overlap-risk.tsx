"use client";
import { useState } from "react";
import { ChevronRight, Sparkles, TriangleAlert } from "lucide-react";
import { formatDate } from "@/lib/i18n";
import { ofKind, type Entry } from "@/lib/model";
import type { OverlapOption } from "@/lib/planning";
import type { AgentAdvice, Source } from "@/lib/zhihu";
import { canManagePlan, errorCode, titleOf, type Actions } from "./client";
import { WorkingMascot } from "./assistant-mascot";
import { Status } from "./ui";
import {useAssistantJob} from "./assistant-jobs";

type Answer={advice:string|null;agent:AgentAdvice|null;sources:Source[];options:OverlapOption[]};

export function OverlapRisk({row,actions,available}:{row:Entry<"event">;actions:Actions;available:boolean}) {
  const {snapshot,t,locale}=actions;
  const {job,start}=useAssistantJob(actions,"overlap/"+row.id+"/"+row.version);
  const prior=ofKind(snapshot.rows,"insight").find(item=>item.data.goal==="conversation"&&item.data.overlap===true&&item.data.target===row.id&&item.data.version===row.version);
  const answer=(job.result??prior?.data.result) as Answer|undefined;
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const asking=job.pending;
  const [confirm,setConfirm]=useState(false);
  const risks=snapshot.risks.filter(risk=>risk.code==="overlap"&&(risk.id===row.id||risk.related===row.id));
  if(!risks.length)return null;
  const ids=new Set(risks.flatMap(risk=>risk.id===row.id?risk.related?[risk.related]:[]:[risk.id]));
  const conflicts=ofKind(snapshot.rows,"event").filter(item=>ids.has(item.id)&&item.source!=="busy")
    .sort((a,b)=>Date.parse(a.data.start)-Date.parse(b.data.start));
  const hasHidden=risks.some(risk=>!risk.related)||conflicts.length<ids.size;
  const time=(date:string)=>formatDate(date,locale,{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  const range=(start:string,end:string)=>time(start)+" – "+time(end);
  function ask(){
    setError("");setConfirm(false);
    start(()=>actions.act("advice",{query:t("overlap"),consent:true,locale,mode:"agent",overlap:row.id}));
  }
  async function apply(option:OverlapOption){
    if(option.type==="moveMeeting"){
      const handover=snapshot.rows.find(item=>item.id===option.target&&item.kind==="handover");
      if(handover)actions.simulate(handover,{origin:"ai",candidateType:option.type,candidatePreview:option.preview});
      else setError("planStale");
      return;
    }
    setBusy(true);setError("");
    try{await actions.act("applyOverlap",option);}
    catch(error){setError(errorCode(error));setConfirm(false);}
    finally{setBusy(false);}
  }
  const candidate=answer?.options[0];
  return <li><details className="overlap-risk">
    <summary className="notice inline-feedback caution"><TriangleAlert size={17} aria-hidden="true"/><strong>{t("overlap")}</strong><ChevronRight size={16} aria-hidden="true"/></summary>
    <div className="stack compact-block">
      <h3>{t("overlapItems")}</h3>
      <ul className="overlap-items">
        {[row,...conflicts].map(item=><li key={item.id}><strong>{titleOf(item,t)}</strong><small>{range(item.data.start,item.data.end)}</small></li>)}
        {hasHidden&&<li><strong>{t("overlapHidden")}</strong></li>}
      </ul>
      {!row.data.locked&&!row.data.hard&&(row.owner===actions.user.id||canManagePlan(actions,row.project_id))&&
        <button type="button" className="secondary" onClick={()=>actions.edit({kind:"event",row})}>{t("editScheduleTime")}</button>}
      <div className="overlap-agent-status">{asking&&<WorkingMascot/>}<Status t={t} error={error||job.error||""} status={asking?"insightInBackground":busy?"requestPending":""}/></div>
      {(!answer||error==="planStale")&&available&&<div className="stack">
        <small className="muted">{t("overlapAgentPrivacy")}</small>
        <div><button type="button" className="secondary" disabled={busy||asking} onClick={ask}><Sparkles size={16}/>{t("overlapAskAgent")}</button></div>
      </div>}
      {!available&&<p className="muted">{t("aiUnavailable")}</p>}
      {answer&&<div className="stack ai-answer">
        <h3>{t("agentOptions")}</h3>
        <p className="preserve-lines">{answer.agent?.summary??answer.advice}</p>
        {answer.agent?.options.map((option,index)=><article className="agent-option" key={index}><h4>{option.title}</h4><p>{option.action}</p></article>)}
        {candidate?<div className="stack agent-option">
          <strong>{t("overlapAvailableSlot")}</strong><small>{range(candidate.start,candidate.end)}</small>
          <div className="button-group">
            {candidate.type==="moveMeeting"||confirm?<button type="button" className="primary" disabled={busy} onClick={()=>void apply(candidate)}>{t(candidate.type==="moveMeeting"?"stageAgentOption":"overlapConfirmMove")}</button>:
              <button type="button" className="secondary" onClick={()=>setConfirm(true)}>{t("overlapUseSlot")}</button>}
          </div>
        </div>:<p className="muted">{t("overlapNoSlot")}</p>}
        {answer.sources.length>0&&<details className="ai-sources"><summary>{t("community")} <span>{answer.sources.length}</span></summary>
          <ol>{answer.sources.map((source,index)=><li key={index}>{source.url?<a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>:source.title}</li>)}</ol>
        </details>}
      </div>}
    </div>
  </details></li>;
}

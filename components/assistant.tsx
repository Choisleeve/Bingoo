"use client";
import {IdleMascot} from "./assistant-mascot";
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { ArrowUpRight, BookOpen, CalendarDays, Goal, Lightbulb, Maximize2, MessageCircle, Minimize2, Search, Sparkles, TriangleAlert, X } from "lucide-react";
import { dateKey } from "@/lib/holidays";
import { ofKind, type Entry } from "@/lib/model";
import { formatDate } from "@/lib/i18n";
import { canSimulateHandover,titleOf,type Actions, type AgentSeed } from "./client";
import { Empty,Status } from "./ui";
import type { AgentAdvice,Source } from "@/lib/zhihu";

import {CityWeekly} from "./dual-city";
import { InsightPanel } from "./insight-panel";
import { WorkingMascot } from "./assistant-mascot";
import { useAssistantJob } from "./assistant-jobs";
import { RiskGroups,riskKey } from "./risk-groups";
import { AgentGoals, AgentSuggestion } from "./agent-control";
import { AgentBriefs } from "./agent-briefs";
type AdviceMode="fast"|"thinking"|"agent";
type AdviceResult={advice:string|null;sources:Source[];mode?:AdviceMode;agent?:AgentAdvice|null;eligible?:string[]};
export function Assistant({actions,close,available,working,visible,agentSeed,tabRequest,briefing}:{actions:Actions;close:()=>void;available:boolean;working:boolean;visible:boolean;agentSeed?:AgentSeed&{nonce:number};tabRequest?:{tab:"summary"|"agentGoals";nonce:number};briefing?:ReactNode}) {
  const {t,snapshot,act,open,locale}=actions;
  const [tab,setTab]=useState("summary");
  const [showGoals,setShowGoals]=useState(false);
  const [seenSeed,setSeenSeed]=useState<number>();
  if(agentSeed&&agentSeed.nonce!==seenSeed){setSeenSeed(agentSeed.nonce);setTab("agentGoals");setShowGoals(true);}
  const [seenTab,setSeenTab]=useState<number>();
  if(tabRequest&&tabRequest.nonce!==seenTab){
    setSeenTab(tabRequest.nonce);setTab(tabRequest.tab);
    if(tabRequest.tab==="agentGoals")setShowGoals(true);
  }
  const [expanded,setExpanded]=useState(false);
  const [sheetTall,setSheetTall]=useState(false);
  const [closing,setClosing]=useState(false);
  const closeTimer=useRef<number|undefined>(undefined);
  const sheet=useRef<HTMLElement>(null);
  const body=useRef<HTMLDivElement>(null);
  const swipe=useRef<{id:number;y:number;height:number}|null>(null);
  function clearDrag() {
    const panel=sheet.current;
    swipe.current=null;
    panel?.removeAttribute("data-dragging");
    panel?.style.removeProperty("--sheet-drag-height");
  }
  function finishClose() {
    window.clearTimeout(closeTimer.current);
    closeTimer.current=undefined;
    setClosing(false);
    setSheetTall(false);
    clearDrag();
    close();
  }
  function dismissPanel() {
    if(closing)return;
    if(window.matchMedia("(prefers-reduced-motion:reduce)").matches){finishClose();return;}
    setClosing(true);
    closeTimer.current=window.setTimeout(finishClose,240);
  }
  useEffect(()=>()=>window.clearTimeout(closeTimer.current),[]);
  function startSwipe(event:PointerEvent<HTMLButtonElement>) {
    if(event.button!==0||!event.isPrimary||!sheet.current)return;
    swipe.current={id:event.pointerId,y:event.clientY,height:sheet.current.getBoundingClientRect().height};
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function moveSwipe(event:PointerEvent<HTMLButtonElement>) {
    const gesture=swipe.current,panel=sheet.current;
    if(!panel||gesture?.id!==event.pointerId)return;
    const distance=event.clientY-gesture.y;
    if(Math.abs(distance)<5&&!panel.hasAttribute("data-dragging"))return;
    panel.setAttribute("data-dragging","");
    panel.style.setProperty("--sheet-drag-height",Math.max(112,gesture.height-distance)+"px");
  }
  function endSwipe(event:PointerEvent<HTMLButtonElement>) {
    const gesture=swipe.current;
    if(gesture?.id!==event.pointerId)return;
    const distance=event.clientY-gesture.y;
    if(distance>(sheetTall?gesture.height*.52:96)){
      swipe.current=null;
      sheet.current?.removeAttribute("data-dragging");
      dismissPanel();
      return;
    }
    if(Math.abs(distance)<5)setSheetTall(value=>!value);
    else if(distance<-48)setSheetTall(true);
    else if(distance>48)setSheetTall(false);
    clearDrag();
  }
  const [query,setQuery]=useState(""),[consent,setConsent]=useState(false),[mode,setMode]=useState<AdviceMode>("fast");
  const [riskTarget,setRiskTarget]=useState("");
  const [insightTarget,setInsightTarget]=useState("");
  const [historyId,setHistoryId]=useState("");
  const {job,start}=useAssistantJob(actions,"conversation");
  const busy=job.pending;
  const error=job.error??"";
  const history=ofKind(snapshot.rows,"insight").sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
  const selected=history.find(item=>item.id===historyId);
  const live=job.result as {answer:AdviceResult;query:string;target:string;rag:boolean}|undefined;
  const logged=selected?.data.goal==="conversation"?selected.data:undefined;
  const answer=logged?logged.result as AdviceResult:live?.answer;
  const asked=logged?String(logged.query):live?.query;
  const publicKnowledge=logged?logged.rag===true:live?.rag;
  const activeTarget=logged?logged.target:live?.target;
  const dismiss=useRef<HTMLButtonElement>(null);
  useEffect(()=>{if(visible)dismiss.current?.focus({preventScroll:true});},[visible]);
  useEffect(()=>{body.current?.scrollTo({top:0});},[tab]);
  function ask(operation:"advice"|"search",rag=false) {
    if(!available||!consent||busy||!query.trim())return;
    setHistoryId("");
    start(async()=>({answer:await act(operation,{query,consent,locale,rag,mode,target:riskTarget||undefined}) as AdviceResult,
      query,target:riskTarget,rag}));
  }
  const rows=snapshot.rows;
  const canSimulate=(row:Entry<"handover">)=>canSimulateHandover(actions,row);
  const targetHandover=ofKind(rows,"handover").find(row=>row.id===activeTarget);
  const insightRow=rows.find(row=>row.id===insightTarget);
  const radar=ofKind(rows,"handover").filter(row=>row.data.expected&&dateKey(Date.parse(row.data.expected))===dateKey(snapshot.now)&&
    snapshot.risks.some(risk=>risk.id===row.id)).slice(0,3);
  const eligible=answer?.eligible??[];
  const stage=(candidateType?:string)=>{
    if(!targetHandover||!canSimulate(targetHandover))return;
    close();
    actions.simulate(targetHandover,{origin:"ai",candidateType});
  };
  const number=(value:number)=>new Intl.NumberFormat(locale,{maximumFractionDigits:2}).format(value);
  return <aside ref={sheet} hidden={!visible} className={"assistant "+(expanded?"assistant-expanded":"")} aria-label={t("AI")} data-sheet-tall={sheetTall||undefined} data-closing={closing||undefined} inert={closing}
    onAnimationEnd={event=>{if(event.target===event.currentTarget&&["drawer-out","assistant-sheet-out"].includes(event.animationName))finishClose();}}
    onKeyDown={event=>{if(event.key==="Escape")dismissPanel();}}>
    <button className="assistant-grab" type="button" aria-label={t(sheetTall?"restoreAssistant":"expandAssistant")} aria-expanded={sheetTall}
      onPointerDown={startSwipe} onPointerMove={moveSwipe} onPointerUp={endSwipe}
      onLostPointerCapture={event=>{if(swipe.current?.id===event.pointerId)clearDrag();}}
      onClick={event=>{if(event.detail===0)setSheetTall(value=>!value);}}><span aria-hidden/></button>
    <div className="assistant-heading"><span className="assistant-icon">{working?<WorkingMascot/>:<IdleMascot/>}</span><h2 aria-label={t("AI")}>{t("AI")}</h2><button className="icon ai-expand" type="button" aria-label={t(expanded?"restoreAssistant":"expandAssistant")} onClick={()=>setExpanded(value=>!value)}>{expanded?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button><button ref={dismiss} className="icon" onClick={dismissPanel} aria-label={t("closeAI")}><X size={19}/></button></div>
    <div className="assistant-tabs agent-assistant-tabs" aria-label={t("AI")}>{([["summary",CalendarDays],["conversation",MessageCircle],["suggestions",Lightbulb],["agentGoals",Goal]] as const).map(([key,Icon])=><button type="button" key={key} aria-pressed={tab===key} onClick={()=>{setTab(key);if(key==="agentGoals")setShowGoals(true);}}><Icon size={15}/>{t(key)}</button>)}</div>
    <div ref={body} className="assistant-body">
    {showGoals&&<div hidden={tab!=="agentGoals"}><AgentGoals key={agentSeed?.nonce??0} actions={actions} active={visible&&tab==="agentGoals"} seed={agentSeed} knowledgeAvailable={available}/></div>}
    {tab==="summary"&&visible&&(briefing??<AgentBriefs actions={actions}/>)}
    {tab==="suggestions"&&<section className="assistant-section stack">
      <CityWeekly actions={actions}/>
      {visible&&<AgentSuggestion actions={actions}/>}

      {radar.length>0&&<section className="stack insight-radar"><h3>{t("insightRadar")}</h3>
        {radar.map(row=><button type="button" key={row.id} className="secondary" onClick={()=>setInsightTarget(row.id)}>
          {titleOf(row,t)} · {t(riskKey(snapshot.risks.find(risk=>risk.id===row.id)!.code))}
        </button>)}
      </section>}
      {insightRow&&<InsightPanel key={insightRow.id} row={insightRow} actions={actions} available={available} closeAssistant={close}/>}
      {snapshot.risks.length?<RiskGroups t={t} items={snapshot.risks.map((risk,index)=>({...risk,key:risk.id+index}))} render={risk=>{
        const row=rows.find(item=>item.id===risk.id);
        return row&&<li key={risk.key}><button onClick={()=>open(row)}><span className="risk-icon"><TriangleAlert size={17}/></span><span><strong>{titleOf(row,t)}</strong><small>{t(riskKey(risk.code))}
          {risk.available!==undefined&&risk.required!==undefined?" · "+number(risk.available)+" / "+number(risk.required)+" h":""}</small>
          {risk.available!==undefined&&risk.required!==undefined&&risk.required>risk.available&&<small>{t("hoursShort")} {number(risk.required-risk.available)} h</small>}</span><ArrowUpRight size={14}/></button>
          {["handover","event","task"].includes(row.kind)&&<button type="button" className="plain insight-risk-action" onClick={()=>{
            setInsightTarget(row.id);
            requestAnimationFrame(()=>document.querySelector(".assistant .insight-panel")?.scrollIntoView({block:"start"}));
          }}><Sparkles size={15}/>{t("insightOpenAdvice")}</button>}</li>;
      }}/>:<Empty text={t("aiQuiet")}/>}
    </section>}
    {tab==="conversation"&&<section className="assistant-section stack">
      {history.length>0&&<details className="insight-section">
        <summary>{t("assistantHistory")} <span>{history.length}</span></summary>
        <ul className="assistant-history">{history.map(item=>{
          const linked=rows.find(row=>row.id===item.data.target);
          const project=rows.find(row=>row.id===item.project_id);
          return <li key={item.id}><button className="plain" type="button" aria-pressed={historyId===item.id} onClick={()=>setHistoryId(item.id)}>
            <strong>{linked?titleOf(linked,t):String(item.data.query??t("insightTitle"))}</strong>
            <small>{project?titleOf(project,t)+" · ":""}{formatDate(item.created_at,locale,{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"})}</small>
          </button></li>;
        })}</ul>
      </details>}
      {selected&&selected.data.goal!=="conversation"&&(()=>{
        const linked=rows.find(row=>row.id===selected.data.target);
        return linked&&<InsightPanel row={linked} actions={actions} available={available} closeAssistant={close}
          saved={{...selected.data,id:selected.id} as unknown as import("@/lib/insight").InsightResult}/>;
      })()}
      {(!selected||logged)&&asked&&<p className="chat-question">{asked}</p>}
      <Status error={error} status={busy?"insightInBackground":""} t={t}/>
      {!available&&!error&&<p className="muted">{t("aiUnavailable")}</p>}
      {(!selected||logged)&&answer&&<div className="stack ai-answer">
        {answer.advice&&<span className="pill ai-label">AI</span>}
        {answer.agent?<div className="stack agent-result">
          <section><h3>{t("agentSummary")}</h3><p>{answer.agent.summary}</p></section>
          {answer.agent.options.length>0&&<section className="stack"><h3>{t("agentOptions")}</h3>
            {answer.agent.options.map((option,index)=><article className="agent-option" key={index}>
              <h4>{option.title}</h4><p>{option.action}</p>
              {targetHandover&&canSimulate(targetHandover)&&option.candidateType&&eligible.includes(option.candidateType)&&
                <button className="secondary" onClick={()=>stage(option.candidateType??undefined)}>{t("stageAgentOption")}</button>}
            </article>)}</section>}
          {answer.agent.checks.length>0&&<section><h3>{t("agentChecks")}</h3><ul>{answer.agent.checks.map((check,index)=><li key={index}>{check}</li>)}</ul></section>}
          <section><h3>{t("agentNext")}</h3><p>{answer.agent.nextStep}</p></section>
        </div>:answer.advice&&<p className="preserve-lines">{answer.advice}</p>}
        {answer.mode==="agent"&&targetHandover&&canSimulate(targetHandover)&&
          !answer.agent?.options.some(option=>option.candidateType&&eligible.includes(option.candidateType))&&
          (eligible.length>0?<section className="stack"><h3>{t("comparePlanCandidates")}</h3>
            {eligible.map(type=><button className="secondary" key={type} onClick={()=>stage(type)}>{t(type)} · {t("stageAgentOption")}</button>)}
          </section>:<button className="secondary" onClick={()=>stage()}>{t("viewScheduleOptions")}</button>)}
        {answer.sources.length?<details key={asked+String(publicKnowledge)+answer.mode} className="ai-sources">
          <summary>{t(publicKnowledge?"rag":"community")} <span>{number(answer.sources.length)}</span></summary>
          <ol>{answer.sources.map((source,index)=><li key={(source.url??source.title)+index}>{source.url?<a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>:<strong>{source.title}</strong>}<small>{source.excerpt}</small></li>)}</ol>
        </details>:<p className="muted">{t("noSources")}</p>}
      </div>}
      <form className="stack assistant-composer" onSubmit={event=>{event.preventDefault();void ask("advice");}}>
        <label>{t("aiInput")}<textarea rows={3} value={query} onChange={event=>setQuery(event.target.value)} maxLength={500} required/></label>
        <label className="checkbox"><input type="checkbox" checked={consent} onChange={event=>setConsent(event.target.checked)}/>{t("consent")}</label>
        <label>{t("assistantRelatedTask")}<select value={riskTarget} onChange={event=>setRiskTarget(event.target.value)}>
          <option value="">{t("assistantGeneral")}</option>{rows.filter(item=>["event","task","handover"].includes(item.kind)&&item.source!=="busy").map(item=><option key={item.id} value={item.id}>{titleOf(item,t)}</option>)}
        </select></label>
        <label>{t("adviceMode")}<select value={mode} onChange={event=>setMode(event.target.value as AdviceMode)} disabled={busy}>
          <option value="fast">{t("fastMode")}</option><option value="thinking">{t("deep")}</option><option value="agent">{t("agentMode")}</option>
        </select></label>
        <div className="button-group">
          <button className="primary" disabled={!available||!consent||!query.trim()||busy}><Sparkles size={16}/>{t("ask")}</button>
          <button className="secondary" type="button" disabled={!available||!consent||!query.trim()||busy} onClick={()=>void ask("search")}><Search size={16}/>{t("searchZhihu")}</button>
          <button className="ghost" type="button" disabled={!available||!consent||!query.trim()||busy} onClick={()=>void ask("search",true)}><BookOpen size={16}/>{t("rag")}</button>
        </div>
      </form>
    </section>}
    </div>
  </aside>;
}

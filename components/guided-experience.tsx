"use client";

import {useEffect,useRef,useState,type Dispatch,type SetStateAction} from "react";
import Link from "next/link";
import {ArrowRight,Check,Pause,Play,RotateCcw} from "lucide-react";
import {translate,type Locale} from "@/lib/i18n";
import {ofKind} from "@/lib/model";
import type {GuidedState} from "@/lib/guided-experience";
import {api,errorCode,type Actions} from "./client";
import {Brand,Language,Notice,Status} from "./ui";
import {SandboxPreview} from "./sandbox-preview";

export function GuidedWelcome({locale,change,free,start,guestEntrance=false}:{locale:Locale;change:(locale:Locale)=>void;free:boolean;guestEntrance?:boolean;
  start:(reset?:boolean,free?:boolean)=>Promise<void>}) {
  const t=translate(locale);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  async function begin(explore:boolean){
    setBusy(true);setError("");
    try {await start(false,explore);}
    catch(error){setError(errorCode(error));}
    finally{setBusy(false);}
  }
  return <main className="guide-entry">
    <header><Brand/><Language t={t} locale={locale} change={change}/></header>
    <section className="guide-intro">
      <small>{t("guidedLabel")} · Nova Studio</small>
      <h1>{t("guidedTitle")}</h1>
      <p>{t("guidedIntro")}</p>
      <div className="guide-route" aria-hidden="true"><span>{t("SZ")}</span><i/><ArrowRight size={20}/><i/><span>{t("HK")}</span></div>
      <Status error={error} status={busy?"loading":""} t={t}/>
      <div className="button-group">
        <button className="primary" disabled={busy} onClick={()=>void begin(free)}>{t(guestEntrance?"guestSignIn":free?"guidedExplore":"guidedStart")}<ArrowRight size={16}/></button>
        {guestEntrance?<Link className="button secondary" href="/">{t("signIn")}</Link>:
          !free&&<button className="secondary" disabled={busy} onClick={()=>void begin(true)}>{t("guidedExplore")}</button>}
      </div>
    </section>
  </main>;
}

const steps=["guidedSense","guidedDelegate","guidedCompare","guidedDiscuss","guidedLearn"] as const;
const cues=["guidedCue1","guidedCue2","guidedCue3","guidedCue4","guidedCue5"] as const;
export function GuidedPanel({visit,setVisit,actions,switchExplore,reset,available,refresh}:{
  visit:GuidedState;setVisit:Dispatch<SetStateAction<GuidedState|undefined>>;actions:Actions;switchExplore:(next:boolean)=>void;
  reset:()=>Promise<void>;available:boolean;refresh:()=>Promise<void>;
}) {
  const {t,snapshot}=actions;
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const [choice,setChoice]=useState(""),[paused,setPaused]=useState(false);
  const [folded,setFolded]=useState(false);
  const [research,setResearch]=useState(available);
  const heading=useRef<HTMLHeadingElement>(null);
  const target=ofKind(snapshot.rows,"handover").find(row=>row.id===visit.target);
  const suggested=visit.step===2?visit.advice?.find(step=>step.candidate&&step.sources.length)?.candidate:undefined;
  const plan=visit.options.find(option=>option.type===(choice||suggested))??visit.options[0];
  const proposal=ofKind(snapshot.rows,"proposal").find(row=>row.id===visit.proposal);
  useEffect(()=>{
    let active=true;
    async function update(){
      const next=await api<GuidedState>("experience/progress");
      if(active)setVisit(previous=>!previous||next.step>=previous.step?next:previous);
    }
    void update().catch(()=>{});
    const timer=busy?setInterval(()=>void update().catch(()=>{}),1500):undefined;
    return ()=>{active=false;if(timer)clearInterval(timer);};
  },[busy,setVisit]);

  async function perform(action:string,extra:Record<string,unknown>={}){
    setBusy(true);setError("");
    try {
      const next=await api<GuidedState>("experience/progress",{action,...extra});
      setVisit(next);setChoice("");
      await refresh();
      if(next.step!==visit.step)requestAnimationFrame(()=>{
        heading.current?.closest(".guide-panel")?.scrollTo(0,0);
        heading.current?.focus({preventScroll:true});
      });
      return true;
    } catch(error){setError(errorCode(error));return false;}
    finally{setBusy(false);}
  }
  async function restart(){
    setError("");setBusy(true);
    try {await reset();}
    catch(error){setError(errorCode(error));}
    finally{setBusy(false);}
  }
  const button=(action:string,label:string,params?:Record<string,unknown>)=>
    <button className="primary" disabled={busy} onClick={()=>void perform(action,params)}>{t(label)}<ArrowRight size={16}/></button>;

  if(folded)return <button className="secondary guide-folded" onClick={()=>setFolded(false)}><Play size={14}/>{t("novaStartGuide")} · {Math.min(5,visit.step+1)}/5</button>;
  return <section className="surface guide-panel" data-step={visit.step} aria-labelledby="guide-stage">
    <header className="guide-header"><strong>{t("novaStartGuide")}</strong><button type="button" className="plain" disabled={busy} onClick={()=>setFolded(true)}>{t("fillFold")}</button>
      <div className="guide-tools">
        <button className="plain" type="button" disabled={busy} onClick={()=>switchExplore(true)}>{t("guidedExplore")}</button>
        <button className="plain" type="button" disabled={busy} onClick={()=>void restart()}><RotateCcw size={14}/>{t("guidedReset")}</button>
      </div>
    </header>
    <Status error={error} status={busy?"working":""} t={t}/>
    {visit.step<5&&<>
      <ol className="guide-progress" aria-label={t("guidedTrail")}>{steps.map((step,index)=><li key={step} aria-current={index===visit.step?"step":undefined} data-done={index<visit.step}>{index<visit.step?<Check size={15}/>:<span>{index+1}</span>}<span>{t(step)}</span></li>)}</ol>
      <div className="guide-heading"><h1 id="guide-stage" ref={heading} tabIndex={-1}>{t(steps[visit.step])}</h1>
        <button className="plain" type="button" disabled={busy} onClick={()=>setPaused(!paused)}>{paused?<Play size={15}/>:<Pause size={15}/>} {t(paused?"guidedResume":"agentPause")}</button></div>
      {!paused&&<>
        <p className="guide-cue">{t(cues[visit.step])}</p>
        {visit.step===0&&<>
          {visit.risk&&<dl className="guide-readout"><div data-risk="true"><dt>{t("guidedReviewHours")}</dt><dd>{visit.risk.available??"—"} / {visit.risk.required??"—"} h</dd></div></dl>}
          {target&&<button type="button" className="plain guide-link" onClick={()=>actions.open(target)}>{target.data.title}<ArrowRight size={15}/></button>}
          {button("inspect","guidedInspect")}
        </>}
        {visit.step===1&&<>
          <blockquote className="guide-report" lang="yue-Hant">宣傳片未趕得切，聽朝先有 final cut。Please keep the Hong Kong review on track and avoid another cross-border trip.</blockquote>
          {available&&<label className="checkbox"><input type="checkbox" checked={research} onChange={event=>setResearch(event.target.checked)}/>{t("agentResearchConsent")}</label>}
          {visit.run&&<small role="status">{t("agent_"+visit.run.status)} · {visit.run.state.steps?.length??0} {t("guidedToolSteps")}</small>}
          {button("analyse","guidedTake",{research})}
        </>}
        {(visit.step===2||visit.step===3)&&target&&<>
          {visit.step===3&&<Notice>{t("guidedReviewer")}</Notice>}
          {visit.step===2&&visit.insightCalls>0&&!visit.advice?.length&&<small className="muted">{t("guidedAdviceUnavailable")}</small>}
          {visit.step===2&&visit.advice?.some(step=>step.action==="askReviewTime"&&step.sources.length)&&
            <Notice>{t("guidedKnowledgeAction")}</Notice>}
          <SandboxPreview row={target} actions={actions} candidates={visit.options} plan={plan} setCandidate={setChoice}
            back={()=>actions.open(target)} error="" busy={busy}
            analysis={visit.knowledge?.sources.length?<details className="agent-disclosure">
              <summary>{t("guidedSources")} · {visit.knowledge.sources.length}
                {visit.knowledge.cached&&<small> · {t("guidedCached")}</small>}</summary>
              <ul>{visit.knowledge.sources.map((source,index)=><li key={index}>{source.url?<a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>:source.title}</li>)}</ul>
            </details>:visit.run?.config.research?<Notice>{t("guidedNoSources")}</Notice>:undefined}
            emptyAction={!visit.options.length?<button className="secondary" type="button" onClick={()=>switchExplore(true)}>{t("guidedExplore")}</button>:undefined}
            footer={plan&&(visit.step===2?button("choose","guidedChoose",{preview:plan.preview}):button("apply","guidedApply",{preview:plan.preview}))}/>
        </>}
        {visit.step===4&&<>
          {proposal&&target&&<button className="plain guide-link" onClick={()=>actions.open(proposal)}>{target.data.title}<ArrowRight size={15}/></button>}
          {button("learn","guidedSaveLearning")}
        </>}
      </>}
    </>}
    {visit.step===5&&<div className="guide-heading"><h1 id="guide-stage" ref={heading} tabIndex={-1}>{t("guidedComplete")}</h1><Check size={22} aria-hidden/></div>}
  </section>;
}

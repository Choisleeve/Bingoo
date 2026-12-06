"use client";

import {useEffect,useRef,useState} from "react";
import {ArrowUpRight,CalendarDays,Check,RefreshCw,TriangleAlert} from "lucide-react";
import type {AgentBrief,AgentBriefFeed} from "@/lib/agent-contract";
import {formatDate} from "@/lib/i18n";
import {api,errorCode,titleOf,type Actions} from "./client";
import {riskKey} from "./risk-groups";
import {Empty,Status} from "./ui";

const briefId=(brief:AgentBrief)=>brief.day+"/"+brief.phase;

export function AgentBriefs({actions}:{actions:Actions}) {
  const {t,locale,snapshot}=actions;
  const [feed,setFeed]=useState<AgentBriefFeed>();
  const [selected,setSelected]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const request=useRef(0);
  const endpoint="workspace/"+snapshot.space.id+"/agentBriefs";
  useEffect(()=>{
    let active=true,running=false;
    async function load(){
      if(running||document.hidden)return;
      running=true;
      const sequence=++request.current;
      try{
        const next=await api<AgentBriefFeed>(endpoint,{});
        if(active&&sequence===request.current){setFeed(next);setError("");}
      }catch(error){if(active&&sequence===request.current)setError(errorCode(error));}
      finally{running=false;}
    }
    void load();
    const timer=setInterval(()=>void load(),60_000);
    const onVisibility=()=>void load();
    document.addEventListener("visibilitychange",onVisibility);
    return ()=>{active=false;clearInterval(timer);document.removeEventListener("visibilitychange",onVisibility);};
  },[endpoint,snapshot.space.revision]);
  async function reload(refresh:boolean){
    const sequence=++request.current;
    setBusy(true);setError("");
    try{
      const next=await api<AgentBriefFeed>(endpoint,{refresh});
      if(sequence===request.current){setFeed(next);setSelected("");}
    }catch(error){if(sequence===request.current)setError(errorCode(error));}
    finally{setBusy(false);}
  }
  const briefs=[...feed?.briefs??[]];
  if(feed?.preview)briefs.unshift(feed.preview);
  const current=briefs.find(brief=>briefId(brief)===selected)??briefs[0];
  const date=(day:string)=>formatDate(day+"T12:00:00+08:00",locale,{month:"long",day:"numeric",weekday:"long"});
  const title=(brief:AgentBrief)=>brief===feed?.preview?t("briefLive"):t(brief.phase==="morning"?"agentMorning":"agentEvening");
  return <section className="assistant-section stack agent-briefs" aria-label={t("summary")}>
    {!current&&<Status error={error} status={!error?"loading":""} t={t}/>}
    {current&&<>
      <div className="brief-heading">
        <div><h3>{title(current)}</h3><small>{date(current.day)}</small></div>
        <button type="button" className="icon" aria-label={t("briefRefresh")} title={t("briefRefresh")} disabled={busy} onClick={()=>void reload(true)}><RefreshCw size={16}/></button>
      </div>
      {briefs.length>1&&<select aria-label={t("briefHistory")} value={briefId(current)} onChange={event=>setSelected(event.target.value)}>
        {briefs.map(brief=><option key={briefId(brief)} value={briefId(brief)}>{date(brief.day)} · {title(brief)}</option>)}
      </select>}
      <Status error={error} status={busy?"requestPending":""} t={t}/>
      <Brief brief={current} actions={actions} today={current.day===feed?.today}/>
      {current.generatedAt&&<small className="brief-generated">{t("briefGenerated").replace("{time}",
        formatDate(current.generatedAt,locale,{hour:"2-digit",minute:"2-digit",hourCycle:"h23"}))}</small>}
    </>}
    {!current&&error&&<button className="secondary" type="button" disabled={busy} onClick={()=>void reload(false)}>{t("tryAgain")}</button>}
  </section>;
}

function Brief({brief,actions,today}:{brief:AgentBrief;actions:Actions;today:boolean}) {
  const {t,locale,snapshot,open}=actions;
  const rows=new Map(snapshot.rows.map(row=>[row.id,row]));
  const office={flexible:"officeFlexible",remote:"officeRemote",rest:"officeRest"}[brief.base]??brief.base;
  const clock=(value:number)=>formatDate(value,locale,{hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  const format=new Intl.NumberFormat(locale,{maximumFractionDigits:2});
  const risks=brief.riskItems??(today?snapshot.risks.filter(item=>[...brief.focus,...brief.agenda].includes(item.id)):[]);
  const riskById=new Map(risks.map(item=>[item.id,item]));
  const handled=new Set<string>();
  function entries(ids:string[],title:string,icon:React.ReactNode){
    const entries=ids.flatMap(id=>{
      const row=rows.get(id);
      if(!row||handled.has(id))return [];
      handled.add(id);return [row];
    });
    if(!entries.length)return null;
    return <section className="brief-items">
      <h4>{icon}{t(title)}</h4>
      <ul className="assistant-list">{entries.map(row=>{
        const risk=riskById.get(row.id);
        const data=row.data as {target?:string;start?:string;due?:string};
        const subject=data.target?rows.get(data.target)??row:row;
        const time=data.start??data.due;
        return <li key={row.id}><button type="button" onClick={()=>open(row)}>
          <span><strong>{titleOf(subject,t)}</strong>
            {risk?<small>{t(riskKey(risk.code))}{risk.available!==undefined&&risk.required!==undefined?
              " · "+format.format(risk.available)+" / "+format.format(risk.required)+" h":""}</small>:
              time?<small>{clock(Date.parse(time))}</small>:null}
          </span><ArrowUpRight size={15}/>
        </button></li>;
      })}</ul>
    </section>;
  }
  const riskGroup=entries([...riskById.keys()],"riskBrief",<TriangleAlert size={16}/>);
  const agendaGroup=entries(brief.agenda,"summaryFocus",<CalendarDays size={16}/>);
  const workGroup=entries(brief.focus,"briefDue",<Check size={16}/>);
  const decisionGroup=entries([...brief.decisions,...brief.followups??[]],"inboxFocus",<Check size={16}/>);
  const completed=entries(brief.done,"briefCompleted",<Check size={16}/>);
  const changed=entries(brief.differences??[],"briefChanges",<CalendarDays size={16}/>);
  return <>
    {(office!=="unset"||brief.joint.length>0)&&<div className="brief-readout">
      {office!=="unset"&&<div><small>{t("agentOfficeBase")}</small><strong>{t(office)}</strong></div>}
      {brief.joint.length>0&&<div><small>{t("agentOwnWindow")}</small><strong>{brief.joint.slice(0,2).map(([start,end])=>clock(start)+"–"+clock(end)).join(" · ")}</strong></div>}
    </div>}
    {riskGroup}{decisionGroup}{agendaGroup}{workGroup}{completed}{changed}
    {!handled.size&&<Empty text={t("aiQuiet")}/>}
    {!!brief.knowledge?.sources.length&&<details className="agent-disclosure"><summary>{t("agentSources")} ({brief.knowledge.sources.length})</summary>
      <ul>{brief.knowledge.sources.map((source,index)=><li key={index}>{source.url?<a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>:source.title}</li>)}</ul>
    </details>}
  </>;
}

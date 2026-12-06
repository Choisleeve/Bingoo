"use client";

import {CalendarDays,ChevronLeft,ChevronRight,Play,RotateCcw,Sparkles} from "lucide-react";
import type {GuidedState} from "@/lib/guided-experience";
import {at,dateKey,DAY} from "@/lib/holidays";
import {formatDate} from "@/lib/i18n";
import {novaDay,novaEnd,novaPhases,novaStart,type NovaPhase} from "@/lib/nova-days";
import {CityWeekly} from "./dual-city";
import {riskKey} from "./risk-groups";
import {Status} from "./ui";
import {titleOf,type Actions} from "./client";

type DateControl={visit:GuidedState;actions:Actions;busy:boolean;error:string;change:(day:string,phase:NovaPhase)=>void};

export function NovaToolbar({visit,actions,busy,error,change,reset,guide}:DateControl&{reset:()=>void;guide:()=>void}) {
  const {locale,t}=actions;
  const {date,phase}=visit;
  const dateLabel=(day:string)=>formatDate(at(day,"12:00"),locale,{month:"short",day:"numeric"});
  const offset=(days:number)=>change(dateKey(at(date)+days*DAY),phase);
  return <section className="nova-experience" aria-label={t("guidedFreeLabel")}>
    <div className="nova-toolbar">
      <div className="nova-date-group">
        <button className="icon" type="button" disabled={busy||date<=novaStart} onClick={()=>offset(-1)} aria-label={t("novaPrevious")}><ChevronLeft size={17}/></button>
        <label className="nova-date"><CalendarDays size={16} aria-hidden/>
          <select aria-label={t("novaDate")} value={date} disabled={busy} onChange={event=>change(event.target.value,phase)}>
            {Array.from({length:15},(_,index)=>novaDay(index+6)).map(day=><option key={day} value={day}>{dateLabel(day)}</option>)}
          </select>
        </label>
        <button className="icon" type="button" disabled={busy||date>=novaEnd} onClick={()=>offset(1)} aria-label={t("novaNext")}><ChevronRight size={17}/></button>
      </div>
      <select aria-label={t("novaKeyDates")} disabled={busy} value="" onChange={event=>{if(event.target.value)change(event.target.value,"morning");}}>
        <option value="">{t("novaKeyDates")}</option>
        {[6,10,16,17,20].map(day=><option key={day} value={novaDay(day)}>{dateLabel(novaDay(day))} · {t("novaDay"+day)}</option>)}
      </select>
      <div className="nova-toolbar-actions">
        <button className="plain" type="button" disabled={busy||date===novaStart&&phase==="morning"} onClick={()=>change(novaStart,"morning")}>{t("novaOrigin")}</button>
        <button className="plain" type="button" disabled={busy} onClick={reset}><RotateCcw size={15}/>{t("guidedReset")}</button>
        <button className="secondary" type="button" disabled={busy} onClick={guide}><Play size={15}/>{t("novaStartGuide")}</button>
      </div>
    </div>
    <Status error={error} status={busy?"loading":""} t={t}/>
  </section>;
}

export function NovaBriefing({visit,actions,busy,error,available,allowPhaseChange,change,research}:DateControl&{available:boolean;allowPhaseChange:boolean;research:()=>void}) {
  const {locale,t,snapshot,open}=actions;
  const {date,phase,brief,scenario,dailyKnowledge}=visit;
  const dayNumber=Number(date.slice(-2));
  const weekend=scenario?.city==="rest";
  const dateLabel=(day:string)=>formatDate(at(day,"12:00"),locale,{month:"short",day:"numeric",weekday:"short"});
  const time=(value:number|string)=>formatDate(value,locale,{hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  const rows=new Map(snapshot.rows.map(row=>[row.id,row]));
  const risks=[...new Map((brief?.riskItems??[]).map(risk=>[risk.id,risk])).values()];
  const agenda=brief?.agenda??[];
  const groups=phase==="evening"?[
    [t("briefCompleted"),brief?.done??[]],[t("novaUnfinished"),brief?.focus??[]],[t("briefChanges"),brief?.differences??[]],
  ]:phase==="daytime"?[[t("briefChanges"),brief?.differences??[]],[t("inboxFocus"),[...brief?.decisions??[],...brief?.followups??[]]]]:
    [[t("summaryFocus"),agenda],[t("inboxFocus"),[...brief?.decisions??[],...brief?.followups??[]]]];
  const actionsFor=(ids:string[])=>ids.flatMap(id=>{
    const row=rows.get(id);
    if(!row)return [];
    const fields=row.data as {start?:string;end?:string;target?:string};
    const subject=fields.target?rows.get(fields.target)??row:row;
    const travel=(row.data as {mode?:string;city?:string}).mode==="hybrid"&&(row.data as {city?:string}).city==="both";
    return [<li key={id}><button type="button" className="plain" onClick={()=>open(row)}>
      {fields.start&&<small>{time(fields.start)}{fields.end?"–"+time(fields.end):""}</small>}
      <span>{titleOf(subject,t)}</span>{travel&&<span className="pill">{t("novaTravel")}</span>}
    </button></li>];
  });
  const phases={morning:"agentMorning",daytime:"novaDaytime",evening:"agentEvening"} as const;
  const office=scenario?.city==="rest"?"officeRest":scenario?.city==="remote"?"officeRemote":scenario?.city;
  if(!brief||!scenario)return <Status error={error} status={busy?"loading":""} t={t}/>;
  return <section className="assistant-section nova-brief" aria-label={t("summary")}>
      <Status error={error} status={busy?"loading":""} t={t}/>
      <div className="nova-brief-head">
        <div><small>{dateLabel(date)}{office?" · "+t(office):""}</small><h2>{t(phases[phase])}</h2></div>
        {allowPhaseChange&&<div className="segmented" aria-label={t("novaPhase")}>
          {novaPhases.map(value=><button type="button" key={value} aria-pressed={value===phase} disabled={busy}
            onClick={()=>change(date,value)}>{t(value==="morning"?"novaAM":value==="daytime"?"novaMidday":"novaPM")}</button>)}
        </div>}
      </div>
      <p className="nova-goal">{scenario.goal}</p>
      <p className="muted nova-action">{scenario.action}</p>
      {!weekend&&!!brief.joint.length&&<div className="nova-window">
        <strong>{t("guidedWindow")}</strong><div>{brief.joint.map(([start,end])=><time key={start}>{time(start)}–{time(end)}</time>)}</div>
      </div>}
      <div className="nova-brief-details">
        {!!risks.length&&!weekend&&<details><summary>{t(phase==="evening"?"novaNextRisk":"riskBrief")} · {risks.length}</summary>
          <ul>{risks.flatMap((risk,index)=>{const row=rows.get(risk.id);return row?[<li key={risk.id+index}>
            <button type="button" className="plain" onClick={()=>open(row)}>{titleOf(row,t)}<small>{t(riskKey(risk.code))}</small></button>
          </li>]:[];})}</ul></details>}
        {groups.map(([title,ids])=>typeof title==="string"&&Array.isArray(ids)&&ids.length?<details key={title}><summary>{title} · {ids.length}</summary><ul>{actionsFor(ids)}</ul></details>:null)}
        {phase==="daytime"&&!!visit.activeGoals.length&&<details><summary>{t("agentGoals")}</summary>
          <ul>{visit.activeGoals.map(goal=><li key={goal.id}>{goal.goal} · {t("agent_"+goal.status)}</li>)}</ul></details>}
        {scenario.topic&&<details><summary>{t("guidedSources")}{dailyKnowledge?" · "+dailyKnowledge.sources.length:""}</summary>
          {dailyKnowledge&&<><small>{t(dailyKnowledge.cached?"guidedCached":"novaLiveKnowledge")}</small>
            {dailyKnowledge.guidance&&<p><span className="pill">AI</span> {dailyKnowledge.guidance}</p>}
            <ul>{dailyKnowledge.sources.map((source,index)=><li key={source.url??index}>{source.url?<a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>:source.title}</li>)}</ul></>}
          {!dailyKnowledge?.guidance&&available&&<button type="button" className="secondary" disabled={busy} onClick={research}><Sparkles size={15}/>{t("novaResearch")}</button>}
          {!dailyKnowledge&&!available&&<p className="muted">{t("guidedNoSources")}</p>}
        </details>}
        {(dayNumber===13||dayNumber===20)&&<CityWeekly key={date} actions={actions}/>}
      </div>
    </section>;
}

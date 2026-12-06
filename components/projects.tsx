"use client";
import { useRef, useState } from "react";
import { Plus, Pencil, FolderKanban, ArrowUpRight, BarChart3, Building2, CalendarClock, Check, LockKeyhole, TriangleAlert } from "lucide-react";
import { ofKind, type Entry } from "@/lib/model";
import { formatDate } from "@/lib/i18n";
import { canSimulateHandover, titleOf, type Actions } from "./client";
import { TimelineList } from "./records";
import { Empty } from "./ui";
import { HandoffTimeline } from "./handoff-timeline";

import { AgentProjectGoals } from "./agent-control";

export function Projects({actions,importReport,target}:{actions:Actions;importReport:()=>void;target?:string}) {
  const {t,locale,snapshot,edit}=actions;
  const projects=ofKind(snapshot.rows,"project");
  const [selected,setSelected]=useState<string|null>(target??null);
  const [all,setAll]=useState(false);
  const picker=useRef<HTMLSelectElement>(null);
  const project=projects.find(row=>row.id===selected);
  const canManage=snapshot.space.role!=="member";
  const manageProject=canManage||project?.data.lead===actions.user.id;
  const tasks=ofKind(snapshot.rows,"task").filter(row=>row.project_id===project?.id);
  const handovers=ofKind(snapshot.rows,"handover").filter(row=>row.project_id===project?.id);
  const people=ofKind(snapshot.rows,"person");
  const events=ofKind(snapshot.rows,"event").filter(row=>row.project_id===project?.id);
  const memory=ofKind(snapshot.rows,"memory").filter(row=>row.data.target===project?.id);
  const projectsShown=projects.filter(row=>all||!row.data.archived||row.id===project?.id);
  const order=(row:Entry)=>{
    const data=row.data as {start?:string;due?:string|null;expected?:string|null};
    return data.start??data.due??data.expected??"9999";
  };
  const projectSummary=(row:Entry<"project">)=>{
    const group=ofKind(snapshot.rows,"task").filter(task=>task.project_id===row.id&&task.data.milestone);
    const completed=group.filter(task=>task.data.status==="done"&&task.data.confirmed).length;
    const lead=snapshot.members.find(member=>member.id===row.data.lead);
    const flagged=snapshot.risks.some(risk=>snapshot.rows.some(item=>item.id===risk.id&&item.project_id===row.id));
    return <button type="button" key={row.id} className="project-card surface" onClick={()=>{picker.current?.focus({preventScroll:true});setSelected(row.id);}}>
      <span className="project-card-head"><FolderKanban size={19}/><ArrowUpRight size={16}/></span>
      <strong title={row.data.title}>{row.data.title}</strong>
      <small className="project-card-meta" title={lead?.name}>{lead?.name??t("unknown")} · {formatDate(row.updated_at,locale,{dateStyle:"short"})}</small>
      {group.length>0?<progress aria-label={t("actualProgress")} value={completed} max={group.length}/>:<span className="project-progress-empty" aria-hidden="true"/>}
      <span className="project-card-foot"><span>{group.length>0?t("milestone")+" "+completed+"/"+group.length:t("noMilestonesYet")}</span>{row.data.restricted&&<LockKeyhole size={14} aria-label={t("restricted")}/>}
        {flagged&&<span className="project-warning"><TriangleAlert size={14}/>{t("risk")}</span>}</span>
    </button>;
  };
  const milestones=tasks.filter(row=>row.data.milestone).sort((a,b)=>order(a).localeCompare(order(b)));
  const progressFor=(city:"SZ"|"HK")=>{
    const records=milestones.filter(row=>row.data.city===city||row.data.city==="both");
    return records.length?Math.round(records.filter(row=>row.data.status==="done"&&row.data.confirmed).length/records.length*100):null;
  };
  const shenzhen=progressFor("SZ"),hongKong=progressFor("HK");
  const cityDifference=shenzhen===null||hongKong===null?null:Math.abs(shenzhen-hongKong);
  const datesFor=(city:"SZ"|"HK")=>tasks.flatMap(row=>(row.data.city===city||row.data.city==="both")&&row.data.due?[Date.parse(row.data.due)]:[]);
  const szDates=datesFor("SZ"),hkDates=datesFor("HK");
  const dayDifference=szDates.length&&hkDates.length?Math.abs(Math.max(...szDates)-Math.max(...hkDates))/86400000:null;
  const projectRisk=handovers.find(row=>snapshot.risks.some(risk=>risk.id===row.id));
  const handoverRoles=handovers.flatMap(({data})=>(["provider","receiver"] as const).flatMap(role=>{
    const id=data[role];
    if(!id)return [];
    const person=people.find(item=>item.id===id||item.data.user===id);
    const related=tasks.find(item=>item.id===(role==="provider"?data.before:data.after));
    const city=person?.data.city;
    const name=person?.data.title??snapshot.members.find(member=>member.id===id)?.name;
    return name?[{role,name,city:city&&city!=="unknown"?city:related?.data.city}]:[];
  }));
  const downstream=(row:Entry)=>row.kind==="task"?ofKind(snapshot.rows,"task").find(item=>item.id===row.id)?.data.dependencies??[]:[];
  return <>
    <header className="page-heading projects-heading"><div><h1>{t("projects")}</h1></div>{canManage&&<div className="button-group">
      <button className="secondary project-import" onClick={importReport}>{t("workReportImport")}</button>
      <button className="primary" onClick={()=>edit({kind:"project"})}><Plus size={17}/>{t("createProject")}</button></div>}</header>
    {!projects.length?<Empty text={t("empty")}/>:<>
      <div className="button-group project-picker">
        <label>{t("selectProject")}<select ref={picker} value={project?.id??""} onChange={event=>setSelected(event.target.value)}><option value="">{t("projectOverview")}</option>{projectsShown.map(item=><option key={item.id} value={item.id}>{item.data.title}</option>)}</select></label>
        <label className="checkbox"><input type="checkbox" checked={all} onChange={event=>setAll(event.target.checked)}/>{t("allProjects")}</label>
      </div>
      {!project&&(projectsShown.length>0?<section className="project-overview"><h2>{t("projectOverview")}</h2><div className="project-cards">{projectsShown.map(projectSummary)}</div></section>:<Empty text={t("empty")}/>)}
      {project&&<div className="stack project-detail">
        <section className="surface form-panel project-summary stack">
          <div className="section-head project-summary-heading"><h2><FolderKanban size={19}/>{project.data.title}</h2>{manageProject&&<button className="secondary project-edit" onClick={()=>edit({kind:"project",row:project})}><Pencil size={16}/>{t("edit")}</button>}</div>
          <AgentProjectGoals actions={actions} project={project.id}/>
          {project.data.notes&&<p className="project-notes">{project.data.notes}</p>}
          <div className="button-group project-metadata"><span className="pill">{t("priority")} {project.data.priority}</span><span className="pill">{t(project.data.strategy==="life"?"lifeBalance":project.data.strategy)}</span>{project.data.archived&&<span className="pill">{t("archived")}</span>}</div>
        </section>
        <section className="surface form-panel stack dual-progress">
          <header className="dual-header"><h2><BarChart3 size={19}/>{t("dualProgress")}</h2></header>
          <div className="dual-layout"><div className="dual-main"><div className="city-progress">
            {(["SZ","HK"] as const).map(city=>{
              const group=tasks.filter(row=>row.data.city===city||row.data.city==="both");
              const milestones=group.filter(task=>task.data.milestone);
              const completed=milestones.filter(task=>task.data.status==="done"&&task.data.confirmed);
              const next=milestones.find(task=>!completed.includes(task));
              const first=Math.min(...events.filter(row=>row.data.city===city||row.data.city==="both").map(row=>Date.parse(row.data.start)));
              const due=Math.max(...group.flatMap(row=>row.data.due?[Date.parse(row.data.due)]:[]));
              const elapsed=Number.isFinite(first)&&Number.isFinite(due)&&due>first?Math.max(0,Math.min(100,Math.round((snapshot.now-first)/(due-first)*100))):null;
              const reports=group.filter(task=>task.data.percent!==null);
              const roles=(["provider","receiver"] as const).flatMap(role=>{
                const names=[...new Set(handoverRoles.filter(item=>item.role===role&&(item.city===city||item.city==="both")).map(item=>item.name))];
                return names.length?[{role,names}]:[];
              });
              const percent=new Intl.NumberFormat(locale,{style:"percent",maximumFractionDigits:0});
              return <article className={`city-column city-progress-${city}`} key={city}>
                <header className="city-progress-head">
                  <h3><Building2 size={18}/>{t(city)}</h3>
                  <strong>{milestones.length?percent.format(completed.length/milestones.length):t("unknown")}</strong>
                </header>
                <div className="city-meter">{milestones.length>0?<progress aria-label={t("actualProgress")} value={completed.length} max={milestones.length}/>:<span className="city-meter-empty"/>}</div>
                <dl className="city-progress-facts">
                  <div><dt>{t("actualProgress")}</dt><dd>{milestones.length?completed.length+" / "+milestones.length:t("unknown")}</dd></div>
                  <div><dt>{t("timeProgress")}</dt><dd>{elapsed===null?t("unknown"):percent.format(elapsed/100)}</dd></div>
                </dl>
                {(roles.length>0||next)&&<dl className="city-project-details">
                  {roles.map(({role,names})=><div key={role}><dt>{t(role)}</dt><dd>{names.join(locale==="en"?", ":"、")}</dd></div>)}
                  {next&&<div><dt>{t("nextProjectMilestone")}</dt><dd>{next.data.title}</dd></div>}
                </dl>}
                {reports.length>0&&<ul className="city-reports">{reports.map(row=><li key={row.id}><button className="plain" onClick={()=>actions.open(row)}>
                  <span><strong>{row.data.title}</strong><small>{formatDate(row.updated_at,locale,{dateStyle:"short",timeStyle:"short"})}</small></span>
                  <span><strong>{percent.format((row.data.percent??0)/100)}</strong><small>{t("reportedProgress")}</small></span>
                </button></li>)}</ul>}
              </article>;
            })}
          </div>
          {milestones.length>0&&<section className="milestone-track"><h3>{t("milestoneTrack")}</h3><ol>{milestones.map(item=>{
            const done=item.data.status==="done"&&item.data.confirmed;
            return <li key={item.id}><button type="button" onClick={()=>actions.open(item)}><span className={done?"milestone-node achieved":"milestone-node"}>{done&&<Check size={12}/>}</span>
              <strong>{item.data.title}</strong><small>{item.data.due?formatDate(item.data.due,locale,{month:"short",day:"numeric"}):t("unknown")}</small></button></li>;
          })}</ol></section>}
          </div>
          <aside className="progress-comparison">
            <h3><BarChart3 size={16}/>{t("progressComparison")}</h3>
            <div className="comparison-metrics">
              <div className="comparison-value"><strong>{cityDifference===null?t("unknown"):cityDifference+" pp"}</strong>
                <span>{t("cityProgressGap")}</span>{cityDifference!==null&&shenzhen!==hongKong&&<small>{t((shenzhen??0)>(hongKong??0)?"SZ":"HK")} {t("cityProgressAhead")}</small>}</div>
              <div className="comparison-value"><strong>{dayDifference===null?t("unknown"):new Intl.NumberFormat(locale,{style:"unit",unit:"day",unitDisplay:"short",maximumFractionDigits:1}).format(dayDifference)}</strong>
                <span>{t("dueGap")}</span></div>
            </div>
            {projectRisk&&<button type="button" className="comparison-risk" onClick={()=>canSimulateHandover(actions,projectRisk)?actions.simulate(projectRisk):actions.open(projectRisk)}><TriangleAlert size={16}/><span>{titleOf(projectRisk,t)}{canSimulateHandover(actions,projectRisk)&&" · "+t("viewScheduleOptions")}</span><ArrowUpRight size={14}/></button>}
          </aside>
          </div>
        </section>
        {(tasks.length>0||handovers.length>0)&&<section className="surface form-panel stack"><h2>{t("cityLanes")}</h2>
          {(["SZ","HK","both","unknown"] as const).map(city=>{
            const lane:Entry[]=[...tasks,...handovers].filter(row=>row.data.city===city).sort((a,b)=>order(a).localeCompare(order(b)));
            return lane.length>0&&<div className="city-lane" key={city}><h3><span className={`lane-dot tone-${city}`}/>{t(city)}</h3>
              <ol>{lane.map(row=><li key={row.id}><div className={`lane-item tone-${city}`}><strong>{titleOf(row,t)}</strong><small><CalendarClock size={13}/>{order(row)==="9999"?t("unknown"):formatDate(order(row),locale,{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"})}</small>
                {downstream(row).length>0&&<small>{t("dependencies")} · {downstream(row).map(id=>tasks.find(task=>task.id===id)?.data.title).filter(Boolean).join(", ")||t("unknown")}</small>}</div></li>)}</ol></div>;
          })}
        </section>}
        {handovers.length>0&&<details className="surface form-panel agent-disclosure">
          <summary>{t("handoffTimeline")}</summary>
          {handovers.slice(0,4).map(row=><details className="agent-disclosure" key={row.id}>
            <summary>{row.data.title}</summary><HandoffTimeline row={row} actions={actions}/>
          </details>)}
        </details>}
        <section className="stack">
          <div className="section-head"><h2>{t("timeline")}</h2>{manageProject&&!project.data.archived&&<div className="button-group">
            <button className="secondary" onClick={()=>edit({kind:"task",project:project.id})}><Plus size={16}/>{t("task")}</button>
            <button className="secondary" onClick={()=>edit({kind:"handover",project:project.id})}><Plus size={16}/>{t("handover")}</button></div>}</div>
          {tasks.length||handovers.length||events.length?<TimelineList colorByCity actions={actions} rows={[...tasks,...handovers,...events].sort((a,b)=>order(a).localeCompare(order(b)))}/>:<Empty text={t("empty")}/>}
        </section>
        {memory.length>0&&<section className="stack"><h2>{t("memories")}</h2><TimelineList rows={memory} actions={actions}/></section>}
      </div>}
    </>}
  </>;
}

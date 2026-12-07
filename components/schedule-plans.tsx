"use client";

import {calendarPlanSchema} from "@/lib/agent-contract";
import {portfolioPlan} from "@/lib/portfolio-contract";
import {useState} from "react";
import {ArrowUpRight,CalendarClock,Plus} from "lucide-react";
import {formatDate} from "@/lib/i18n";
import {assignedUser,ofKind,type Entry} from "@/lib/model";
import {canSimulateHandover,errorCode,scheduleItemMatchesHandover,titleOf,type Actions} from "./client";
import {PlanDiff,type ProposalData} from "./records";
import type {SandboxPlan} from "./sandbox-preview";
import {CityWindowButton} from "./dual-city";
import {Empty,Status} from "./ui";
import {PortfolioSandbox} from "./portfolio";

const filters=["all","draft","awaiting","ready","applied","closedPlans"] as const;
const closed=["rejected","reverted","superseded","planStale"];
const statusLabel:Record<string,string>={draft:"planDraftStatus",awaiting:"planAwaiting",ready:"planReady",applied:"planApplied"};
const planStatus=(row:Entry,target:Entry|undefined,rows:Entry[])=>{
  if(row.kind==="proposal"&&"planKind" in row.data&&["portfolioBatch","calendarBatch"].includes(String(row.data.planKind))) {
    const batch=portfolioPlan.safeParse(row.data), calendar=calendarPlanSchema.safeParse(row.data);
    const data=batch.success?batch.data:calendar.success?calendar.data:undefined;
    if(data)return ["draft","awaiting","ready"].includes(data.status)&&data.moves.some(move=>rows.find(item=>item.id===move.id)?.version!==move.version)?"planStale":data.status;
  }
  const plan=row.data as ProposalData;
  const linked=plan.candidate?.linked;
  if(["ready","awaiting"].includes(plan.status)&&(!target||target.version!==plan.expectedVersion||
    linked?.version!==undefined&&rows.find(item=>item.id===linked.id)?.version!==linked.version))return "planStale";
  return plan.status;
};

export function SchedulePlans({actions,openPortfolio=false}:{actions:Actions;openPortfolio?:boolean}) {
  const {snapshot,t,locale}=actions;
  const [filter,setFilter]=useState<string>("all");
  const [creating,setCreating]=useState(false);
  const [portfolio,setPortfolio]=useState(openPortfolio);
  const [project,setProject]=useState("");
  const [item,setItem]=useState("");
  const [selected,setSelected]=useState<string[]>([]);
  const [comparisons,setComparisons]=useState<{id:string;plans:SandboxPlan[]}[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const rows=snapshot.rows;
  const projects=ofKind(rows,"project");
  const handovers=ofKind(rows,"handover").filter(row=>canSimulateHandover(actions,row));
  const proposals=ofKind(rows,"proposal").map(row=>{
    const data=row.data as ProposalData;
    const target=rows.find(item=>item.id===data.target);
    return {row,data,target,status:planStatus(row,target,rows)};
  }).filter(item=>filter==="all"||(filter==="closedPlans"?closed.includes(item.status):item.status===filter))
    .sort((a,b)=>b.row.updated_at.localeCompare(a.row.updated_at));
  const projectHandovers=handovers.filter(row=>!project||row.project_id===project);
  const relatedItems=rows.filter(row=>(row.kind==="task"||row.kind==="event")&&projectHandovers.some(handover=>scheduleItemMatchesHandover(actions,row,handover)));
  const focusItem=relatedItems.find(row=>row.id===item);
  const choices=projectHandovers.filter(row=>!focusItem||scheduleItemMatchesHandover(actions,focusItem,row));
  const simulate=(row:Entry<"handover">)=>actions.simulate(row,{origin:"manual",focusItem:item||undefined});
  const name=(id:string)=>snapshot.members.find(item=>item.id===id)?.name??ofKind(rows,"person").find(item=>item.id===id)?.data.title??t("unknown");
  const memberNames=(ids:(string|undefined|null)[])=>[...new Set(ids.flatMap(id=>assignedUser(id,ofKind(rows,"person"))??[]))].map(name);
  const date=(value:string|null|undefined)=>value?formatDate(value,locale,{dateStyle:"short",timeStyle:"short"}):t("unknown");
  const datePart=(value:string)=>formatDate(value,locale,{year:"numeric",month:"short",day:"numeric"});
  const clockPart=(value:string)=>formatDate(value,locale,{hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  const number=new Intl.NumberFormat(locale,{maximumFractionDigits:2});
  async function compareSelected() {
    setBusy(true);setError("");setComparisons([]);
    try {
      const result=await Promise.all(selected.map(async id=>({id,plans:await actions.act("candidates",{target:id}) as SandboxPlan[]})));
      setComparisons(result);
    } catch(error){setError(errorCode(error));}
    finally{setBusy(false);}
  }
  return <section className="stack schedule-center">
    <header className="page-heading">
      <h1><CalendarClock size={22}/>{t("plans")}</h1>
      <div className="button-group plan-create-actions">
        <CityWindowButton actions={actions}/>
        {handovers.length>0&&<button className="primary" aria-expanded={creating} onClick={()=>setCreating(!creating)}><Plus size={17}/>{t("createPlan")}</button>}
        {projects.length>1&&snapshot.space.role!=="member"&&<button className="secondary" onClick={()=>setPortfolio(true)}>{t("portfolioTitle")}</button>}
      </div>
    </header>
    {portfolio&&<PortfolioSandbox actions={actions} close={()=>setPortfolio(false)}/>}
    {creating&&<section className="surface form-panel stack">
      <h2>{t("createPlan")}</h2>
      <label>{t("project")}<select value={project} disabled={busy} onChange={event=>{setProject(event.target.value);setItem("");setSelected([]);setComparisons([]);}}>
        <option value="">{t("allProjects")}</option>{projects.map(item=><option value={item.id} key={item.id}>{item.data.title}</option>)}
      </select></label>
      {relatedItems.length>0&&<label>{t("planRelatedItem")}<select value={item} disabled={busy} onChange={event=>{setItem(event.target.value);setSelected([]);setComparisons([]);}}>
        <option value="">{t("all")}</option>{relatedItems.map(row=><option key={row.id} value={row.id}>{t(row.kind)} · {titleOf(row,t)}</option>)}
      </select></label>}
      <fieldset className="choice-field">
        <legend>{t("handover")}</legend>
        {choices.map(row=><label key={row.id} className="checkbox">
          <input type="checkbox" checked={selected.includes(row.id)} disabled={busy} onChange={event=>{
            setSelected(event.target.checked?[...selected,row.id]:selected.filter(id=>id!==row.id));setComparisons([]);
          }}/>{row.data.title} · {projects.find(project=>project.id===row.project_id)?.data.title??t("unknown")}
        </label>)}
        {!choices.length&&<Empty text={t("empty")}/>}
      </fieldset>
      <div className="button-group">
        {selected.length===1&&<button className="primary" onClick={()=>{const row=choices.find(row=>row.id===selected[0]);if(row)simulate(row);}}>{t("simulateSchedule")}</button>}
        {selected.length>1&&<button className="primary" disabled={busy} onClick={()=>void compareSelected()}>{t("comparePlanCandidates")}</button>}
      </div>
      <Status error={error} status={busy?"requestPending":undefined} t={t}/>
      {comparisons.map(({id,plans})=>{
        const row=choices.find(row=>row.id===id);
        if(!row)return null;
        return <section className="stack plan-comparisons" key={id}>
          <h3>{row.data.title}</h3>
          <small>{[row.data.before,row.data.after].flatMap(id=>{const task=rows.find(row=>row.id===id);return task?[titleOf(task,t)]:[];}).join(" → ")}</small>
          {!plans.length&&<p>{t("noPlan")}</p>}
          {plans.map(plan=><details key={plan.type}><summary>{t(plan.type)} · {t("availableHours")} {plan.available??t("unknown")} h</summary><PlanDiff plan={plan} actions={actions}/>
            <small>{t("sandboxMembers")} · {memberNames([plan.affected,...plan.requiredUsers??[]]).join(", ")||t("unknown")}</small>
          </details>)}
          <button className="secondary" onClick={()=>simulate(row)}>{t("simulateSchedule")}</button>
        </section>;
      })}
    </section>}
    <div className="segmented inline plan-filters" aria-label={t("status")}>
      {filters.map(status=><button key={status} type="button" aria-pressed={filter===status} onClick={()=>setFilter(status)}>{t(statusLabel[status]??(status==="all"?"allPlans":status))}</button>)}
    </div>
    {!proposals.length?<Empty text={t("noSchedulePlans")}/>:<ul className="schedule-plan-cards">
      {proposals.map(({row,data,target,status})=>{
        const joint=portfolioPlan.safeParse(row.data);
        if(joint.success)return <li className="surface plan-card" key={row.id}><button className="plain plan-card-open" onClick={()=>actions.open(row)}>
          <span className="plan-card-heading"><strong>{t("portfolioTitle")}</strong><span className="pill">{t(statusLabel[status]??status)}</span></span>
          <span className="plan-card-project">{joint.data.impact.map(item=>projects.find(project=>project.id===item.project)?.data.title).filter(Boolean).join(" · ")}</span>
          <span className="plan-card-footer"><small>{date(row.updated_at)}</small><ArrowUpRight size={16}/></span>
        </button></li>;
        const batch=calendarPlanSchema.safeParse(row.data);
        if(batch.success){
          const plan=batch.data;
          const stale=["draft","awaiting","ready"].includes(plan.status)&&plan.moves.some(move=>!rows.some(event=>event.id===move.id&&event.version===move.version));
          return <li className="surface plan-card" key={row.id}><button className="plain plan-card-open" onClick={()=>actions.open(row)}>
            <span className="plan-card-heading"><strong>{t("agentCalendarPlan")}</strong><span className="pill">{t(stale?"planStale":statusLabel[status]??status)}</span></span>
            <span className="plan-card-project">{t("agentCandidateMoves")} {plan.moves.length}</span>
            <span className="plan-card-footer"><small>{date(row.updated_at)}</small><ArrowUpRight size={16}/></span>
          </button></li>;
        }
        const candidate=data.candidate;
        const affected=memberNames([candidate?.affected,...(data.requiredUsers??[data.requiredUser])]);
        const linked=rows.find(item=>item.id===candidate?.linked?.id);
        const change=candidate?.change??data.edit;
        const expectedVersion=data.expectedVersion;
        const isDraft=status==="draft";
        const approved=data.approvals?.length??0;
        const required=data.requiredUsers?.length??(data.requiredUser?1:0);
        const validation=candidate?.validated===true?"validated":candidate?.validated===false?"sandboxValidationFailed":"planCheckPending";
        return <li className="surface plan-card" key={row.id}>
          <button className="plain plan-card-open" disabled={isDraft&&!target} onClick={()=>{
            if(isDraft&&target)actions.simulate(target,{origin:data.origin??"manual",draft:row});
            else actions.open(row);
          }}>
            <span className="plan-card-heading"><strong>{target?titleOf(target,t):t("unknown")}{candidate&&" · "+t(candidate.type)}</strong>
              <span className="pill" data-plan-status={status}>{t(statusLabel[status]??status)}</span></span>
            <span className="plan-card-project">{projects.find(project=>project.id===row.project_id)?.data.title??t("unknown")} · {t(data.origin==="ai"?"planSourceAI":data.origin==="manual"?"planSourceManual":"planSourceExisting")}</span>
            {change&&<span className="plan-card-dates">
              {(["expected","windowEnd"] as const).map(field=>{
                const value=change[field];
                return <span key={field} className="plan-card-date"><small>{t(field)}</small>
                  {value?<time dateTime={value}><strong>{clockPart(value)}</strong><span>{datePart(value)}</span></time>:<strong>{t("unknown")}</strong>}
                </span>;
              })}
            </span>}
            <span className="plan-card-check" data-validation={validation}>
              <span>{t(validation)}</span>
              {candidate?.available!=null&&<strong>{number.format(candidate.available)} / {candidate.required!=null?number.format(candidate.required):"–"} h</strong>}
            </span>
            {(linked||affected.length>0||!isDraft)&&<span className="plan-card-meta">
              {linked&&<span><small>{t("dependencies")}</small><span>{titleOf(linked,t)}</span></span>}
              {affected.length>0&&<span><small>{t("sandboxMembers")}</small><span>{affected.join(", ")}</span></span>}
              {!isDraft&&<span><small>{t("pendingApprovals")}</small><span>{required||approved?`${number.format(approved)}/${number.format(required)}`:t("planNoApprovals")}</span></span>}
            </span>}
            <span className="plan-card-footer"><small>{date(row.updated_at)} · {t("planVersion")} {row.version}{isDraft&&target?.version!==expectedVersion?" · "+t("planStale"):""}</small><ArrowUpRight size={16} aria-hidden="true"/></span>
          </button>
        </li>;
      })}
    </ul>}
  </section>;
}

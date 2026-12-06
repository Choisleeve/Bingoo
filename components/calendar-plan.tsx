"use client";

import {useState} from "react";
import {ArrowRight,CalendarClock,Check} from "lucide-react";
import {calendarPlanSchema} from "@/lib/agent-contract";
import {formatDate} from "@/lib/i18n";
import type {Entry} from "@/lib/model";
import {errorCode,titleOf,type Actions} from "./client";
import {Dialog,Notice,Status} from "./ui";

export function CalendarPlanDetail({row,actions,close}:{row:Entry<"proposal">;actions:Actions;close:()=>void}) {
  const {t,locale,snapshot,user}=actions;
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const parsed=calendarPlanSchema.safeParse(row.data);
  if(!parsed.success)return <Dialog title={t("agentCalendarPlan")} t={t} close={close}><Status t={t} error="invalid"/></Dialog>;
  const plan=parsed.data,owner=row.owner===user.id;
  const reviewer=plan.requiredUsers.includes(user.id)&&!plan.approvals.some(approval=>approval.user===user.id);
  const stale=["draft","awaiting","ready"].includes(plan.status)&&plan.moves.some(move=>!snapshot.rows.some(event=>event.id===move.id&&event.version===move.version));
  const time=(value:string)=>formatDate(value,locale,{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  async function act(action:string) {
    setBusy(true);setError("");
    try{await actions.act(action==="submit"||action==="revert"?"calendarPlan":"decision",{id:row.id,version:row.version,action});}
    catch(error){setError(errorCode(error));}finally{setBusy(false);}
  }
  return <Dialog title={t("agentCalendarPlan")} t={t} close={close} wide icon={<CalendarClock size={19}/>}>
    <div className="stack calendar-plan-detail">
      <header className="section-head"><h3>{t("agentCandidateMoves")} {plan.moves.length}</h3><span className="pill">{t(stale?"planStale":plan.status)}</span></header>
      {stale&&<Notice tone="warning">{t("agentStale")}</Notice>}
      <ol className="agent-moves">
        {plan.moves.map(move=>{const event=snapshot.rows.find(item=>item.id===move.id);return <li key={move.id}>
          <strong>{event?titleOf(event,t):t("unknown")}</strong>
          <dl><div><dt>{t("agentOriginalTime")}</dt><dd>{time(move.before)} – {formatDate(move.beforeEnd,locale,{hour:"2-digit",minute:"2-digit",hourCycle:"h23"})}</dd></div>
            <ArrowRight size={17}/><div><dt>{t("agentProposedTime")}</dt><dd>{time(move.start)} – {formatDate(move.end,locale,{hour:"2-digit",minute:"2-digit",hourCycle:"h23"})}</dd></div></dl>
        </li>;})}
      </ol>
      {plan.requiredUsers.length>0&&<section className="stack"><h4>{t("pendingApprovals")}</h4>
        <ul className="agent-stage-list">{plan.requiredUsers.map(id=><li key={id}>{snapshot.members.find(member=>member.id===id)?.name??t("unknown")}
          {plan.approvals.some(item=>item.user===id)&&<Check size={16} aria-label={t("approve")}/>}</li>)}</ul>
      </section>}
      <Status t={t} error={error} status={busy?"requestPending":""}/>
      <div className="button-group">
        {owner&&plan.status==="draft"&&<button className="primary" type="button" disabled={busy||stale} onClick={()=>void act("submit")}>{t("agentRequestApproval")}</button>}
        {reviewer&&plan.status==="awaiting"&&<button className="primary" type="button" disabled={busy||stale} onClick={()=>void act("approve")}>{t("approve")}</button>}
        {(owner||reviewer)&&["awaiting","ready"].includes(plan.status)&&<button className="secondary" type="button" disabled={busy} onClick={()=>void act("reject")}>{t("reject")}</button>}
        {owner&&plan.status==="ready"&&<button className="primary" type="button" disabled={busy||stale} onClick={()=>void act("apply")}>{t("apply")}</button>}
        {owner&&plan.status==="applied"&&<button className="secondary" type="button" disabled={busy} onClick={()=>void act("revert")}>{t("undo")}</button>}
      </div>
    </div>
  </Dialog>;
}

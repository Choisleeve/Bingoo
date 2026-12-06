"use client";

import { ArrowRight, CalendarDays, CircleAlert, CircleCheck, Clock3, Info, Layers, TriangleAlert, UserRound, UsersRound, WandSparkles } from "lucide-react";
import type { ReactNode } from "react";
import { formatDate } from "@/lib/i18n";
import { assignedUser, ofKind, type Entry } from "@/lib/model";
import type { Risk } from "@/lib/schedule";
import { ScheduleChanges } from "./schedule-changes";
import { riskKey } from "./risk-groups";
import { titleOf, type Actions } from "./client";
import { Status } from "./ui";

type Window = {expected:string|null;windowEnd:string|null};
export type SandboxPlan = {
  type:string;before:Window;change:Window;remaining:Risk[];available:number|null;required?:number|null;
  validated:boolean;cost:number;impact?:{availableBefore:number|null;eventImpact:{before:number;after:number}|null;travel?:{before:{trips:number;minutes:number};after:{trips:number;minutes:number}}|null};affected?:string|null;requiredUsers?:string[];
  linked?:{id:string;kind:string;version?:number;before:Record<string,string|null>;after:Record<string,string|null>};
};

type Props = {
  row:Entry;
  actions:Actions;
  candidates:SandboxPlan[];
  plan:SandboxPlan|undefined;
  setCandidate:(type:string)=>void;
  back:()=>void;
  error:string;
  busy:boolean;
  editor?:ReactNode;
  analysis?:ReactNode;
  emptyAction?:ReactNode;
  footer?:ReactNode;
};

export function SandboxPreview({row,actions,candidates,plan,setCandidate,back,error,busy,editor,analysis,emptyAction,footer}:Props) {
  const {locale,t,snapshot}=actions;
  const number=new Intl.NumberFormat(locale,{maximumFractionDigits:2});
  const unit=(amount:number,unit:"hour"|"minute")=>new Intl.NumberFormat(locale,{style:"unit",unit,unitDisplay:"long"}).format(amount);
  const time=(value:string|null)=>value?formatDate(value,locale,{hour:"2-digit",minute:"2-digit",hourCycle:"h23"}):t("unknown");
  const date=(value:string|null)=>value?formatDate(value,locale,{month:"short",day:"numeric",year:plan?.before.expected?.slice(0,4)!==plan?.change.expected?.slice(0,4)?"numeric":undefined}):t("unknown");
  const dateTime=(value:string|null)=>value?formatDate(value,locale,{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}):t("unknown");
  const stamp=(value:string|null)=>value?Date.parse(value):NaN;
  const delta=(before:string|null,after:string|null)=>stamp(after)-stamp(before);
  const changeText=(change:number,early:string,late:string)=>{
    if(!Number.isFinite(change)||change===0)return "";
    const minutes=Math.round(Math.abs(change)/60000);
    const hours=Math.floor(minutes/60), remainder=minutes%60;
    const duration=[hours?unit(hours,"hour"):"",remainder||!hours?unit(remainder,"minute"):""].filter(Boolean).join(locale==="en"?" ":"");
    return t(change<0?early:late).replace("{amount}",duration);
  };
  const handover=ofKind(snapshot.rows,"handover").find(item=>item.id===row.id);
  const next=ofKind(snapshot.rows,"task").find(item=>item.id===handover?.data.after);
  const beforeEnd=plan?.before.windowEnd??next?.data.due??null;
  const afterEnd=plan?.change.windowEnd??(plan?.linked?.id===next?.id?plan?.linked?.after.due:undefined)??next?.data.due??null;
  const deadlineDelta=delta(beforeEnd,afterEnd);
  const deliveryDelta=delta(plan?.before.expected??null,plan?.change.expected??null);
  const deliveryChange=changeText(deliveryDelta,"sandboxDeliveryEarlier","sandboxDeliveryLater");
  const deliveryOffset=changeText(deliveryDelta,"sandboxEarlier","sandboxLater");
  const deadlineChange=changeText(deadlineDelta,"sandboxDeadlineEarlier","sandboxDeadlineLater");
  const windows=plan?[
    {start:handover?.data.actual??plan.before.expected,end:beforeEnd},
    {start:handover?.data.actual??plan.change.expected,end:afterEnd},
  ]:[];
  const stamps=windows.flatMap(({start,end})=>[stamp(start),stamp(end)]).filter(Number.isFinite);
  const first=Math.min(...stamps),last=Math.max(...stamps);
  const position=(value:string|null)=>(stamp(value)-first)/Math.max(1,last-first)*100;
  const available=plan?.available??null,required=plan?.required??null;
  const room=available!==null&&required!==null?available-required:null;
  const zeroRoom=room!==null&&Math.abs(room)<1e-6;
  const risks=[...new Set(plan?.remaining.map(item=>riskKey(item.code))??[])];
  if(room!==null&&room< -1e-6&&!risks.includes("hoursRisk"))risks.push("hoursRisk");

  const people=ofKind(snapshot.rows,"person");
  const teams=ofKind(snapshot.rows,"team");
  const memberIds=[...new Set([plan?.affected,...plan?.requiredUsers??[]].filter((id):id is string=>Boolean(id)).map(id=>assignedUser(id,people)??id))];
  const members=memberIds.flatMap(id=>{
    const person=people.find(row=>row.id===id||row.data.user===id);
    const name=snapshot.members.find(member=>member.id===id)?.name??person?.data.title;
    if(!name)return [];
    const affiliations=teams.filter(team=>team.data.members.some(member=>assignedUser(member,people)===id)).map(team=>team.data.title);
    return [{id,name,teams:affiliations}];
  });
  const constraintRisks=snapshot.risks.filter(risk=>risk.id===row.id||risk.id===handover?.data.before||risk.id===handover?.data.after);
  const shortage=constraintRisks.find(risk=>risk.id===row.id&&risk.code==="hours");
  const unfinished=ofKind(snapshot.rows,"task").find(item=>item.id===handover?.data.before&&item.data.status!=="done");
  const blockingCodes=[...new Set(constraintRisks.filter(item=>item.code!=="dependency"||!unfinished).filter(item=>item!==shortage&&!(shortage&&item.code==="capacity")).map(item=>riskKey(item.code)))];
  const receiver=assignedUser(handover?.data.receiver??next?.data.assignee,people);
  const lockedItems=receiver?ofKind(snapshot.rows,"event").filter(event=>event.source!=="busy"&&(event.data.locked||event.data.hard)&&
    (assignedUser(event.data.assignee,people)??event.owner)===receiver&&
    stamp(event.data.start)<stamp(handover?.data.windowEnd??next?.data.due??null)&&
    stamp(event.data.end)>stamp(handover?.data.actual??handover?.data.expected??null)):[]; 
  const linked=plan?.linked;
  const linkedRecord=snapshot.rows.find(row=>row.id===linked?.id);

  return <section className="sandbox-preview">
    <div className="sandbox-preview-scroll">
      <div className="sandbox-preview-context">
        <button className="plain" type="button" disabled={busy} onClick={back}>{titleOf(row,t)}</button>
        {!editor&&candidates.length>0&&<select aria-label={t("sandboxSwitch")} value={candidates.find(item=>item.type===plan?.type)?.type??""}
          disabled={busy} onChange={event=>setCandidate(event.target.value)}>
          {candidates.map(item=><option key={item.type} value={item.type}>{t(item.type)}</option>)}
        </select>}
      </div>

      {editor}
      {plan?<>
        <div className="sandbox-preview-conclusion" key={plan.type}>
          <h3>{deliveryChange||deadlineChange||t(plan.type)}</h3>
          <span className="sandbox-preview-validation" data-valid={plan.validated}>
            {plan.validated?<CircleCheck size={16}/>:<CircleAlert size={16}/>}
            {t(plan.validated?"validated":"sandboxValidationFailed")}
          </span>
        </div>
        <Status error={error} status={busy?"requestPending":""} t={t}/>
        <section className="sandbox-preview-card sandbox-preview-effect">
          <h4>{t("sandboxEffect")}</h4>
          {plan.impact&&<div className="city-plan-impact">
            {plan.impact.availableBefore!==null&&available!==null&&<div><small>{t("availableHours")}</small><strong>{number.format(plan.impact.availableBefore)} <ArrowRight size={14}/> {number.format(available)} h</strong></div>}
            {plan.impact.travel&&<>
              <div><small>{t("cityTripCompare")}</small><strong>{plan.impact.travel.before.trips} <ArrowRight size={14}/> {plan.impact.travel.after.trips}</strong></div>
              <div><small>{t("cityTripMinutes")}</small><strong>{plan.impact.travel.before.minutes} <ArrowRight size={14}/> {plan.impact.travel.after.minutes}</strong></div>
            </>}
            {plan.impact.eventImpact&&<div><small>{t("cityTravelIssues")}</small><strong>{plan.impact.eventImpact.before} <ArrowRight size={14}/> {plan.impact.eventImpact.after}</strong></div>}
          </div>}
          <div className="sandbox-preview-times">
            {([["sandboxOriginalDelivery",plan.before.expected],["sandboxNewDelivery",plan.change.expected]] as const).map(([label,value],index)=><div key={label}>
              <small><CalendarDays size={16}/>{t(label)}</small>
              <strong>{value?<time dateTime={value}>{time(value)}</time>:t("unknown")}</strong>
              <small>{date(value)}{index===1&&Boolean(deliveryOffset)&&<> · {deliveryOffset}</>}</small>
            </div>)}
            <ArrowRight className="sandbox-preview-arrow" size={17} aria-hidden="true"/>
          </div>
          <div className="sandbox-preview-deadline">
            <span><CalendarDays size={16}/>{t("windowEnd")}</span>
            <div><strong>{dateTime(afterEnd)}</strong>{afterEnd&&beforeEnd&&<small>{deadlineChange||t("sandboxUnchanged")}</small>}</div>
          </div>
          <dl className="sandbox-preview-hours">
            <div><dt>{t("requiredHours")}</dt><dd><strong>{required!==null?number.format(required):t("unknown")}</strong>{required!==null&&<small> h</small>}</dd></div>
            <div><dt><Clock3 size={16}/>{t("availableHours")}</dt><dd><strong>{available!==null?number.format(available):t("unknown")}</strong>{available!==null&&<small> h</small>}</dd></div>
            <div><dt><Layers size={16}/>{t("remaining")}</dt><dd className={zeroRoom?"margin-zero":room!==null?(room<0?"margin-negative":"margin-positive"):undefined}>
              <strong>{room!==null?number.format(zeroRoom?0:room):t("unknown")}</strong>{room!==null&&<small> h</small>}
            </dd></div>
          </dl>
          {available!==null&&required!==null&&<progress value={required===0?1:Math.max(0,Math.min(available/required,1))}
            max={1} aria-label={t("sandboxEffectiveHours")} data-valid={plan.validated}/>}
          {(zeroRoom||risks.length>0)&&<ul className="sandbox-preview-warnings">
            {zeroRoom&&<li><TriangleAlert size={16}/>{t("noBuffer")}</li>}
            {risks.map(risk=><li key={risk} className={plan.validated?undefined:"constraint-failed"}><TriangleAlert size={16}/>{t(risk)}</li>)}
          </ul>}
        </section>

        <details className="sandbox-preview-card sandbox-preview-timeline insight-section">
          <summary><WandSparkles size={17}/>{t("sandboxTimeline")}</summary>
          {stamps.length>0&&<div className="sandbox-preview-axis">
            <div className="sandbox-preview-ticks">{[...new Set([first,last])].map(value=>{
              const iso=new Date(value).toISOString();
              return <time key={value} dateTime={iso}>{dateTime(iso)}</time>;
            })}</div>
            {windows.map(({start,end},index)=><div key={index} className="sandbox-preview-interval">
              <span>{t(index?"sandboxAdjusted":"original")}</span>
              <div className="sandbox-preview-track" role="img" aria-label={dateTime(start)+" – "+dateTime(end)}>
                {start&&end&&stamp(start)<=stamp(end)&&<i style={{left:position(start)+"%",width:(position(end)-position(start))+"%"}}/>}
              </div>
            </div>)}
          </div>}

          <ScheduleChanges actions={actions} rows={[
            {label:t("expected"),before:plan.before.expected,after:plan.change.expected},
            {label:t("windowEnd"),before:beforeEnd,after:afterEnd},
            ...Object.keys(linked?.after??{}).map(field=>({label:(linkedRecord?titleOf(linkedRecord,t):t(linked!.kind))+" · "+t(field),
              before:linked?.before[field],after:linked?.after[field]})),
          ]}/>
          <p className="sandbox-preview-footnote"><Info size={15}/>{t("sandboxCalendarTime")}</p>
        </details>

        <details className="sandbox-preview-card sandbox-preview-members insight-section">
          <summary><UsersRound size={18}/>{t("sandboxMembers")} <span>{members.length}</span></summary>
          {members.length>0?<ul>{members.map(member=><li key={member.id}>
            <span className="sandbox-preview-avatar"><UserRound size={17}/></span>
            <span><strong>{member.name}</strong>{member.teams.length>0&&<small>{member.teams.join(locale==="en"?", ":"、")}</small>}</span>
          </li>)}</ul>:<p className="sandbox-preview-footnote">{t("sandboxNoMembers")}</p>}
        </details>
        {analysis}
      </>:<>
        <Status error={error} status={busy?"requestPending":""} t={t}/>
        {!editor&&!busy&&!error&&<>
          <section className="sandbox-blockers stack">
            <div className="sandbox-blocked-heading"><CircleAlert size={24}/><div><h3>{t("sandboxBlocked")}</h3><p>{t("sandboxBlockedHelp")}</p></div></div>
            {shortage?.required!==undefined&&shortage.available!==undefined&&<div className="insight-hours" data-short="true">
              <div><small>{t("availableHours")} / {t("requiredHours")}</small><strong>{number.format(shortage.available)} / {number.format(shortage.required)} h</strong></div>
              <progress max={shortage.required||1} value={shortage.available} aria-label={t("availableHours")}/>
            </div>}
            <dl className="sandbox-constraint-times">
              <div><dt>{t("expected")}</dt><dd>{dateTime(handover?.data.actual??handover?.data.expected??null)}</dd></div>
              <div><dt>{t("windowEnd")}</dt><dd>{dateTime(handover?.data.windowEnd??next?.data.due??null)}</dd></div>
            </dl>
            <h4 className="sandbox-why-title">{t("sandboxWhyBlocked")}</h4>
            <ul className="sandbox-constraint-list">
              {unfinished&&<li data-blocker="task"><button type="button" className="plain" onClick={()=>actions.open(unfinished)}><span><small>{t("sandboxNeedsFirst")}</small><strong>{titleOf(unfinished,t)}</strong></span><ArrowRight size={18}/></button></li>}
              {lockedItems.map(event=><li data-blocker="fixed" key={event.id}>
                {event.visibility==="shared"?<button type="button" className="plain" onClick={()=>actions.open(event)}><span><small>{t("sandboxFixedTime")}</small><strong>{titleOf(event,t)}</strong><time>{dateTime(event.data.start)}–{time(event.data.end)}</time></span><ArrowRight size={18}/></button>
                  :<><strong>{t("busySlot")}</strong> · {dateTime(event.data.start)}–{time(event.data.end)}</>}
              </li>)}
              {blockingCodes.map(code=><li data-blocker="risk" key={code}><TriangleAlert size={15}/>{t(code)}</li>)}
              {handover?.data.locked||handover?.data.hard?<li>{t(handover.data.locked?"locked":"hard")}</li>:null}
              {!shortage&&!unfinished&&!blockingCodes.length&&!lockedItems.length&&!handover?.data.locked&&!handover?.data.hard&&<li>{t("sandboxNoTestedOption")}</li>}
            </ul>
          </section>
          {emptyAction}{analysis}
        </>}
      </>}
    </div>
    {footer&&<div className="sandbox-preview-footer">{footer}</div>}
  </section>;
}

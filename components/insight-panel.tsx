"use client";
import {useEffect} from "react";
import {ArrowUpRight,BookOpen,Sparkles} from "lucide-react";
import type {InsightResult,InsightStep} from "@/lib/insight";
import {ofKind,assignedUser,type Entry} from "@/lib/model";
import {canManagePlan,canSimulateHandover,titleOf,type Actions} from "./client";
import {Status} from "./ui";
import {useAssistantJob} from "./assistant-jobs";

export function InsightPanel({row,actions,available,preview,custom,closeAssistant,attach,saved}:{
  row:Entry;actions:Actions;available:boolean;preview?:string;
  custom?:{edit:Record<string,string|null>;basePreview?:string};
  closeAssistant?:()=>void;attach?:(id:string)=>void;saved?:InsightResult;
}) {
  const {t,locale,snapshot}=actions;
  const project=snapshot.rows.find(item=>item.id===row.project_id);
  const {job,start}=useAssistantJob(actions,"insight/"+row.id+"/"+row.version+"/"+(preview??""));
  const local=useAssistantJob(actions,"schedule/"+row.id+"/"+row.version+"/"+(preview??""));
  const history=ofKind(snapshot.rows,"insight").find(item=>item.data.goal!=="conversation"&&item.data.target===row.id&&
    item.data.version===row.version&&(item.data.preview??undefined)===preview);
  const previous=history?{...history.data,id:history.id} as unknown as InsightResult:null;
  const baseline=local.job.result as InsightResult|undefined;
  const result=saved??(job.result as InsightResult|undefined)??previous??baseline;
  const resultId=result?.id;
  useEffect(()=>{if(resultId)attach?.(resultId);},[resultId,attach]);

  const number=new Intl.NumberFormat(locale,{maximumFractionDigits:2});
  const issue=snapshot.risks.find(risk=>risk.id===row.id&&risk.available!==undefined&&risk.required!==undefined);
  const hours=issue?{available:issue.available!,required:issue.required!}:result?.hours;
  const data=row.data as {dependencies?:string[];before?:string;locked?:boolean;hard?:boolean};
  const canEdit=!data.locked&&!data.hard&&(canManagePlan(actions,row.project_id)||row.kind==="event"&&row.owner===actions.user.id);
  const canSimulate=row.kind==="handover"&&canSimulateHandover(actions,row as Entry<"handover">);
  const outdated=Boolean(result&&result.version!==row.version);
  const blockers=ofKind(snapshot.rows,"task").filter(item=>[...data.dependencies??[],data.before].includes(item.id)&&item.data.status!=="done");
  const fallback:InsightStep[]=blockers.map(item=>({action:"askProgress",target:item.id}));
  if(row.kind==="handover"&&hours&&hours.available<hours.required)fallback.push({action:"askReviewTime",target:row.id});
  if(!fallback.length&&issue&&row.kind==="task")fallback.push({action:"askAvailability",target:row.id});
  const steps=outdated?fallback.slice(0,1):result?.report?.steps?.length?result.report.steps:fallback.slice(0,2);
  const analyzed=Boolean(result?.report?.steps?.length);
  const busy=job.pending||local.job.pending;
  const error=job.error??local.job.error;
  const load=(consent:boolean)=> (consent?start:local.start)(()=>actions.act("insight",{target:row.id,preview,custom,consent,locale}));
  const open=(type:string)=>{
    const candidate=result?.candidates.find(item=>item.type===type);
    if(!candidate||outdated||!canSimulate)return;
    closeAssistant?.();
    actions.simulate(row,{origin:analyzed?"ai":"manual",candidateType:type,candidatePreview:candidate.preview,insightId:result?.id});
  };
  const personRows=ofKind(snapshot.rows,"person");
  return <section className="insight-panel stack">
    {!preview&&<header className="insight-task-heading">
      <h3><button type="button" className="plain" onClick={()=>{closeAssistant?.();actions.open(row);}}>{titleOf(row,t)} <ArrowUpRight size={16}/></button></h3>
      {project&&<small>{titleOf(project,t)}</small>}
    </header>}
    {hours&&hours.available<hours.required&&<p className="insight-time-shortage">
      {t(row.kind==="handover"?"plainReviewShortage":"plainWorkShortage").replace("{required}",number.format(hours.required)).replace("{available}",number.format(hours.available))}
    </p>}
    {outdated&&<p className="muted">{t("planStale")}</p>}
    {steps.length>0&&<section className="insight-next stack">
      <h4>{t("plainNextStep")} {analyzed&&<span className="pill">AI</span>}</h4>
      {steps.map(step=>{
        const item=snapshot.rows.find(record=>record.id===step.target);
        if(!item)return null;
        const itemData=item.data as {assignee?:string;receiver?:string};
        const contactId=itemData.receiver??itemData.assignee;
        const userId=assignedUser(contactId,personRows);
        const contact=snapshot.members.find(member=>member.id===userId)?.name??personRows.find(person=>person.id===contactId)?.data.title;
        const title=titleOf(item,t);
        const instruction=t("plainStep_"+step.action).replace("{name}",contact??t("plainOwner")).replace("{task}",title)
          .replace("{change}",step.candidate?t(step.candidate):"");
        return <article className="insight-strategy" key={step.action+step.target+(step.candidate??"")}>
          <p>{instruction}</p>
          {step.candidate&&canSimulate&&!preview&&!outdated
            ?<button type="button" className="secondary" onClick={()=>open(step.candidate!)}>{t("viewScheduleOptions")}<ArrowUpRight size={15}/></button>
            :item.id!==row.id&&<button type="button" className="plain insight-open-task" onClick={()=>{closeAssistant?.();actions.open(item);}}>
              {t("plainOpenTask").replace("{task}",title)}<ArrowUpRight size={15}/></button>}
        </article>;
      })}
    </section>}
    {!saved&&<div className="button-group">
      {!preview&&canSimulate&&!baseline&&!analyzed&&<button type="button" className="secondary" disabled={busy} onClick={()=>load(false)}>{t("insightBaseline")}</button>}
      <button type="button" className={analyzed?"plain insight-refresh":"primary"} disabled={busy||!available} title={t("insightPrivacy")} onClick={()=>load(true)}>
        <Sparkles size={15}/>{t(analyzed?"insightRefresh":"insightResearch")}
      </button>
    </div>}
    <Status t={t} error={error??""} status={job.pending?"insightInBackground":busy?"requestPending":""}/>
    {result&&<>
      {result.degraded&&!analyzed&&<p className="muted">{t("plainInsightFallback")}</p>}
      {canSimulate&&!preview&&!outdated&&result.candidates.length>0&&!steps.some(step=>step.candidate)&&
        <div className="button-group">{result.candidates.map(item=><button type="button" className="secondary" key={item.preview} onClick={()=>open(item.type)}>{t(item.type)}<ArrowUpRight size={14}/></button>)}</div>}
      {row.kind==="handover"&&result.candidates.length===0&&<p className="muted">{t("plainNoSchedule")}</p>}
      {!preview&&(saved||closeAssistant)&&canEdit&&row.kind!=="handover"&&<button type="button" className="secondary" onClick={()=>{closeAssistant?.();actions.edit({kind:row.kind,row});}}>{t("editScheduleTime")}</button>}
      <InsightHistory data={result} t={t}/>
    </>}
  </section>;
}

export function InsightHistory({data,t}:{data:InsightResult;t:Actions["t"]}) {
  if(!data.sources.length&&!data.history.length)return null;
  return <details className="insight-section">
    <summary><BookOpen size={16}/>{t("plainReferences")}</summary>
    {data.sources.length>0&&<ol>{data.sources.map((source,index)=><li key={source.url??index}>{source.url?
      <a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>:source.title}</li>)}</ol>}
    {data.history.length>0&&<ul>{data.history.map(item=><li key={item.id}><strong>{item.title}</strong>{item.outcome&&<p>{item.outcome}</p>}</li>)}</ul>}
  </details>;
}

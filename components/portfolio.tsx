"use client";

import {useState,type CSSProperties} from "react";
import {ArrowRight} from "lucide-react";
import {formatDate} from "@/lib/i18n";
import {portfolioPlan,type PortfolioCandidate,type PortfolioResult} from "@/lib/portfolio-contract";
import type {Entry} from "@/lib/model";
import {api,errorCode,titleOf,type Actions} from "./client";
import {Dialog,Notice,Status} from "./ui";

function PortfolioComparison({option,actions}:{option:Omit<PortfolioCandidate,"preview">;actions:Actions}) {
  const {t,locale,snapshot}=actions;
  const name=(id:string)=>{const row=snapshot.rows.find(row=>row.id===id);return row?titleOf(row,t):t("unknown");};
  const dated=(date:string)=>formatDate(date,locale,{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  const times=option.moves.flatMap(move=>[Date.parse(move.from),Date.parse(move.to)]);
  const first=Math.min(...times),last=Math.max(...times);
  const position=(date:string)=>((Date.parse(date)-first)/Math.max(1,last-first)*100)+"%";
  return <div className="portfolio-compare stack">
    <dl className="portfolio-impact" aria-label={t("portfolioRisks")}>{option.impact.map(project=>
      <div key={project.project}><dt>{name(project.project)}</dt><dd data-better={project.after<project.before}>{project.before}<ArrowRight size={15}/>{project.after}<small>{t("portfolioRisks")}</small></dd></div>)}
    </dl>
    <ol className="portfolio-timeline">{option.moves.map(move=><li key={move.id}>
      <header><strong>{name(move.id)}</strong><small>{name(move.project)}</small></header>
      <div className="portfolio-lanes" aria-hidden="true">
        <i style={{"--point":position(move.from)} as CSSProperties}/><i style={{"--point":position(move.to)} as CSSProperties}/>
      </div>
      <div className="portfolio-change"><span>{t("agentOriginalTime")} <time dateTime={move.from}>{dated(move.from)}</time></span>
        <ArrowRight size={15} aria-hidden/><span>{t("agentProposedTime")} <time dateTime={move.to}>{dated(move.to)}</time></span></div>
    </li>)}</ol>
  </div>;
}
export function PortfolioPreview({result,actions,onSubmit}:{result:PortfolioResult;actions:Actions;onSubmit:(option:PortfolioCandidate)=>Promise<void>}) {
  const {t,snapshot}=actions;
  const [index,setIndex]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const option=result.options[index]??result.options[0];
  return <section className="stack">
    {result.limited&&<Notice>{t("portfolioLimited")}</Notice>}
    {option?<><div className="segmented portfolio-tabs" aria-label={t("agentCandidateDays")}>
      {result.options.map((item,i)=><button type="button" aria-pressed={option.preview===item.preview} key={item.preview} onClick={()=>setIndex(i)}>{t("portfolioOption").replace("{n}",String(i+1))}</button>)}
      </div>
      <PortfolioComparison option={option} actions={actions}/>
      <button className="primary" disabled={busy} onClick={async()=>{
        setBusy(true);setError("");
        try{await onSubmit(option);}
        catch(error){setError(errorCode(error));}
        finally{setBusy(false);}
      }}>{t("portfolioSubmit")}</button>
    </>:<>
      <Notice tone="warning">{t("portfolioNoPlan")}</Notice>
      {!!result.blocked.length&&<ul className="agent-stage-list">{result.blocked.map(id=>{
        const row=snapshot.rows.find(row=>row.id===id);
        return row?<li key={id}><button className="plain" onClick={()=>actions.open(row)}>{titleOf(row,t)}<ArrowRight size={15}/></button></li>:null;
      })}</ul>}
    </>}
    <Status error={error} status={busy?"requestPending":""} t={t}/>
  </section>;
}
export function PortfolioSandbox({actions,close}:{actions:Actions;close:()=>void}) {
  const {t,snapshot}=actions;
  const [result,setResult]=useState<PortfolioResult>(),[busy,setBusy]=useState(false),[error,setError]=useState("");
  return <Dialog wide title={t("portfolioTitle")} t={t} close={close}>
    {result?<PortfolioPreview result={result} actions={actions} onSubmit={async option=>{
      const row=await actions.act("portfolio",{preview:option.preview}) as Entry<"proposal">;
      close();actions.open(row);
    }}/>:<section className="stack"><p>{t("portfolioExplain")}</p><Status error={error} status={busy?"requestPending":""} t={t}/>
      <button type="button" className="primary" disabled={busy} onClick={async()=>{
        setBusy(true);setError("");
        try{setResult(await api<PortfolioResult>("workspace/"+snapshot.space.id+"/portfolio"));}
        catch(error){setError(errorCode(error));}
        finally{setBusy(false);}
      }}>{t("simulateSchedule")}</button>
    </section>}
  </Dialog>;
}
export function PortfolioDetail({row,actions,close}:{row:Entry<"proposal">;actions:Actions;close:()=>void}) {
  const {t,user,snapshot}=actions;
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const plan=portfolioPlan.safeParse(row.data);
  if(!plan.success)return null;
  const {data}=plan;
  const status={awaiting:"planAwaiting",ready:"planReady",applied:"planApplied",rejected:"rejected",reverted:"reverted"}[data.status];
  const stale=["awaiting","ready"].includes(data.status)&&data.moves.some(move=>snapshot.rows.find(item=>item.id===move.id)?.version!==move.version);
  const mayApprove=data.status==="awaiting"&&data.requiredUsers.includes(user.id)&&!data.approvals.some(item=>item.user===user.id);
  const send=async(action:string)=>{
    setBusy(true);setError("");
    try{await actions.act("decision",{id:row.id,version:row.version,action});}
    catch(error){setError(errorCode(error));}
    finally{setBusy(false);}
  };
  const footer=<div className="form-actions">
    {mayApprove&&<button className="secondary" disabled={busy} onClick={()=>void send("reject")}>{t("reject")}</button>}
    {mayApprove&&<button className="primary" disabled={busy||stale} onClick={()=>void send("approve")}>{t("approve")}</button>}
    {data.status==="ready"&&row.owner===user.id&&<button className="primary" disabled={busy||stale} onClick={()=>void send("apply")}>{t("apply")}</button>}
  </div>;
  return <Dialog wide title={t("portfolioTitle")} t={t} close={close} footer={footer}>
    <div className="stack"><p><span className="pill">{t(stale?"planStale":status)}</span> · {data.approvals.length}/{data.requiredUsers.length} {t("portfolioApproved")}</p>
    <PortfolioComparison option={data} actions={actions}/>
    <Status error={error} status={busy?"requestPending":""} t={t}/></div>
  </Dialog>;
}

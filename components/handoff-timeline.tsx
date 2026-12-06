"use client";

import {useEffect,useState,type CSSProperties} from "react";
import {Languages} from "lucide-react";
import {formatDate,languageNames,type Locale} from "@/lib/i18n";
import type {HandoffTimelineData} from "@/lib/handoff-detail";
import type {Entry} from "@/lib/model";
import {api,errorCode,type Actions} from "./client";
import {Status} from "./ui";

export function HandoffTimeline({row,actions}:{row:Entry<"handover">;actions:Actions}) {
  const {locale,t,snapshot}=actions;
  const [data,setData]=useState<HandoffTimelineData>();
  const [error,setError]=useState("");
  useEffect(()=>{
    let active=true;
    const timer=setTimeout(()=>{
      setError("");
      void api<HandoffTimelineData>("workspace/"+snapshot.space.id+"/handoffTimeline?target="+row.id)
        .then(result=>{if(active)setData(result);},reason=>{if(active)setError(errorCode(reason));});
    },0);
    return ()=>{active=false;clearTimeout(timer);};
  },[snapshot.space.id,snapshot.space.revision,row.id,row.version]);
  if(!data)return error?<Status error={error} t={t}/>:null;
  const clock=(stamp:number)=>formatDate(stamp,locale,{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  const format=(amount:number)=>new Intl.NumberFormat(locale,{maximumFractionDigits:2}).format(amount);
  const point=(date:number)=>Math.max(0,Math.min(100,(date-data.start)/(data.end-data.start)*100));
  const line=(intervals:[number,number][]|null,kind:string)=>intervals===null?<small>{t("unknown")}</small>:<span className="handoff-axis" data-track={kind}>
    {intervals.map(([start,end])=><i key={start} title={clock(start)+" – "+clock(end)} style={{
      left:point(start)+"%",width:(point(end)-point(start))+"%",
    }}/>)}
  </span>;
  const arrival=data.delivered??data.planned;
  const marks=[
    [data.delivered??data.planned,data.delivered===null?"expected":"actual"],
    [data.received,"handoffReceived"],
    [data.confirmation,"handoffConfirmBy"],
    [data.cutoff,"windowEnd"],
  ] as const;
  return <section className="handoff-timeline stack">
    <header><h3>{t("handoffTimeline")}</h3><span>{t("availableHours")} <strong>{data.review===null?"—":format(data.review)} h</strong>{data.required!==null&&<small> / {format(data.required)} h</small>}</span></header>
    <div className="handoff-track"><span>{t("handoffSenderWork")}</span>{line(data.sender,"sender")}</div>
    <div className="handoff-track"><span>{t("handoffReceiverWork")}</span>{line(data.receiver,"receiver")}</div>
    <div className="handoff-track"><span>{t("handoffWait")}</span>
      {line(data.delivered!==null&&data.waits!==null?[[data.delivered,data.delivered+data.waits]]:[],"waiting")}
    </div>
    <div className="handoff-track"><span>{t("handoffConfirmWindow")}</span>
      {line(arrival!==null&&data.confirmation!==null?[[arrival,data.confirmation]]:[],"receiver")}
    </div>
    <div className="handoff-track handoff-marker-track"><span>{t("handoffNodes")}</span><span className="handoff-axis">
      {marks.flatMap(([value,key])=>value===null||value<data.start||value>data.end?[]:[<b key={key} title={t(key)+" "+clock(value)}
        style={{"--point":point(value)+"%"} as CSSProperties}/>])}
    </span></div>
    <dl className="handoff-marks">{marks.flatMap(([value,key])=>value===null?[]:[<div key={key}><dt>{t(key)}</dt><dd>{clock(value)}</dd></div>])}
      {data.waits!==null&&<div><dt>{t("handoffElapsed")}</dt><dd>{format(data.waits/3_600_000)} h</dd></div>}
    </dl>
    {data.limited&&<small>{t("handoffFirstWeek")}</small>}
  </section>;
}

export function HandoffTranslation({row,actions}:{row:Entry;actions:Actions}) {
  const {t,locale}=actions;
  const [result,setResult]=useState<{locale:Locale;original:string;translation:string}>();
  const [busy,setBusy]=useState(false),[confirm,setConfirm]=useState(false),[error,setError]=useState("");
  return <details className="agent-disclosure"><summary><Languages size={16}/>{t("handoffTranslate")}</summary>
    {result?<div className="translation-result">
      <div><strong>{t("handoffOriginal")}</strong><p>{result.original}</p></div>
      {result.translation!==result.original&&<div><strong>{languageNames[result.locale]}</strong><p>{result.translation}</p></div>}
      <small>{t("handoffTranslationReference")}</small>
    </div>:<div className="stack">
      <p>{t("handoffTranslationConsent")}</p>
      <label className="checkbox"><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/>{t("handoffShareForTranslation")}</label>
      <button className="secondary" disabled={!confirm||busy} onClick={async()=>{
        setBusy(true);setError("");
        try{setResult(await api("workspace/"+actions.snapshot.space.id+"/localizeHandoff",{id:row.id,version:row.version,locale,consent:true}));}
        catch(error){setError(errorCode(error));}
        finally{setBusy(false);}
      }}>{t("handoffTranslate")}</button>
      <Status error={error} status={busy?"requestPending":""} t={t}/>
    </div>}

  </details>;
}

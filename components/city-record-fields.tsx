"use client";
import {ArrowRight,ClipboardCheck,Plus,Trash2} from "lucide-react";
import {useState} from "react";
import {reportSignals} from "@/lib/city-language";
import type {T} from "@/lib/i18n";
import {ofKind,type Data,type Entry} from "@/lib/model";
import {api,errorCode,titleOf,type Actions} from "./client";
import {Status} from "./ui";

type Prerequisites=NonNullable<Data<"event">["prerequisites"]>;
type Protocol=NonNullable<Data<"handover">["protocol"]>;
const protocolDefaults:Protocol={senderTeam:null,receiverTeam:null,deliverable:"",versionNotes:"",confirmHours:null,senderFlow:"",receiverFlow:"",batchCriteria:"",timeoutAction:"",escalate:null};
export function CityPrerequisites({value,onChange,actions}:{value:Prerequisites;onChange:(value:Prerequisites)=>void;actions:Actions}) {
  const {t}=actions;
  const change=(index:number,update:Partial<Prerequisites[number]>)=>onChange(value.map((item,i)=>i===index?{...item,...update}:item));
  return <details className="insight-section city-prerequisites-editor" open={value.length>0||undefined}>
    <summary><ClipboardCheck size={17}/>{t("cityPrerequisites")} {value.length>0&&<span>{value.filter(item=>item.done).length}/{value.length}</span>}</summary>
    <div className="stack">{value.map((item,index)=><div className="city-check-row" key={index}>
      <label><span className="sr-only">{t("cityRequirement")}</span><input value={item.label} required maxLength={160}
        onChange={event=>change(index,{label:event.target.value})}/></label>
      <label className="checkbox"><input checked={item.required} type="checkbox" onChange={event=>change(index,{required:event.target.checked})}/>{t("cityRequired")}</label>
      <label className="checkbox"><input checked={item.done} type="checkbox" onChange={event=>change(index,{done:event.target.checked})}/>{t("done")}</label>
      <button type="button" className="icon" aria-label={t("remove")} onClick={()=>onChange(value.filter((_,i)=>i!==index))}><Trash2 size={16}/></button>
    </div>)}</div>
    <button type="button" className="secondary" disabled={value.length>=12} onClick={()=>onChange([...value,{label:"",done:false,required:false}])}><Plus size={15}/>{t("cityAddRequirement")}</button>
  </details>;
}

export function HandoverProtocolEditor({value,onChange,actions}:{value:Protocol|undefined;onChange:(value:Protocol)=>void;actions:Actions}) {
  const {t,snapshot}=actions;
  const form=value??protocolDefaults,teams=ofKind(snapshot.rows,"team");
  const [templateTeam,setTemplateTeam]=useState("");
  const [versions,setVersions]=useState<{version:number;protocol:Protocol;created_at:string}[]>([]);
  const [version,setVersion]=useState("");
  const [historyError,setHistoryError]=useState("");
  const [loading,setLoading]=useState(false);
  async function loadVersions(id:string){
    setTemplateTeam(id);setVersions([]);setVersion("");setHistoryError("");
    if(!id)return;
    setLoading(true);
    try{const history=await api<typeof versions>("workspace/"+snapshot.space.id+"/handoffTemplates?team="+id);
      setVersions(history);setVersion(history[0]?String(history[0].version):"");
    }catch(error){setHistoryError(errorCode(error));}
    finally{setLoading(false);}
  }
  const template=versions.find(item=>String(item.version)===version);
  const set=<K extends keyof Protocol>(key:K,value:Protocol[K])=>onChange({...form,[key]:value});
  const people=[...snapshot.members.map(member=>({id:member.id,title:member.name})),...ofKind(snapshot.rows,"person").filter(person=>!person.data.user).map(person=>({id:person.id,title:person.data.title}))];
  return <details className="insight-section city-protocol-editor"><summary>{t("cityProtocol")}</summary>
    {teams.length>0&&<div className="stack">
      <label>{t("cityUseTemplate")}<select value={templateTeam} disabled={loading} onChange={event=>void loadVersions(event.target.value)}>
        <option value="">{t("none")}</option>{teams.map(team=><option key={team.id} value={team.id}>{team.data.title}</option>)}
      </select></label>
      {!!versions.length&&<label>{t("handoffVersions")}<select value={version} onChange={event=>setVersion(event.target.value)}>
        {versions.map(item=><option key={item.version} value={item.version}>v{item.version} · {item.created_at.slice(0,10)}</option>)}
      </select></label>}
      {template&&<><p className="muted">{template.protocol.deliverable||template.protocol.senderFlow||template.protocol.receiverFlow}</p>
        <button type="button" className="secondary" onClick={()=>onChange({...template.protocol})}>{t("handoffUseVersion")}</button></>}
      {templateTeam&&!versions.length&&!loading&&!historyError&&<small>{t("handoffNoVersions")}</small>}
      <Status error={historyError} status={loading?"loading":""} t={t}/>
    </div>}
    <div className="formgrid">
      {(["senderTeam","receiverTeam"] as const).map(key=><label key={key}>{t("city_"+key)}<select value={form[key]??""} onChange={event=>set(key,event.target.value||null)}>
        <option value="">{t("none")}</option>{teams.map(team=><option key={team.id} value={team.id}>{team.data.title}</option>)}
      </select></label>)}
      {(["deliverable","versionNotes","senderFlow","receiverFlow","batchCriteria","timeoutAction"] as const).map(key=>
        <label key={key}>{t("city_"+key)}<textarea rows={2} value={form[key]} maxLength={1000} onChange={event=>set(key,event.target.value)}/></label>)}
      <label>{t("city_confirmHours")}<input type="number" min={0} max={168} step=".25" value={form.confirmHours??""}
        onChange={event=>set("confirmHours",event.target.value===""?null:Number(event.target.value))}/></label>
      <label>{t("city_escalate")}<select value={form.escalate??""} onChange={event=>set("escalate",event.target.value||null)}>
        <option value="">{t("none")}</option>{people.map(person=><option value={person.id} key={person.id}>{person.title}</option>)}</select></label>
    </div>
  </details>;
}

export function HandoverProtocol({row,actions,saveTemplate}:{row:Entry<"handover">;actions:Actions;saveTemplate?:(team:string)=>void}) {
  const {t,snapshot}=actions,form=row.data.protocol;
  if(!form)return null;
  const teams=ofKind(snapshot.rows,"team");
  const sender=teams.find(team=>team.id===form.senderTeam),receiver=teams.find(team=>team.id===form.receiverTeam);
  const detail=ofKind(snapshot.rows,"person").find(person=>person.id===form.escalate)?.data.title??
    snapshot.members.find(member=>member.id===form.escalate)?.name;
  return <section className="stack city-protocol">
    <div className="city-flow">
      <div data-city={sender?.data.city}><small>{t("provider")}</small><strong>{sender?titleOf(sender,t):t("unknown")}</strong>{form.senderFlow&&<p>{form.senderFlow}</p>}</div>
      <ArrowRight size={19} aria-hidden="true"/>
      <div data-city={receiver?.data.city}><small>{t("receiver")}</small><strong>{receiver?titleOf(receiver,t):t("unknown")}</strong>{form.receiverFlow&&<p>{form.receiverFlow}</p>}</div>
    </div>
    <details className="insight-section"><summary>{t("cityProtocol")}</summary>
      <dl className="definition">
        {(["deliverable","versionNotes","batchCriteria","timeoutAction"] as const).filter(key=>form[key]).map(key=><div key={key}><dt>{t("city_"+key)}</dt><dd>{form[key]}</dd></div>)}
        {form.confirmHours!==null&&<div><dt>{t("city_confirmHours")}</dt><dd>{form.confirmHours}</dd></div>}
        {detail&&<div><dt>{t("city_escalate")}</dt><dd>{detail}</dd></div>}
      </dl>
      {sender&&saveTemplate&&<button type="button" className="secondary" onClick={()=>saveTemplate(sender.id)}>{t("citySaveTemplate")}</button>}
    </details>
  </section>;
}

export function CityRuleFields({data,set,actions}:{data:Record<string,unknown>;set:(key:string,value:unknown)=>void;actions:Actions}) {
  const {t}=actions;
  const segments=(data.segments??[]) as NonNullable<Data<"rule">["segments"]>;
  return <details className="insight-section"><summary>{t("cityTeamPreferences")}</summary>
    {segments.map((item,index)=><div className="city-check-row" key={index}>
      {(["start","end"] as const).map(key=><label key={key}>{t(key)}<input type="time" required value={item[key]} onChange={event=>set("segments",segments.map((segment,i)=>i===index?{...segment,[key]:event.target.value}:segment))}/></label>)}
      <button type="button" className="secondary" onClick={()=>set("segments",segments.filter((_,i)=>i!==index))}>{t("remove")}</button>
    </div>)}
    <button type="button" className="secondary" disabled={segments.length>=8} onClick={()=>set("segments",[...segments,{start:"09:00",end:"12:00"}])}>{t("cityAddShift")}</button>
    <div className="formgrid">
      {(["receiveHours","reviewHours"] as const).map(key=><label key={key}>{t("city_"+key)}<input type="number" min={0} max={168} step=".25" value={String(data[key]??"")} onChange={event=>set(key,event.target.value===""?null:Number(event.target.value))}/></label>)}
      <label>{t("cityDefaultFlow")}<textarea maxLength={1000} value={String(data.defaultFlow??"")} onChange={event=>set("defaultFlow",event.target.value)}/></label>
      {(["afterHours","asyncDelivery","batchReview"] as const).map(key=><label className="checkbox" key={key}><input type="checkbox" checked={Boolean(data[key])} onChange={event=>set(key,event.target.checked)}/>{t("cityRule_"+key)}</label>)}
    </div>
  </details>;
}

export function LanguageCues({text,t}:{text:string;t:T}) {
  const cues=reportSignals(text);
  if(!cues.length)return null;
  return <div className="city-language-signals">{cues.map(item=><div key={item.key}>
    <strong>{t("cityCue_"+item.key)}</strong><small>{item.evidence}</small>
  </div>)}</div>;
}

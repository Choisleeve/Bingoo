"use client";
import {experienceGroup,experienceGroups} from "@/lib/city-language";
import { useEffect,useId,useState } from "react";
import { Bell, BookOpen, Download, Layers, Link2, Pencil, Plus, Search, Users } from "lucide-react";
import { InsightHistory } from "./insight-panel";
import type { InsightResult } from "@/lib/insight";
import { formatDate,type Locale } from "@/lib/i18n";
import { ofKind } from "@/lib/model";
import { api,errorCode,titleOf,type Actions,type Session } from "./client";
import { useToast } from "./toast";
import { hasPushSubscription,setPushSubscription } from "./push-client";
import { Dialog,Empty,Language,Notice,Status } from "./ui";
import {CityWorkSettings,CityWeekly,CityTeamRules} from "./dual-city";
import { TimeSelect } from "./time-select";
import { SearchableSelect } from "./searchable-select";

type Link={hash:string;kind:"invite"|"guest";email:string|null;target:string|null;expires_at:string;revoked:boolean};
type InstallEvent=Event&{prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>};
type Props={initialTab?:string;target?:string;actions:Actions;session:Session;changeLocale:(locale:Locale)=>void;setTheme:(theme:"light"|"dark")=>void;theme:"light"|"dark";logout:()=>Promise<void>;choose:(id:string)=>Promise<void>;install:InstallEvent|null};

import { AgentPreferences } from "./agent-control";

export function Profile({actions,session,changeLocale,setTheme,theme,logout,choose,install,initialTab,target}:Props) {
  const {t,locale,snapshot,user,act,edit}=actions;
  const [tab,setTab]=useState(["workspace","rules","memories","settings"].includes(initialTab??"")?initialTab!:"settings"),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const toast=useToast();
  const [inviteForm,setInviteForm]=useState(false),[reset,setReset]=useState(false);
  const inviteFormId=useId();
  const [inviteTarget,setInviteTarget]=useState("");
  const [link,setLink]=useState(""),[links,setLinks]=useState<Link[]>([]);
  const [settings,setSettings]=useState(user.settings);
  const [memoryId,setMemoryId]=useState(target??"");
  const [memoryTab,setMemoryTab]=useState("rules");
  const [experienceFilter,setExperienceFilter]=useState("");
  const [search,setSearch]=useState(()=>target?ofKind(snapshot.rows,"memory").find(row=>row.id===target)?.data.title??"":"");
  const [enabled,setEnabled]=useState(false);
  const canManage=snapshot.space.role!=="member", admin=snapshot.space.role==="admin";
  const virtual=ofKind(snapshot.rows,"person");
  const teams=ofKind(snapshot.rows,"team");
  const memories=ofKind(snapshot.rows,"memory").filter(row=>(!experienceFilter||(row.data.cityGroup??experienceGroup(row.data.outcome+" "+row.data.rule+" "+row.data.title))===experienceFilter)&&[row.data.title,row.data.notes,row.data.rule,row.data.outcome].join(" ").toLowerCase().includes(search.toLowerCase()));
  const rules=ofKind(snapshot.rows,"rule");
  const memory=memories.find(row=>row.id===memoryId)??memories[0];
  const priorPlans=ofKind(snapshot.rows,"proposal").filter(row=>["applied","rejected"].includes(String(row.data.status)));
  const history=priorPlans.map(row=>({row,target:snapshot.rows.find(item=>item.id===row.data.target)})).filter(item=>
    !search||[item.target?.data&&titleOf(item.target,t),item.row.data.outcome].join(" ").toLowerCase().includes(search.toLowerCase()));
  const pickedPlan=history.find(item=>item.row.id===memoryId)??history[0];
  const pickedInsight=ofKind(snapshot.rows,"insight").find(row=>row.id===pickedPlan?.row.data.insightId);
  useEffect(()=>{if(canManage) void api<Link[]>("workspace/"+snapshot.space.id+"/links").then(setLinks).catch(()=>setLinks([]));},[snapshot.space.id,canManage]);
  useEffect(()=>{void hasPushSubscription().then(setEnabled).catch(()=>setEnabled(false));},[]);
  async function run(callback:()=>Promise<unknown>,notice="saved") {
    setBusy(true);setError("");
    try {await callback();if(notice)toast(t(notice));}
    catch(error){setError(errorCode(error));}
    finally{setBusy(false);}
  }
  async function refreshLinks() {setLinks(await api<Link[]>("workspace/"+snapshot.space.id+"/links"));}
  function closeInvite(){setInviteForm(false);setInviteTarget("");setLink("");setError("");}
  async function push() {
    const next=!enabled;
    await setPushSubscription(next,session.push);
    setEnabled(next);
  }
  const named=(rows:ReturnType<typeof ofKind<"rule">>)=><ul className="list surface">{rows.map(row=><li key={row.id}><button onClick={()=>edit({kind:row.kind,row})}><span><strong>{row.data.title}</strong><small>{t(row.data.scope)}</small></span></button></li>)}</ul>;
  const novaHandover=snapshot.space.demo&&snapshot.space.owner===user.id
    ?snapshot.rows.find(row=>row.kind==="handover"&&row.source==="insightDemo"):undefined;
  return <>
    <header className="page-heading"><div><h1>{t(tab==="workspace"?"collaborationSpace":tab==="memories"?"memories":"settingsPage")}</h1><p>{user.name}{user.email?" · "+user.email:""}</p></div><button className="secondary profile-logout" onClick={()=>void run(logout,"")}>{t("logout")}</button></header>
    {(tab==="rules"||tab==="settings")&&<div className="segmented inline profile-tabs">{["settings","rules"].map(item=><button key={item} aria-pressed={tab===item} onClick={()=>setTab(item)}>{t(item)}</button>)}</div>}
    {!inviteForm&&tab!=="settings"&&<Status error={error} status={busy?"requestPending":""} t={t}/>}
    {tab==="workspace"&&<div className="stack">
      <section className="surface form-panel stack profile-space-card"><div className="section-head"><h2>{snapshot.space.personal?t("personalSpace"):snapshot.space.name}</h2>{snapshot.space.demo&&<span className="pill">{t("demo")}</span>}</div>
        {admin&&!snapshot.space.personal&&<form className="space-rename-form" onSubmit={event=>{event.preventDefault();const fields=new FormData(event.currentTarget);void run(()=>act("rename",{name:fields.get("name")}));}}>
          <label>{t("spaceName")}<input name="name" defaultValue={snapshot.space.name} required maxLength={160}/></label><button className="secondary" disabled={busy}>{t("rename")}</button></form>}
        <label>{t("workspaceStrategy")}<select value={snapshot.space.strategy} disabled={!canManage||busy} onChange={event=>void run(()=>act("strategy",{strategy:event.target.value}))}>
          {["balanced","delivery","workload","stability","life"].map(item=><option key={item} value={item}>{t(item==="life"?"lifeBalance":item)}</option>)}</select></label>
        <div className="button-group profile-demo-actions"><button className="secondary" disabled={busy} onClick={()=>void run(async()=>{const result=await api<{id:string}>("spaces",{demo:true,locale});await choose(result.id);})}>{t("loadDemo")}</button>
          <button className="secondary" disabled={busy} onClick={()=>void run(async()=>{const result=await api<{id:string}>("spaces",{insightDemo:true});await choose(result.id);})}>{t("insightDemo")}</button>
          {novaHandover&&<button className="secondary" disabled={busy} onClick={()=>void run(()=>act("advanceInsightDemo",{version:novaHandover.version}))}>{t("insightDemoDelay")}</button>}
          {snapshot.space.demo&&admin&&<button className="danger ghost" disabled={busy} onClick={()=>setReset(true)}>{t("resetDemo")}</button>}</div>
        {reset&&<Notice tone="warning" className="confirm-notice"><p>{t("resetConfirm")}</p><div className="button-group"><button className="secondary" onClick={()=>setReset(false)}>{t("cancel")}</button>
          <button className="danger secondary" onClick={()=>void run(async()=>{const result=await act("resetDemo",{locale}) as {id:string};setReset(false);await choose(result.id);})}>{t("resetDemo")}</button></div></Notice>}
      </section>
      <CityTeamRules actions={actions}/>
      <section className="stack"><div className="section-head"><h2>{t("members")}</h2><div className="button-group">
        {canManage&&<button className="secondary" onClick={()=>edit({kind:"person"})}><Plus size={16}/>{t("newPerson")}</button>}
        {admin&&!snapshot.space.personal&&<button className="primary" onClick={()=>{setInviteForm(true);setLink("");}}><Users size={16}/>{t("newInvite")}</button>}</div></div>
        <ul className="list surface">{snapshot.members.map(member=><li key={member.id}><div className="list-row"><strong>{member.name}</strong><span className="pill">{t(member.role)}</span></div></li>)}
          {virtual.map(person=><li key={person.id}><button onClick={()=>canManage&&edit({kind:"person",row:person})}><strong>{person.data.title}</strong><span className="pill">{t(person.data.user?"claimed":"virtual")}</span></button></li>)}</ul>
      </section>
      <section className="stack"><div className="section-head"><h2>{t("team")}</h2>{canManage&&<button className="secondary" onClick={()=>edit({kind:"team"})}><Plus size={16}/>{t("newTeam")}</button>}</div>
      {teams.length?<ul className="list surface">{teams.map(team=><li key={team.id}><button onClick={()=>canManage&&edit({kind:"team",row:team})}><strong>{team.data.title}</strong><span className="pill">{t(team.data.temporary?"temporary":"longTerm")}</span></button></li>)}</ul>:<Empty text={t("empty")}/>}</section>
      {links.length>0&&<section className="stack"><h2>{t("links")}</h2><ul className="list surface">{links.map(item=><li key={item.hash}><div className="list-row">
        <span><strong>{item.email??(item.target?snapshot.rows.find(row=>row.id===item.target)&&titleOf(snapshot.rows.find(row=>row.id===item.target)!,t):t("link"))}</strong><small>{t("expiresOn")} {formatDate(item.expires_at,locale,{dateStyle:"medium"})}</small></span>
        {item.revoked?<span className="pill">{t("revoked")}</span>:<button className="secondary" disabled={busy} onClick={()=>void run(async()=>{await act("revoke",{id:item.hash});await refreshLinks();})}>{t("revoke")}</button>}
      </div></li>)}</ul></section>}
    </div>}
    {tab==="rules"&&<section className="stack"><div className="section-head"><h2>{t("rules")}</h2><button className="primary" onClick={()=>edit({kind:"rule"})}><Plus size={16}/>{t("newRule")}</button></div>
      <p className="muted">{t("scopeRules")}</p>{rules.length?named(rules):<Empty text={t("empty")}/>}</section>}
    {tab==="memories"&&<CityWeekly actions={actions}/>}
    {tab==="memories"&&<section className="stack memory-workbench surface">
      <header className="memory-workbench-header">
        <h2 aria-label={t("memories")}><Layers size={22}/>{t("experienceAndRules")}</h2>
        <label className="memory-search"><Search size={17}/><input aria-label={t("findMemory")} placeholder={t("findMemory")} type="search" value={search} onChange={e=>setSearch(e.target.value)}/></label>
        <button className="primary" onClick={()=>edit({kind:"memory"})}><Plus size={16}/>{t("newMemory")}</button>
      </header>
      <div className="memory-layout">
        <div className="stack memory-browse">
          <div className="segmented inline">
            <button type="button" aria-pressed={memoryTab==="plans"} onClick={()=>setMemoryTab("plans")}>{t("planHistory")} ({priorPlans.length})</button>
            <button type="button" aria-pressed={memoryTab==="rules"} onClick={()=>setMemoryTab("rules")}>{t("experienceSummary")} ({memories.length})</button>
          </div>
          {memoryTab==="rules"&&<label>{t("category")}<select value={experienceFilter} onChange={event=>setExperienceFilter(event.target.value)}>
            <option value="">{t("all")}</option>{experienceGroups.map(item=><option value={item} key={item}>{t("cityMemory_"+item)}</option>)}</select></label>}
          {memoryTab==="plans"?(history.length?<ul className="list">{history.map(item=><li key={item.row.id}><button aria-pressed={pickedPlan?.row.id===item.row.id} onClick={()=>setMemoryId(item.row.id)}>
            <Layers size={21}/><span><strong>{item.target?titleOf(item.target,t):t("sandbox")}</strong><small>{formatDate(item.row.updated_at,locale,{dateStyle:"short"})}</small></span><span className="pill">{t(String(item.row.data.status))}</span>
          </button></li>)}</ul>:<Empty text={t("empty")}/>):(memories.length?<ul className="list">{memories.map(row=><li key={row.id}><button aria-pressed={memory?.id===row.id} onClick={()=>setMemoryId(row.id)}>
            <BookOpen size={20}/><span><strong>{row.data.title}</strong><small>{row.data.rule||row.data.outcome||t(row.data.scope)}</small></span>{row.data.enabled&&<span className="pill">{t("reviewed")}</span>}
          </button></li>)}</ul>:<Empty text={t("empty")}/>)}
        </div>
        {memoryTab==="plans"?(pickedPlan&&<article className="form-panel stack memory-detail">
          <div className="section-head"><h3><Layers size={21}/>{pickedPlan.target?titleOf(pickedPlan.target,t):t("sandbox")}</h3>
            <button className="secondary" onClick={()=>actions.open(pickedPlan.row)}>{t("openRecord")}</button></div>
          <span className="pill">{t(String(pickedPlan.row.data.status))}</span>
          <section><h3>{t("executionOutcome")}</h3><p>{String(pickedPlan.row.data.outcome??t("unknown"))}</p></section>
          {pickedInsight&&<InsightHistory data={pickedInsight.data as unknown as InsightResult} t={t}/>}
        </article>):(memory&&<article className="form-panel stack memory-detail">
          <div className="section-head"><h3><Layers size={21}/>{memory.data.title}</h3>{(canManage||memory.owner===user.id)&&<button className="secondary" onClick={()=>edit({kind:"memory",row:memory})}><Pencil size={15}/>{t("refineExperience")}</button>}</div>
          <small>{t(memory.data.scope)} · {formatDate(memory.updated_at,locale,{dateStyle:"medium"})}</small>
          {memory.data.notes&&<p>{memory.data.notes}</p>}
          <div className="memory-results"><section><h3>{t("executionOutcome")}</h3><p>{memory.data.outcome||t("unknown")}</p></section>
            <section><h3>{t("ruleText")}</h3><p>{memory.data.rule||t("unknown")}</p>{memory.data.rule&&<span className="pill">{t(memory.data.enabled?"reviewed":"draft")}</span>}</section></div>
        </article>)}
      </div>
    </section>}
    {tab==="settings"&&<div className="stack settings-panels">
      <AgentPreferences key={"agent-"+snapshot.space.id} actions={actions}/>
      <CityWorkSettings key={snapshot.space.id} actions={actions}/>
      <section className="surface form-panel stack"><h2>{t("settings")}</h2><div className="formgrid preferences-fields"><Language t={t} locale={locale} change={changeLocale} caption/>
        <label>{t("theme")}<select value={theme} onChange={event=>setTheme(event.target.value as "light"|"dark")}><option value="light">{t("light")}</option><option value="dark">{t("dark")}</option></select></label></div>
        <div>{user.zhihu?<span className="pill">{t("zhihuLinked")}</span>:session.oauth?<button className="secondary" onClick={()=>location.assign(new URL("/api/oauth/start?mode=bind",location.origin))}>{t("zhihuBind")}</button>:<p className="muted">{t("oauthUnavailable")}</p>}</div>
      </section>
      <form className="surface form-panel stack" onSubmit={event=>{event.preventDefault();void run(()=>api("settings",{quietStart:settings.quietStart??"",quietEnd:settings.quietEnd??"",follow:settings.follow,privateAvailability:settings.privateAvailability}));}}>
        <h2>{t("notifications")}</h2>
        <div className="formgrid"><TimeSelect label={t("quietStart")} value={settings.quietStart??""} onChange={value=>setSettings(old=>({...old,quietStart:value}))} t={t} allowEmpty/>
          <TimeSelect label={t("quietEnd")} value={settings.quietEnd??""} onChange={value=>setSettings(old=>({...old,quietEnd:value}))} t={t} allowEmpty/>
          <label className="checkbox"><input type="checkbox" checked={settings.follow!==false} onChange={e=>setSettings(old=>({...old,follow:e.target.checked}))}/>{t("follow")}</label>
          <label className="checkbox"><input type="checkbox" checked={settings.privateAvailability===true} onChange={e=>setSettings(old=>({...old,privateAvailability:e.target.checked}))}/>{t("privateAvailability")}</label></div>
        <div className="button-group"><button className="primary" disabled={busy}>{t("save")}</button>
          <button className="secondary" type="button" disabled={busy} onClick={()=>void run(push,enabled?"pushDisabled":"")}><Bell size={16}/>{t(enabled?"pushDisable":"pushEnable")}</button></div>
        <Status error={error} status={busy?"requestPending":""} t={t}/>
        <p className="muted">{t(enabled?"pushReady":"pushFallback")}</p>
      </form>
      <section className="surface form-panel stack"><h2>{t("install")}</h2>{install?<button className="secondary" onClick={()=>void install.prompt()}><Download size={16}/>{t("install")}</button>:<p>{t("installHelp")}</p>}</section>
    </div>}
    {inviteForm&&<Dialog title={t("newInvite")} t={t} close={closeInvite} footer={<>
      <Status error={error} status={busy?"requestPending":""} t={t}/>
      <div className="form-actions">
        <button className="secondary" type="button" onClick={closeInvite}>{t("cancel")}</button>
        <button className="primary" form={inviteFormId} type="submit" disabled={busy}><Link2 size={16}/>{t("newInvite")}</button>
      </div>
    </>}><form id={inviteFormId} className="stack" onSubmit={event=>{
      event.preventDefault();const fields=new FormData(event.currentTarget);
      void run(async()=>{const result=await act("link",{kind:"invite",email:fields.get("email"),role:fields.get("role"),target:fields.get("target")||null,days:Number(fields.get("days"))}) as {token:string};setLink(location.origin+"/invite/"+result.token);await refreshLinks();},"");
    }}>
      <label>{t("email")}<input type="email" name="email" required/></label>
      <div className="formgrid">
        <label>{t("members")}<select name="role"><option value="member">{t("member")}</option><option value="lead">{t("lead")}</option></select></label>
        <label>{t("expires")}<input type="number" name="days" min={1} max={30} defaultValue={7} required/></label>
      </div>
      <SearchableSelect label={t("person")} t={t} name="target" value={inviteTarget} onChange={value=>setInviteTarget(String(value))}
        options={[{value:"",label:t("none")},...virtual.filter(person=>!person.data.user).map(person=>({value:person.id,label:person.data.title,search:person.data.email??undefined}))]}/>
      {link&&<><label>{t("link")}<input readOnly value={link} onFocus={event=>event.target.select()}/></label><button type="button" className="secondary" onClick={()=>void run(()=>navigator.clipboard.writeText(link),"copied")}>{t("copy")}</button></>}
    </form></Dialog>}
  </>;
}

"use client";
import {useEffect,useState,type CSSProperties} from "react";
import {ArrowRight,CalendarClock,Check,Clock3,MapPin,UsersRound} from "lucide-react";
import {officeFor,officeMode,defaultCityWork,weekOf,type CityWork,type OfficeMode} from "@/lib/city-work";
import type {WindowResult,CityWeeklyResult} from "@/lib/dual-city";
import {at,HOUR,dateKey,holiday} from "@/lib/holidays";
import {formatDate} from "@/lib/i18n";
import {assignedUser,ofKind} from "@/lib/model";
import {office,resolveWorking} from "@/lib/schedule";
import {api,errorCode,type Actions} from "./client";
import {Dialog,Status} from "./ui";
import {HandoffTimeline} from "./handoff-timeline";

const modeLabel=(mode:OfficeMode)=>mode==="unset"?"cityUnset":mode==="rest"?"officeRest":mode==="remote"?"officeRemote":mode==="flexible"?"officeFlexible":mode;
const tone=(mode:string)=>mode==="HK"||mode==="SZ"?mode:undefined;
const fields=["hkToSz","szToHk","buffer","maxTrips"] as const;

export function CityWorkSettings({actions}:{actions:Actions}) {
  const {t,locale,snapshot,act}=actions;
  const [revision,setRevision]=useState(snapshot.cityWorkRev??0);
  const [config,setConfig]=useState<CityWork>(snapshot.cityWork??defaultCityWork);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[saved,setSaved]=useState(false);
  const monday=weekOf(dateKey(snapshot.now));
  const update=<K extends keyof CityWork>(key:K,value:CityWork[K])=>{setConfig(previous=>({...previous,[key]:value}));setSaved(false);};
  return <form className="surface form-panel stack city-settings" onSubmit={async event=>{
    event.preventDefault();setBusy(true);setError("");setSaved(false);
    try{setConfig(await act("cityWork",{profile:config,revision}) as CityWork);setRevision(value=>value+1);setSaved(true);}
    catch(error){setError(errorCode(error));}finally{setBusy(false);}
  }}>
    <header className="city-heading city-settings-heading"><MapPin size={21}/><h2>{t("cityWorkSettings")}</h2>
      <button className="primary" disabled={busy}><Check size={16}/>{t("save")}</button></header>
    <div className="city-week">{monday.map((day,index)=><label key={day} data-city={tone(config.week[index])}>
      <strong>{formatDate(at(day),locale,{weekday:"short"})}</strong>
      <select value={config.week[index]} aria-label={formatDate(at(day),locale,{weekday:"long"})}
        onChange={event=>update("week",config.week.map((item,i)=>i===index?event.target.value as OfficeMode:item))}>
        {officeMode.options.map(mode=><option value={mode} key={mode}>{t(modeLabel(mode))}</option>)}
      </select>
    </label>)}</div>
    <details className="insight-section"><summary>{t("cityWorkPreferences")}</summary>
      <div className="formgrid">
        {(["home","base"] as const).map(key=><label key={key}>{t("city_"+key)}<select value={config[key]} onChange={event=>update(key,event.target.value as CityWork[typeof key])}>
          {["unknown","SZ","HK"].map(value=><option key={value} value={value}>{t(value)}</option>)}
        </select></label>)}
        <label>{t("cityOfficeLocation")}<input value={config.location} maxLength={120} onChange={event=>update("location",event.target.value)}/></label>
        {fields.map(key=><label key={key}>{t("city_"+key)}<input type="number" min={0} max={key==="maxTrips"?21:key==="buffer"?180:600}
          value={config[key]??""} onChange={event=>update(key,event.target.value===""?null:Number(event.target.value))}/></label>)}
        {(["earliest","latest"] as const).map(key=><label key={key}>{t("city_"+key)}<input type="time" value={config[key]??""} onChange={event=>update(key,event.target.value||null)}/></label>)}
      </div>
      <div className="formgrid">
        {(["cluster","remoteFirst","afterHours","keepSameCityDays"] as const).map(key=><label className="checkbox" key={key}><input type="checkbox" checked={config[key]} onChange={event=>update(key,event.target.checked)}/>{t("city_"+key)}</label>)}
      </div>
      <label className="checkbox"><input type="checkbox" checked={Boolean(config.hours)} onChange={event=>update("hours",event.target.checked?{start:"09:00",end:"18:00",breakStart:"12:00",breakEnd:"13:00"}:null)}/>{t("cityCustomHours")}</label>
      {config.hours&&<div className="formgrid">{(["start","end","breakStart","breakEnd"] as const).map(key=><label key={key}>{t(key)}
        <input type="time" required value={config.hours![key]} onChange={event=>update("hours",{...config.hours!,[key]:event.target.value})}/></label>)}</div>}
    </details>
    <details className="insight-section"><summary>{t("cityOverrides")} ({config.overrides.length})</summary>
      <div className="stack">{config.overrides.map((item,index)=><div className="city-range-row" key={index}>
        <label>{t("start")}<input type="date" required value={item.from} onChange={event=>update("overrides",config.overrides.map((other,i)=>i===index?{...item,from:event.target.value}:other))}/></label>
        <label>{t("end")}<input type="date" required min={item.from} value={item.to} onChange={event=>update("overrides",config.overrides.map((other,i)=>i===index?{...item,to:event.target.value}:other))}/></label>
        <label>{t("cityWorkMode")}<select value={item.mode} onChange={event=>update("overrides",config.overrides.map((other,i)=>i===index?{...item,mode:event.target.value as OfficeMode}:other))}>
          {officeMode.options.map(mode=><option key={mode} value={mode}>{t(modeLabel(mode))}</option>)}</select></label>
        <button type="button" className="secondary" onClick={()=>update("overrides",config.overrides.filter((_,i)=>i!==index))}>{t("remove")}</button>
      </div>)}</div>
      <button type="button" className="secondary" disabled={config.overrides.length>=30} onClick={()=>update("overrides",[...config.overrides,{from:dateKey(snapshot.now),to:dateKey(snapshot.now),mode:"flexible"}])}>{t("cityAddOverride")}</button>
    </details>
    <Status t={t} error={error} status={busy?"requestPending":saved?"saved":""}/>

  </form>;
}

export function CityDayChip({actions,day}:{actions:Actions;day:string}) {
  const {t,locale,snapshot}=actions,config=snapshot.cityWork??defaultCityWork,mode=officeFor(config,day);
  const [open,setOpen]=useState(false);
  return <>
    <button type="button" className="city-day-chip" data-city={tone(mode)} onClick={()=>setOpen(true)}
      aria-label={t("cityDayPlan")+" · "+formatDate(at(day),locale,{dateStyle:"medium"})+" · "+t(modeLabel(mode))}><MapPin size={12}/>{t(modeLabel(mode))}</button>
    {open&&<CityDayDialog actions={actions} day={day} mode={mode} actual={config.actual[day]??"unknown"} close={()=>setOpen(false)}/>}
  </>;
}
function CityDayDialog({actions,day,mode,actual,close}:{actions:Actions;day:string;mode:OfficeMode;actual:"HK"|"SZ"|"unknown";close:()=>void}) {
  const {t,locale}=actions;
  const [planned,setPlanned]=useState(mode),[recorded,setRecorded]=useState(actual),[busy,setBusy]=useState(false),[error,setError]=useState("");
  return <Dialog title={formatDate(at(day),locale,{dateStyle:"full"})} t={t} close={close}>
    <form className="stack" onSubmit={async event=>{
      event.preventDefault();setBusy(true);
      try{await actions.act("cityDay",{day,mode:planned,actual:recorded});close();}catch(error){setError(errorCode(error));setBusy(false);}
    }}>
      <label>{t("cityDayPlan")}<select value={planned} onChange={event=>setPlanned(event.target.value as OfficeMode)}>
        {officeMode.options.map(item=><option value={item} key={item}>{t(modeLabel(item))}</option>)}</select></label>
      <label>{t("cityDayActual")}<select value={recorded} onChange={event=>setRecorded(event.target.value as typeof recorded)}>
        {["unknown","SZ","HK"].map(item=><option value={item} key={item}>{t(item)}</option>)}</select></label>
      <Status t={t} error={error}/><button className="primary" disabled={busy}>{t("save")}</button>
    </form>
  </Dialog>;
}

export function CityWindowButton({actions,day,project,until,onPick}:{actions:Actions;day?:string;project?:string;until?:string;
  onPick?:(data:Record<string,unknown>)=>void}) {
  const [open,setOpen]=useState(false);
  return <><button type="button" className="secondary city-window-button" onClick={()=>setOpen(true)}><CalendarClock size={17}/>{actions.t("cityWindows")}</button>
    {open&&<CityWindowDialog actions={actions} initialDay={day??dateKey(actions.snapshot.now)} project={project} until={until} close={()=>setOpen(false)} onPick={onPick}/>}</>;
}
function CityWindowDialog({actions,initialDay,project,until,close,onPick}:{actions:Actions;initialDay:string;project?:string;until?:string;close:()=>void;
  onPick?:(data:Record<string,unknown>)=>void}) {
  const {snapshot,t,locale}=actions;
  const [day,setDay]=useState(initialDay);
  const [place,setPlace]=useState<"online"|"HK"|"SZ">("online");
  const [members,setMembers]=useState([actions.user.id]);
  const [choosingMembers,setChoosingMembers]=useState(false);
  const [handoff,setHandoff]=useState("");
  const [result,setResult]=useState<(WindowResult&{selection:string})|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const list=[...snapshot.members.map(member=>({id:member.id,title:member.name})),...ofKind(snapshot.rows,"person").filter(item=>!item.data.user).map(item=>({id:item.id,title:item.data.title}))];
  const workspace=snapshot.space.id,revision=snapshot.space.revision;
  const transfers=ofKind(snapshot.rows,"handover").filter(row=>(!project||row.project_id===project)&&row.source!=="statusOnly"&&row.data.expected);
  const selectedHandoff=transfers.find(row=>row.id===handoff);
  useEffect(()=>{
    let current=true;
    const timer=window.setTimeout(()=>{
      if(!members.length){setResult(null);setBusy(false);return;}
      setBusy(true);setError("");
      void api<WindowResult>("workspace/"+workspace+"/cityWindows",{day,place,members,project,until}).then(value=>{
        if(current)setResult({...value,selection:members.join(",")});
      },reason=>{if(current){setError(errorCode(reason));setResult(null);}}).finally(()=>{if(current)setBusy(false);});
    },140);
    return ()=>{current=false;window.clearTimeout(timer);};
  },[workspace,revision,day,place,members,project,until]);
  const total=result?.joint.reduce((total,[start,end])=>total+end-start,0)??0;
  const longest=Math.max(0,...result?.joint.map(([start,end])=>end-start)??[]);
  const relevantDay=result?.day===day&&result.place===place&&result.selection===members.join(",")&&!busy;
  const next=relevantDay?result?.joint.find(([,end])=>end>snapshot.now):undefined;
  const clock=(stamp:number)=>formatDate(stamp,locale,{hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  const number=new Intl.NumberFormat(locale,{maximumFractionDigits:2});
  const first=at(day);
  const startScale=6*HOUR;
  const endScale=23*HOUR;
  const scale=endScale-startScale;
  function choose(start:number,end:number){
    const from=Math.max(start,Math.ceil(snapshot.now/(15*60_000))*15*60_000);
    if(end<=from)return;
    const data={start:new Date(from).toISOString(),end:new Date(Math.min(from+HOUR,end)).toISOString(),
      mode:place==="online"?"online":"offline",place:place==="online"?"unknown":place,participants:members};
    close();
    if(onPick)onPick(data);
    else actions.edit({kind:"event",date:day,project,data});
  }
  return <Dialog title={t("cityWindows")} icon={<CalendarClock size={20}/>} wide t={t} close={close}>
    <div className="stack city-window">
      <div className="formgrid"><label>{t("day")}<input type="date" value={day} onChange={event=>{if(event.target.value)setDay(event.target.value);}}/></label>
        <label>{t("place")}<select value={place} onChange={event=>setPlace(event.target.value as typeof place)}>
          {["online","SZ","HK"].map(item=><option key={item} value={item}>{t(item)}</option>)}</select></label></div>
      <div className="city-selected-line">
        <button type="button" className="secondary" aria-expanded={choosingMembers} onClick={()=>setChoosingMembers(value=>!value)}><UsersRound size={16}/>{t("members")} ({members.length})</button>
        {!choosingMembers&&<small>{list.filter(item=>members.includes(item.id)).map(item=>item.title).join(" · ")}</small>}
      </div>
      {choosingMembers&&<div className="city-member-picker stack">
        <div className="city-member-options">{list.map(item=><label className="checkbox" key={item.id}>
          <input type="checkbox" checked={members.includes(item.id)} disabled={members.length>=24&&!members.includes(item.id)}
            onChange={event=>setMembers(current=>event.target.checked?[...current,item.id]:current.filter(id=>id!==item.id))}/>
          {item.title}</label>)}</div>
        <button type="button" className="secondary city-done-members" onClick={()=>setChoosingMembers(false)}>{t("done")}</button>
      </div>}
      <Status t={t} error={error} status={busy?"requestPending":""}/>
      {transfers.length>0&&<details className="agent-disclosure"><summary>{t("handoffTimeline")}</summary>
        <label>{t("handover")}<select value={handoff} onChange={event=>setHandoff(event.target.value)}>
          <option value="">{t("none")}</option>{transfers.map(row=><option value={row.id} key={row.id}>{row.data.title}</option>)}
        </select></label>
        {selectedHandoff&&<HandoffTimeline key={selectedHandoff.id} row={selectedHandoff} actions={actions}/>}
      </details>}
      {!members.length&&<p className="muted">{t("cityPickMember")}</p>}
      {relevantDay&&result&&<>
        {!result.joint.length&&<div className="city-window-explanation" role="status">
          <strong>{t("cityNoWindowTitle")}</strong>
          <ul>{result.people.filter(person=>person.reason).map(person=><li key={person.id}><b>{list.find(item=>item.id===person.id)?.title??t("members")}</b>{" "}{t(person.reason!)}</li>)}</ul>
          {!result.people.some(person=>person.reason)&&<p>{t("cityWindowNoOverlap")}</p>}
          <div className="button-group">
            {result.nextDay&&<button className="secondary" type="button" onClick={()=>setDay(result.nextDay!)}>{t("cityTryDate").replace("{date}",formatDate(at(result.nextDay),locale,{month:"short",day:"numeric",weekday:"short"}))}<ArrowRight size={15}/></button>}
            {place!=="online"&&<button className="secondary" type="button" onClick={()=>setPlace("online")}>{t("cityTryOnline")}</button>}
          </div>
        </div>}
        <p className="city-window-basis">{t("cityWindowBasis")}</p>
        <dl className="city-kpis">
          <div><dt>{t("cityCommonTime")}</dt><dd>{number.format(total/HOUR)} <small>h</small></dd></div>
          <div><dt>{t("cityLongestTime")}</dt><dd>{number.format(longest/HOUR)} <small>h</small></dd></div>
          <div><dt>{t("cityNextWindow")}</dt><dd>{next?clock(Math.max(snapshot.now,next[0])):"—"}</dd></div>
        </dl>
        <div className="city-tracks">
          <div className="city-ticks">{[6,9,12,15,18,21,23].map(hour=><span key={hour} style={{left:(hour-6)/17*100+"%"}}>{hour}:00</span>)}</div>
          {([["SZ",result.sz],["HK",result.hk],["cityCommonTrack",result.joint]] as const).filter(([name])=>name==="cityCommonTrack"||result.people.some(person=>person.city===name)).map(([name,slots])=><div className="city-track-row" key={name}>
            <strong>{t(name)}</strong><div className="city-track">{slots.filter(([start,end])=>end>first+startScale&&start<first+endScale).map(([start,end])=>
              <span data-city={name} key={start} style={{left:(Math.max(start,first+startScale)-first-startScale)/scale*100+"%",
                width:(Math.min(end,first+endScale)-Math.max(start,first+startScale))/scale*100+"%"}} title={clock(start)+"–"+clock(end)}/>)}</div>
          </div>)}
        </div>
        {result.joint.length?<div className="button-group city-window-slots" aria-label={t("cityCommonTime")}>{result.joint.map(([start,end])=>
          <button type="button" key={start} className="secondary" disabled={end<=snapshot.now} onClick={()=>choose(start,end)}><Clock3 size={15}/>{clock(start)}–{clock(end)} <ArrowRight size={15}/></button>)}</div>:
          null}
        {result.people.some(item=>item.unknown)&&<p className="muted">{t("cityUnknownWorkday")}</p>}
        {(result.independent.sz.length>0||result.independent.hk.length>0||result.closed.length>0)&&<details className="insight-section city-independent">
          <summary>{t("cityOtherWindows")}</summary>
          {([["SZ",result.independent.sz],["HK",result.independent.hk],["cityNeither",result.closed]] as const).filter(([,slots])=>slots.length>0).map(([city,slots])=>
            <div key={city}><strong>{t(city)}</strong><span>{slots.map(([start,end])=>clock(start)+"–"+clock(end)).join(" · ")}</span></div>)}
        </details>}
      </>}
    </div>
  </Dialog>;
}

export function CityWeekly({actions}:{actions:Actions}) {
  const [expanded,setExpanded]=useState(false);
  return <details className="surface form-panel city-weekly" onToggle={event=>setExpanded(event.currentTarget.open)}>
    <summary><CalendarClock size={17}/>{actions.t("cityWeekly")}</summary>
    {expanded&&<CityWeeklyContent actions={actions}/>}
  </details>;
}
function CityWeeklyContent({actions}:{actions:Actions}) {
  const {snapshot,t,locale}=actions;
  const [day,setDay]=useState(()=>dateKey(snapshot.now));
  const [data,setData]=useState<CityWeeklyResult|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const {id,revision}=snapshot.space;
  useEffect(()=>{
    let current=true;
    void api<CityWeeklyResult>("workspace/"+id+"/cityWeekly?day="+day).then(value=>{if(current){setData(value);setError("");}},reason=>{if(current){setError(errorCode(reason));setData(null);}})
      .finally(()=>{if(current)setBusy(false);});
    return ()=>{current=false;};
  },[id,revision,day]);
  const number=new Intl.NumberFormat(locale,{maximumFractionDigits:1});
  const total=(data?.szHours??0)+(data?.hkHours??0);
  return <div className="stack">
      <label>{t("week")}<input type="date" value={day} onChange={event=>{if(event.target.value){setDay(event.target.value);setBusy(true);}}}/></label>
      <Status t={t} error={error} status={busy||!data&&!error?"requestPending":""}/>
      {data&&!busy&&<>
        <dl className="city-kpis">
          <div><dt>{t("cityPlannedChanges")}</dt><dd>{data.plannedTransitions}</dd></div>
          <div><dt>{t("cityRecordedChanges")}</dt><dd>{data.recordedCityChanges??t("novaNoData")}</dd></div>
          {snapshot.space.demo&&<div><dt>{t("novaCommuteHours")}</dt><dd>{data.recordedCommuteMinutes==null?t("novaNoData"):number.format(data.recordedCommuteMinutes/60)+" h"}</dd></div>}
          <div><dt>{t("cityTransferDelay")}</dt><dd>{data.late}</dd></div>
        </dl>
        <h4>{t("cityScheduledHours")}</h4>
        {([["cityThisWeek",data.szHours,data.hkHours],["cityPreviousWeek",data.previous.szHours,data.previous.hkHours]] as const).map(([label,sz,hk])=><div className="city-report-compare" key={label}>
          <strong>{t(label)}</strong>
          <div className="city-week-bar" role="img" aria-label={t("SZ")+" "+number.format(sz)+" h · "+t("HK")+" "+number.format(hk)+" h"}>
            <span data-city="SZ" style={{"--share":sz/Math.max(1,total,data.previous.szHours+data.previous.hkHours)} as CSSProperties}/>
            <span data-city="HK" style={{"--share":hk/Math.max(1,total,data.previous.szHours+data.previous.hkHours)} as CSSProperties}/>
          </div>
          <div className="city-team-legend"><span data-city="SZ">{t("SZ")} {number.format(sz)} h</span><span data-city="HK">{t("HK")} {number.format(hk)} h</span></div>
        </div>)}
        {data.receivedAfterHours.length>0&&<p className="muted">{t("cityAverageWait").replace("{hours}",number.format(data.receivedAfterHours.reduce((sum,value)=>sum+value,0)/data.receivedAfterHours.length))}</p>}
        <div className="city-week-strip">{data.plan.map(item=><div key={item.date} data-city={tone(item.planned)}>
          <small>{formatDate(at(item.date),locale,{weekday:"short"})}</small><strong>{t(modeLabel(item.planned))}</strong>
          {item.actual!=="unknown"&&<small>{t("cityDayActual")} {t(item.actual)}</small>}</div>)}</div>
        <p className="muted">{t("cityWeeklyEventCounts").replace("{conflicts}",String(data.commuteConflicts)).replace("{completed}",String(data.completed)).replace("{waiting}",String(data.waiting))}</p>
      </>}
  </div>;
}

export function CityHolidayStrip({actions,day}:{actions:Actions;day:string}) {
  return <div className="city-holiday-strip">{(["SZ","HK"] as const).map(city=>{
    const status=holiday(day,city);
    return <span key={city} data-city={city}>{actions.t(city)} · {actions.t(status.state==="off"?"cityPublicHoliday":status.state==="unknown"?"cityUnknownWorkday":"cityPublicWorkday")}</span>;
  })}</div>;
}

export function CityTeamRules({actions}:{actions:Actions}) {
  const {snapshot,t}=actions;
  const teams=ofKind(snapshot.rows,"team");
  const rules=ofKind(snapshot.rows,"rule").filter(item=>item.data.scope==="team");
  const manage=snapshot.space.role!=="member";
  if(!teams.length)return null;
  return <section className="surface form-panel stack city-team-section">
    <header className="city-heading"><UsersRound size={20}/><h2>{t("cityTeamRules")}</h2></header>
    <div className="city-team-pair">{teams.map(team=>{
      const scoped=rules.filter(rule=>rule.data.target===team.id);
      return <article className="city-team-rule" key={team.id} data-city={team.data.city}>
        <header><h3>{team.data.title}</h3><span>{t(team.data.city)}</span></header>
        {scoped.length?scoped.map(rule=><div className="city-team-rule-details" key={rule.id}>
          <div><strong>{rule.data.title}</strong><small>{t(rule.data.hard?"hard":"cityTeamDefault")}</small></div>
          <strong>{rule.data.segments?.length?rule.data.segments.map(value=>value.start+"–"+value.end).join(" · "):rule.data.start+"–"+rule.data.end}</strong>
          <small>{t(rule.data.holiday)}{rule.data.language?" · "+rule.data.language:""}</small>
          <div className="city-team-days">{weekOf(dateKey(snapshot.now)).map((day,index)=><span key={day} data-working={rule.data.weekdays.includes((index+1)%7)}>
            {formatDate(at(day),actions.locale,{weekday:"short"})}</span>)}</div>
          {manage&&<button type="button" className="secondary" onClick={()=>actions.edit({kind:"rule",row:rule})}>{t("edit")}</button>}
        </div>):<p className="muted">{t("cityUsesWorkspaceRules")}</p>}
        {manage&&scoped.length===0&&<button type="button" className="secondary" onClick={()=>actions.edit({kind:"rule",data:{scope:"team",target:team.id,city:team.data.city}})}>{t("newRule")}</button>}
      </article>;
    })}</div>
  </section>;
}

export function CityTravelStrip({actions,day}:{actions:Actions;day:string}) {
  const {snapshot,user,t,locale}=actions;
  const people=ofKind(snapshot.rows,"person");
  const events=ofKind(snapshot.rows,"event").filter(event=>event.source!=="busy"&&
    (event.data.place==="SZ"||event.data.place==="HK")&&(event.data.mode==="offline"||event.data.mode==="hybrid")&&
    ((assignedUser(event.data.assignee,people)??event.owner)===user.id||event.data.participants?.some(id=>assignedUser(id,people)===user.id))&&
    dateKey(Date.parse(event.data.start))===day).sort((a,b)=>Date.parse(a.data.start)-Date.parse(b.data.start));
  const legs=events.flatMap((next,index)=>{
    const prior=events[index-1];
    if(!prior||prior.data.place===next.data.place)return [];
    const config=snapshot.cityWork;
    const rule=resolveWorking(snapshot.rows,user.id,next.project_id,null,next.data.city)??office;
    const minutes=next.data.place==="HK"?(config?.szToHk??rule.szToHk):(config?.hkToSz??rule.hkToSz);
    const total=minutes+(config?.buffer??rule.buffer);
    const end=Date.parse(next.data.start),start=end-total*60_000;
    return [{next,prior,total,start,end,short:start<Date.parse(prior.data.end)}];
  });
  if(!legs.length)return null;
  const clock=(stamp:number)=>formatDate(stamp,locale,{hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  return <ul className="city-travel-strip">{legs.map(({next,prior,total,start,end,short})=><li key={next.id} data-short={short}>
    <button className="plain" type="button" onClick={()=>actions.open(next)}><MapPin size={15}/><strong>{t(prior.data.place)} <ArrowRight size={13}/> {t(next.data.place)}</strong>
      <span>{clock(start)}–{clock(end)} · {t("cityTravelEstimate").replace("{minutes}",String(total))}</span>
      {short&&<span>{t("cityTravelIssues")}</span>}</button>
  </li>)}</ul>;
}

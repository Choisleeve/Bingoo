"use client";
import { useEffect,useRef,useState, type CSSProperties,type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Check, Filter, List, LockKeyhole, MapPin, Plus, TriangleAlert, CalendarClock } from "lucide-react";
import { at,DAY,dateKey,holiday,holidayName,HOUR } from "@/lib/holidays";
import { formatDate } from "@/lib/i18n";
import { ofKind,type Entry } from "@/lib/model";
import { titleOf,type Actions } from "./client";
import { usePopoverDismiss } from "./use-popover-dismiss";
import {CityDayChip,CityTravelStrip} from "./dual-city";
import { Empty } from "./ui";
import { SearchableSelect } from "./searchable-select";
import { calendarStart,dayEntries,laneEntries,plotHours } from "./calendar-timeline";

type View="day"|"week"|"month";
const weekStart=(value:number)=>value-((new Date(value+8*HOUR).getUTCDay()+6)%7)*DAY;
const daysOf=(day:string,view:View)=>{
  const date=at(day);
  const first=view==="month"?weekStart(at(day.slice(0,7)+"-01")):view==="week"?weekStart(date):date;
  return Array.from({length:view==="month"?42:view==="week"?7:1},(_,i)=>dateKey(first+i*DAY));
};
function shiftMonth(value:string,direction:number) {
  const date=new Date(value.slice(0,7)+"-01T12:00:00Z");
  date.setUTCMonth(date.getUTCMonth()+direction);
  return date.toISOString().slice(0,10);
}
const classes=[["SZ","sz"],["HK","hk"],["both","cross"],["life","life"]] as const;
type Category=typeof classes[number][0];
const allCategories=classes.map(([value])=>value);
export function Calendar({actions,rail,onSelection,initialDay,topContent}:{actions:Actions;rail:HTMLElement|null;onSelection:(value:{date:string;project:string|null})=>void;initialDay?:string;topContent?:ReactNode}) {
  const {t,locale,snapshot,user,edit,open}=actions;
  const [day,setDay]=useState(()=>initialDay??dateKey(snapshot.now));
  const [selectedDemoDay,setSelectedDemoDay]=useState(initialDay);
  if(initialDay&&initialDay!==selectedDemoDay){setSelectedDemoDay(initialDay);setDay(initialDay);}
  const [view,setView]=useState<View>(()=>{
    const saved=localStorage.getItem("cb-calendar");
    return saved==="day"||saved==="week"||saved==="month"?saved:matchMedia("(max-width: 650px)").matches?"day":"week";
  });
  const [filters,setFilters]=useState(false);
  usePopoverDismiss(filters,".calendar-filter-button,.filter-grid",()=>setFilters(false));
  const [dayHours,setDayHours]=useState(false);
  const swipe=useRef<{x:number;y:number}|null>(null);
  const [perspective,setPerspective]=useState("all");
  const [city,setCity]=useState("all"),[project,setProject]=useState("all"),[person,setPerson]=useState("all"),[category,setCategory]=useState("all");
  const [place,setPlace]=useState("all");
  const [state,setState]=useState("all"),[categories,setCategories]=useState<Category[]>(allCategories);
  const visibleDays=daysOf(day,view);
  const today=dateKey(snapshot.now);
  const risks=new Set(snapshot.risks.map(risk=>risk.id));
  const projects=ofKind(snapshot.rows,"project");
  const people=ofKind(snapshot.rows,"person");
  const memberships=[...snapshot.members.map(member=>({id:member.id,title:member.name})),...people.map(row=>({id:row.id,title:row.data.title}))];
  useEffect(()=>onSelection({date:day,project:project==="all"?null:project}),[day,project,onSelection]);
  const entries=snapshot.rows.filter(row=>["event","task","handover"].includes(row.kind));
  const items=entries.filter(row=>{
    const data=row.data as {city?:string;place?:string;mode?:string;assignee?:string|null;participants?:string[];category?:string;provider?:string|null;receiver?:string|null;state?:string;status?:string;locked?:boolean};
    const assigned=[data.assignee,data.provider,data.receiver];
    const own=assigned.includes(user.id)||people.some(person=>person.data.user===user.id&&assigned.includes(person.id))||(!assigned.some(Boolean)&&row.owner===user.id);
    const group=data.category==="life"?"life":data.city;
    if(perspective==="personal"&&!own)return false;
    if(perspective==="project"&&!row.project_id)return false;
    if(perspective==="city"&&data.city==="unknown")return false;
    if(group&&allCategories.includes(group as Category)&&!categories.includes(group as Category))return false;
    const statusMatch=state==="all"||(state==="risk"?risks.has(row.id):state==="locked"?data.locked:data.status===state||data.state===state);
    return statusMatch&&(place==="all"||row.kind==="event"&&row.source!=="busy"&&(place==="online"?data.mode==="online":data.mode!=="online"&&data.place===place))&&(city==="all"||data.city===city||data.city==="both")&&(project==="all"||row.project_id===project)&&
      (person==="all"||[...assigned,row.owner].includes(person))&&(category==="all"||(data.category??"work")===category);
  }).sort((a,b)=>(Date.parse(calendarStart(a)??"")||0)-(Date.parse(calendarStart(b)??"")||0));
  const dayData=visibleDays.map(value=>({day:value,rows:dayEntries(items,value)}));
  const hours=plotHours(dayData);
  const chooseDay=setDay;
  const step=(direction:number)=>chooseDay(view==="month"?shiftMonth(day,direction):dateKey(at(day)+direction*(view==="day"?DAY:7*DAY)));
  const chooseView=(mode:View)=>{setView(mode);localStorage.setItem("cb-calendar",mode);};
  const dateTitle=formatDate(at(day),locale,{year:"numeric",month:"long",...(view==="day"?{day:"numeric"}:{})});
  const todayEntries=dayEntries(entries,today).length;
  const awaiting=ofKind(snapshot.rows,"proposal").filter(row=>["awaiting","ready"].includes(String(row.data.status))).length;
  const handoverAlertIds=new Set(snapshot.risks.filter(risk=>entries.some(row=>row.id===risk.id&&row.kind==="handover")).map(risk=>risk.id));
  const handoverAlerts=handoverAlertIds.size;
  const flaggedHandoff=entries.find(row=>handoverAlertIds.has(row.id));
  const selectedEntries=dayEntries(items,day);
  const time=(value:string|number)=>formatDate(value,locale,{hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  const currentHour=(snapshot.now-at(today))/HOUR;
  const showClock=visibleDays.includes(today)&&(view!=="week"||day===today)&&currentHour>=hours.first&&currentHour<hours.last;
  const displayItem=(row:Entry,style?:CSSProperties,duration?:number)=>{
    const data=row.data as {city?:string;end?:string;locked?:boolean;category?:string;status?:string;state?:string};
    const title=titleOf(row,t);
    const project=projects.find(item=>item.id===row.project_id);
    const timing=calendarStart(row)?time(calendarStart(row)!)+(data.end?" – "+time(data.end):""):"";
    const labels=[title,timing,data.locked?t("locked"):"",risks.has(row.id)?t("risk"):""].filter(Boolean).join(" · ");
    return <button type="button" key={row.id} style={style} aria-label={labels} title={labels}
      data-risk={risks.has(row.id)||undefined} className={`event-tile tone-${data.category==="life"?"life":data.city??"unknown"} ${data.status==="done"?"completed":""} ${duration===undefined?"":duration<.66?"tile-compact":duration<.95?"tile-medium":""}`} onClick={()=>open(row)}>
      <strong>{title}</strong>
      {timing&&<span className="event-time">{timing}</span>}
      <span className="event-tags">{data.locked&&<LockKeyhole size={12}/>}
        {risks.has(row.id)&&<TriangleAlert size={13}/>}
        {row.source!=="busy"&&<span>{[t(data.city??"unknown"),project?.data.title,data.status||data.state?t((data.status??data.state)!):null].filter(Boolean).join(" · ")}</span>}
      </span>
    </button>;
  };
  const holidayCities=city==="HK"||city==="SZ"?[city]:["SZ","HK"];
  const holidayLabels=(value:string)=>holidayCities.flatMap(location=>{
    const fact=holiday(value,location);
    if(fact.state!=="off"&&fact.state!=="working")return [];
    return <span className="holiday" key={location}>{t(location)} · {t(fact.state==="working"?"working":holidayName(value,location)??"holiday")}</span>;
  });
  const summary=<div className="rail-calendar-summary" aria-label={t("summary")}>
    {([[CalendarClock,"todayAgenda",todayEntries],[Check,"decision",awaiting],[TriangleAlert,"handoverRisks",handoverAlerts]] as const).map(([Icon,label,value])=>
      <div key={label}><Icon size={15} aria-hidden="true"/><span>{t(label)}</span><strong>{new Intl.NumberFormat(locale).format(value)}</strong></div>)}
  </div>;
  return <>
    {rail&&createPortal(summary,rail)}
    <header className="calendar-overview">
      <div className="calendar-overview-title"><span className="calendar-avatar" aria-hidden="true">{Array.from(user.name)[0]?.toUpperCase()}</span>
        <div><h1 aria-label={t("calendar")}>{t("calendarGreeting")}{locale==="en"?", ":"，"}{user.name}</h1>
          <p>{t("calendarOverview").replace("{agenda}",String(todayEntries)).replace("{risk}",String(handoverAlerts))}</p></div>
      </div>
    </header>
    <div className="phone-calendar-intro">
      <h1>{t("calendar")}</h1>
      <p>{formatDate(at(day),locale,view==="month"?{month:"long",year:"numeric"}:{month:"long",day:"numeric",weekday:"long"})}</p>
      {flaggedHandoff&&<button className="phone-risk" type="button" onClick={()=>open(flaggedHandoff)}>
        <TriangleAlert size={15}/><span>{t("handoverRisks")}</span><strong>{handoverAlerts}</strong>
      </button>}
    </div>
    {topContent}
    <div className={`calendar-surface surface ${dayHours?"phone-hours":"phone-agenda-mode"}`}>
      <div className="calendar-controls">
        <div className="period"><button className="icon" aria-label={t("prev")} onClick={()=>step(-1)}><ChevronLeft size={18}/></button>
          <button className="icon" aria-label={t("next")} onClick={()=>step(1)}><ChevronRight size={18}/></button>{view!=="week"&&<h2>{dateTitle}</h2>}
          <button className="secondary today-button" onClick={()=>chooseDay(today)}>{t("today")}</button></div>
        <div className="calendar-toolbar-end"><div className="segmented" aria-label={t("view")}>{(["day","week","month"] as const).map(item=><button type="button" onClick={()=>chooseView(item)} aria-pressed={view===item} key={item}>{t(item)}</button>)}</div>
        <div className="segmented city-quick-filter" aria-label={t("city")}>{["all","HK","SZ"].map(value=><button type="button" key={value} aria-pressed={city===value} onClick={()=>setCity(value)}>
          {value!=="all"&&<MapPin size={13} className={"pin-"+value}/>}{t(value)}</button>)}</div>
        {view==="day"&&<button className="icon day-hour-toggle" type="button" onClick={()=>setDayHours(value=>!value)} aria-label={t(dayHours?"agenda":"hourView")} aria-pressed={dayHours} title={t(dayHours?"agenda":"hourView")}>{dayHours?<List size={19}/>:<CalendarClock size={19}/>}</button>}
        <button className="secondary calendar-filter-button" aria-label={t("filters")} onClick={()=>setFilters(value=>!value)} aria-expanded={filters}><Filter size={16}/><span>{t("filters")}</span></button></div>
      </div>
      <div className="calendar-city-tools"><CityDayChip actions={actions} day={day}/></div>
      {view==="day"&&<CityTravelStrip actions={actions} day={day}/>}
      {filters&&<div className="filter-grid filter-panel">
        <label>{t("cityAttendance")}<select value={place} onChange={event=>setPlace(event.target.value)}>
          {["all","SZ","HK","online"].map(item=><option key={item} value={item}>{t(item)}</option>)}</select></label>
        <label>{t("view")}<select value={perspective} onChange={e=>setPerspective(e.target.value)}>{["all","personal","city","project"].map(item=><option key={item} value={item}>{t(item)}</option>)}</select></label>
        <label>{t("city")}<select value={city} onChange={e=>setCity(e.target.value)}>{["all","HK","SZ","both","unknown"].map(item=><option key={item} value={item}>{t(item)}</option>)}</select></label>
        <label>{t("project")}<select value={project} onChange={e=>setProject(e.target.value)}><option value="all">{t("all")}</option>{projects.map(row=><option key={row.id} value={row.id}>{row.data.title}</option>)}</select></label>
        <SearchableSelect label={t("members")} t={t} value={person} onChange={value=>setPerson(String(value))}
          options={[{value:"all",label:t("all")},...memberships.map(member=>({value:member.id,label:member.title}))]}/>
        <label>{t("category")}<select value={category} onChange={e=>setCategory(e.target.value)}>{["all","work","life"].map(item=><option key={item} value={item}>{t(item)}</option>)}</select></label>
        <label>{t("status")}<select value={state} onChange={e=>setState(e.target.value)}>{["all","risk","locked","active","pending","done","submitted","received","accepted","connected","blocked","delayed","returned"].map(item=><option key={item} value={item}>{t(item)}</option>)}</select></label>
        <fieldset className="calendar-category-filter"><legend>{t("category")}</legend><div className="calendar-categories">
          {classes.map(([value,tone])=><label key={value}><input className={"category-check "+tone} type="checkbox" checked={categories.includes(value)}
            onChange={()=>setCategories(current=>current.includes(value)?current.filter(item=>item!==value):[...current,value])}/>{t(value)}</label>)}
        </div></fieldset>
      </div>}
      {<div className={"day-picker"+(view!=="day"?" mobile-period-picker":"")} aria-label={t("week")} tabIndex={0}
        onKeyDown={event=>{if(event.key==="ArrowLeft"||event.key==="ArrowRight"){event.preventDefault();chooseDay(dateKey(at(day)+(event.key==="ArrowLeft"?-7:7)*DAY));}}}
        onTouchStart={event=>{const touch=event.touches[0];swipe.current={x:touch.clientX,y:touch.clientY};}}
        onTouchEnd={event=>{const start=swipe.current;swipe.current=null;if(!start)return;const touch=event.changedTouches[0];const dx=touch.clientX-start.x,dy=touch.clientY-start.y;if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.4){if(view==="month")step(dx<0?1:-1);else chooseDay(dateKey(at(day)+(dx<0?7:-7)*DAY));}}}>{daysOf(day,"week").map(value=><button key={value} aria-current={value===today?"date":undefined} aria-pressed={value===day}
        type="button" onClick={()=>chooseDay(value)}><span>{formatDate(at(value),locale,{weekday:"short"})}</span><strong>{Number(value.slice(-2))}</strong>{dayEntries(items,value).length>0&&<i aria-hidden="true"/>}</button>)}</div>}
      {view==="day"&&<div className="day-schedule">

        {!dayHours&&<div className="day-holidays">{holidayLabels(day)}</div>}
        {!dayHours&&(selectedEntries.length?<ol className="agenda-entries">{selectedEntries.map(row=>{
          const data=row.data as {city?:string;end?:string;locked?:boolean;category?:string};
          const start=calendarStart(row)!;
          const timing=time(start)+(data.end?" – "+time(data.end):"");
          const city=data.category==="life"?"life":data.city??"unknown";
          const project=projects.find(item=>item.id===row.project_id);
          return <li key={row.id}><button type="button" data-risk={risks.has(row.id)||undefined} className={`agenda-entry tone-${city}`} onClick={()=>open(row)} aria-label={titleOf(row,t)+" · "+timing}>
            <span className="agenda-time"><strong>{time(start)}</strong>{data.end&&<small>{time(data.end)}</small>}</span>
            <span className="agenda-body"><strong>{titleOf(row,t)}</strong><small>{row.source!=="busy"&&(city!=="unknown"?t(city):t(row.kind))}{project&&" · "+project.data.title}</small></span>
            <span className="agenda-indicators">
              {data.locked&&<LockKeyhole size={15} aria-label={t("locked")}/>}
              {risks.has(row.id)&&<TriangleAlert size={16} aria-label={t("risk")}/>}
              <ChevronRight size={17} aria-hidden="true"/>
            </span>
          </button></li>;
        })}</ol>:<Empty text={t("noItems")}/>)}
      </div>}
      {(view!=="day"||dayHours)&&<section className={`calendar-grid view-${view} ${view!=="month"?"hour-grid":""}`} aria-label={t(view)}>
        {view!=="month"&&<div className="hour-axis" aria-hidden="true"><div className="axis-top">UTC+8</div><div className="hour-labels" style={{"--hours":hours.last-hours.first} as CSSProperties}>
          {Array.from({length:hours.last-hours.first},(_,i)=><span key={i}>{String(hours.first+i).padStart(2,"0")}:00</span>)}
          {showClock&&<strong className="calendar-clock-marker" style={{"--from":currentHour-hours.first} as CSSProperties}>{time(snapshot.now)}</strong>}</div></div>}
        {dayData.map(({day:value,rows})=>{
          const holidays=holidayLabels(value);
          const plotted=laneEntries(rows,value,hours.first,hours.last);
          const now=(snapshot.now-at(value))/HOUR;
          return <section key={value} className={`calendar-cell ${value===today?"current-day":""} ${view==="month"&&value.slice(0,7)!==day.slice(0,7)?"outside":""} ${value===day?"chosen":""}`}>
            <div className="day-head">{view==="week"&&<span className="week-day-label" aria-hidden="true">{["SUN","MON","TUE","WED","THU","FRI","SAT"][new Date(at(value)+8*HOUR).getUTCDay()]}</span>}<header className="day-label"><button className="day-title" type="button" aria-label={formatDate(at(value),locale,{dateStyle:"full"})} onClick={()=>{chooseDay(value);if(view!=="day")chooseView("day");}}>
              {view==="week"?<strong>{formatDate(at(value),locale,{month:"numeric",day:"numeric"})}</strong>:<>{view!=="month"&&<span>{formatDate(at(value),locale,{weekday:"short"})}</span>}<strong>{Number(value.slice(-2))}</strong></>}</button>
              <button type="button" className="icon add-day" aria-label={t("newItem")+" "+t("event")} onClick={()=>edit({kind:"event",date:value})}><Plus size={15}/></button></header>
              {view==="week"&&<div className="day-locations"><CityDayChip actions={actions} day={value}/></div>}
              {holidays.length>0&&<div className="day-holidays">{holidays}</div>}
            </div>
            {view==="month"?<div className="day-items">{rows.map(row=>displayItem(row))}</div>:<div className="hour-plot" style={{"--hours":hours.last-hours.first} as CSSProperties}>
              {plotted.map(({row,from,to,lane,lanes})=>displayItem(row,{"--from":from-hours.first,"--duration":to-from,"--lane":lane,"--lanes":lanes} as CSSProperties,to-from))}
              {value===today&&now>=hours.first&&now<hours.last&&<div className="now-line" style={{"--from":now-hours.first} as CSSProperties}/>}
              {view==="day"&&!rows.length&&<Empty text={t("noItems")}/>}
            </div>}
          </section>;
        })}
      </section>}

    </div>
    {items.some(row=>!calendarStart(row))&&<section className="stack unscheduled"><h2>{t("unscheduled")}</h2><div className="pending-items">{items.filter(row=>!calendarStart(row)).map(row=>displayItem(row))}</div></section>}
  </>;
}

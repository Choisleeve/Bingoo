"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Bell, BookOpen, Building2, CalendarDays, ChevronDown, Check, ChevronRight, FolderKanban, Inbox, Layers, UsersRound, LogOut, PanelLeftClose, PanelLeftOpen, Plus, Search, Settings, UserRound, X } from "lucide-react";
import { formatDate, type Locale, type T } from "@/lib/i18n";
import { ofKind, type Entry, type Space } from "@/lib/model";
import { usePopoverDismiss } from "./use-popover-dismiss";
import { Brand } from "./ui";
import { titleOf } from "./client";

export type Page = "calendar" | "inbox" | "projects" | "profile" | "plans";
export const pageUrl = (page: Page) => page === "calendar" ? "/" : "/" + page;
const mainLinks = [
  {label:"calendar", page:"calendar", href:"/", icon:CalendarDays},
  {label:"projects", page:"projects", href:"/projects", icon:Layers},
  {label:"plans", page:"plans", href:"/plans", icon:FolderKanban},
  {label:"inbox", page:"inbox", href:"/inbox", icon:Inbox},
  {label:"settingsPage", page:"profile", href:"/profile?section=settings", icon:Settings}
] as const;
const mobileLinks = [
  mainLinks[0],mainLinks[3],mainLinks[1],mainLinks[2],mainLinks[4]
] as const;

function navigate(event:MouseEvent<HTMLAnchorElement>,href:string,go:(href:string)=>void) {
  if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  event.preventDefault();
  go(href);
}
function spaceLink(href:string,id:string) {
  if(typeof location!=="undefined"&&location.pathname.split("/")[1]==="experience") {
    href="/experience"+(href==="/"?"":href);
    if(new URLSearchParams(location.search).get("explore")==="1")href+=(href.includes("?")?"&":"?")+"explore=1";
  }
  return id?href+(href.includes("?")?"&":"?")+"workspace="+encodeURIComponent(id):href;
}
type WorkspaceProps={spaces:Space[];active:string;choose:(id:string)=>void;newSpace:()=>void;t:T};
function SpacePicker({spaces,active,choose,newSpace,t}:WorkspaceProps) {
  return <div className="chrome-space">
    <label className="chrome-space-select"><Building2 size={19} aria-hidden="true"/><select aria-label={t("space")} value={active} onChange={event=>choose(event.target.value)}>
      {spaces.map(space=><option key={space.id} value={space.id}>{space.personal?t("personalSpace"):space.name}</option>)}
    </select><ChevronDown size={14} aria-hidden="true"/></label>
    <button className="icon" aria-label={t("newSpace")} title={t("newSpace")} onClick={newSpace}><Plus size={17}/></button>
  </div>;
}
function MobileSpacePicker({spaces,active,choose,newSpace,t}:WorkspaceProps) {
  const [open,setOpen]=useState(false);
  usePopoverDismiss(open,".mobile-space-menu",()=>setOpen(false));
  const current=spaces.find(space=>space.id===active);
  return <div className="popover-host mobile-space-menu">
    <button type="button" className="plain mobile-space-trigger" aria-label={t("space")} aria-expanded={open} onClick={()=>setOpen(value=>!value)}>
      <span>{current?.personal?t("personalSpace"):current?.name??t("space")}</span><ChevronDown size={14}/>
    </button>
    {open&&<div className="popover mobile-space-options">
      {spaces.map(space=><button key={space.id} type="button" aria-current={space.id===active?"true":undefined} onClick={()=>{choose(space.id);setOpen(false);}}>
        <Building2 size={16}/><span>{space.personal?t("personalSpace"):space.name}</span>{space.id===active&&<Check size={15}/>}
      </button>)}
      <button type="button" onClick={()=>{newSpace();setOpen(false);}}><Plus size={16}/>{t("newSpace")}</button>
    </div>}
  </div>;
}
export function WorkspaceRail({page,section,collapsed,toggle,unread,go,rail,...spaceProps}:WorkspaceProps&{
  page:Page;section?:string;collapsed:boolean;toggle:()=>void;unread:number;go:(href:string)=>void;rail:(node:HTMLDivElement|null)=>void;
}) {
  const {t}=spaceProps;
  const current = page==="inbox"&&section==="sandbox"?"plans":page==="profile"?section==="memories"?"memories":section==="workspace"?"collaborationSpace":"settingsPage":page;
  return <>
    <aside className="sidebar desktop-rail">
      <div className="rail-brand"><Link href={spaceLink("/",spaceProps.active)} aria-label="Bingoo" onClick={event=>navigate(event,"/",go)}><Brand/><small className="rail-tagline">{t("railTagline")}</small></Link>
        <button className="icon rail-collapse" onClick={toggle} title={t(collapsed?"expandRail":"collapseRail")} aria-label={t(collapsed?"expandRail":"collapseRail")}>{collapsed?<PanelLeftOpen size={17}/>:<PanelLeftClose size={17}/>}</button></div>
      <div className="rail-space"><SpacePicker {...spaceProps}/></div>
      <nav className="main-nav" aria-label="Bingoo">{mainLinks.map(({label,href,icon:Icon})=><a href={spaceLink(href,spaceProps.active)} key={label}
        aria-current={current===label?"page":undefined} title={t(label)} aria-label={t(label)} onClick={event=>navigate(event,href,go)}>
        <Icon size={19}/><span className="nav-label">{t(label)}</span>{label==="inbox"&&unread>0&&<span className="nav-count" aria-hidden="true">{unread}</span>}</a>)}</nav>
      <div className="rail-calendar" ref={rail}/>
      {spaceProps.spaces.length>0&&<section className="rail-spaces">
        <header><h2>{t("mySpaces")}</h2><button className="icon" type="button" aria-label={t("newSpace")} onClick={spaceProps.newSpace}><Plus size={15}/></button></header>
        {spaceProps.spaces.map((space,index)=><button className="rail-space-item" key={space.id} type="button"
          aria-pressed={space.id===spaceProps.active} onClick={()=>spaceProps.choose(space.id)}>
          <span className={"space-dot dot-"+index%3}/><span>{space.personal?t("personalSpace"):space.name}</span>
          {space.id===spaceProps.active&&<Check size={15}/>}
        </button>)}
      </section>}
    </aside>
    <nav className="phone-nav" aria-label="Bingoo">{mobileLinks.map(({label,page:target,href,icon:Icon})=><a href={spaceLink(href,spaceProps.active)} key={label} aria-current={target===page?"page":undefined} onClick={event=>navigate(event,href,go)}>
      <Icon size={20}/><span>{t(label)}</span>{target==="inbox"&&unread>0&&<i className="phone-unread" aria-hidden="true"/>}</a>)}</nav>
  </>;
}
type ToolbarProps=WorkspaceProps&{locale:Locale;userName:string;unread:number;rows:Entry[];go:(href:string)=>void;open:(row:Entry)=>void;logout:()=>void;showGuide?:()=>void;create?:ReactNode};
export function WorkspaceToolbar({locale,userName,unread,rows,go,open,logout,showGuide,create,...spaceProps}:ToolbarProps) {
  const {t}=spaceProps;
  const [query,setQuery]=useState("");
  const [search,setSearch]=useState(false);
  const [account,setAccount]=useState(false);
  const [notifications,setNotifications]=useState(false);
  const input=useRef<HTMLInputElement>(null);
  usePopoverDismiss(account,".account-menu",()=>setAccount(false));
  usePopoverDismiss(notifications,".notifications-menu",()=>setNotifications(false));
  usePopoverDismiss(search,".toolbar-search",()=>setSearch(false));
  useEffect(()=>{
    function key(event:KeyboardEvent) {
      if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==="k") {event.preventDefault();setSearch(true);requestAnimationFrame(()=>input.current?.focus());}
      if(event.key==="Escape"){setSearch(false);setAccount(false);setNotifications(false);}
    }
    window.addEventListener("keydown",key);
    return ()=>window.removeEventListener("keydown",key);
  },[]);
  const results=query.trim()?rows.filter(row=>["event","task","handover","project","memory","team","person"].includes(row.kind)&&
    titleOf(row,t).toLocaleLowerCase(locale).includes(query.trim().toLocaleLowerCase(locale))).slice(0,8):[];
  const select=(row:Entry)=>{
    setQuery("");setSearch(false);
    if(row.kind==="project")go("/projects?target="+row.id);
    else if(row.kind==="team"||row.kind==="person")go("/profile?section=workspace");
    else if(row.kind==="memory")go("/profile?section=memories&target="+row.id);
    else open(row);
  };
  const notices=ofKind(rows,"notification").filter(row=>row.data.category!=="risk").slice(0,6);
  return <header className="workspace-toolbar">
    <div className="toolbar-mobile"><Brand/><MobileSpacePicker {...spaceProps}/></div>
    <div className={"toolbar-search"+(search?" search-open":"")}>
      <button className="icon mobile-search" onClick={()=>{setSearch(true);requestAnimationFrame(()=>input.current?.focus());}} aria-label={t("workspaceSearch")}><Search size={18}/></button>
      <form className="toolbar-search-form" role="search" onSubmit={event=>{event.preventDefault();if(results[0])select(results[0]);}}>
        <Search size={17} aria-hidden="true"/><input ref={input} type="search" value={query} placeholder={t("workspaceSearch")} aria-label={t("workspaceSearch")} onFocus={()=>setSearch(true)} onChange={event=>setQuery(event.target.value)}/>
        <kbd aria-hidden="true">⌘K</kbd><button type="button" className="icon search-close" aria-label={t("close")} onClick={()=>setSearch(false)}><X size={16}/></button>
      </form>
      {search&&query.trim()&&<div className="popover search-results">{results.length?results.map(row=><button key={row.id} onClick={()=>select(row)}><strong>{titleOf(row,t)}</strong><small>{t(row.kind)}</small></button>):<p className="muted">{t("searchEmpty")}</p>}</div>}
    </div>
    <div className="toolbar-actions">{create}
      <div className="popover-host notifications-menu">
        <button className="icon toolbar-bell" title={t("notifications")} aria-label={t("notifications")} aria-expanded={notifications}
          onClick={()=>{setNotifications(value=>!value);setSearch(false);setAccount(false);}}><Bell size={19}/>{unread>0&&<i aria-hidden="true"/>}</button>
        {notifications&&<div className="popover notification-popover"><header><strong>{t("notifications")}</strong>
          <button className="plain" onClick={()=>{setNotifications(false);go("/inbox?section=action");}}>{t("actionInbox")}<ChevronRight size={13}/></button></header>
          {notices.length>0?<ul>{notices.map(item=>{
            const target=rows.find(row=>row.id===item.data.target);
            return <li key={item.id}><button type="button" onClick={()=>{setNotifications(false);go("/inbox?section=action&notice="+item.id);}}>
              <span className="notice-popover-icon"><Bell size={15}/></span><span><strong>{t(String(item.data.category))}</strong>{target&&<small>{titleOf(target,t)}</small>}</span>
              <small>{formatDate(item.created_at,locale,{hour:"2-digit",minute:"2-digit"})}</small>
            </button></li>;
          })}</ul>:<p className="muted">{t("empty")}</p>}
        </div>}
      </div>
      <div className="popover-host account-menu">
        <button className="account-trigger" aria-label={t("accountMenu")} aria-expanded={account} onClick={()=>{setAccount(value=>!value);setSearch(false);setNotifications(false);}}><span className="avatar">{Array.from(userName)[0]?.toUpperCase()}</span><ChevronDown size={13}/></button>
        {account&&<div className="popover account-popover"><strong>{userName}</strong>
          <button onClick={()=>{go("/profile?section=workspace");setAccount(false);}}><UsersRound size={16}/>{t("collaborationSpace")}</button>
          <button onClick={()=>{go("/profile?section=memories");setAccount(false);}}><BookOpen size={16}/>{t("memories")}</button>
          <button className="phone-create-space" onClick={()=>{setAccount(false);spaceProps.newSpace();}}><Plus size={16}/>{t("newSpace")}</button>
          <button onClick={()=>{go("/profile?section=settings");setAccount(false);}}><UserRound size={16}/>{t("settings")}</button>
          {showGuide&&<button type="button" onClick={()=>{setAccount(false);showGuide();}}><BookOpen size={16}/>{t("useGuide")}</button>}
          <button onClick={()=>{go("/inbox?section=action");setAccount(false);}}><Bell size={16}/>{t("notifications")}</button>
          <button className="popover-danger" onClick={()=>{setAccount(false);logout();}}><LogOut size={16}/>{t("logout")}</button></div>}
      </div>
    </div>
  </header>;
}

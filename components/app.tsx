"use client";
import { useCallback,useEffect,useRef,useState } from "react";
import {FillDialog} from "./fill-dialog";
import {Sparkles} from "lucide-react";
import { AssistantLauncher } from "./assistant-mascot";
import { ArrowLeft, Layers3, Plus, CircleHelp, ChevronDown, CalendarDays, ListTodo, ArrowLeftRight, FolderKanban } from "lucide-react";
import { isLocale,translate,type Locale } from "@/lib/i18n";
import { ofKind,type Entry,type Space } from "@/lib/model";
import { api,errorCode,type Actions,type Simulation,type EditorSeed,type Session,type Snapshot } from "./client";
import { Assistant } from "./assistant";
import { Calendar } from "./calendar";
import { Editor,ProgressForm } from "./editor";
import { DraftReview, Inbox } from "./inbox";
import { CalendarPlanDetail } from "./calendar-plan";
import { PortfolioDetail } from "./portfolio";
import { SchedulePlans } from "./schedule-plans";
import { Profile } from "./profile";
import { Projects } from "./projects";
import { RecordDetail } from "./records";
import { Brand,Dialog,Language,Notice,Status } from "./ui";

import { usePopoverDismiss } from "./use-popover-dismiss";
import { useToast } from "./toast";
import { WorkspaceRail, WorkspaceToolbar, type Page } from "./workspace-chrome";
import { GuidedPanel,GuidedWelcome } from "./guided-experience";
import {NovaBriefing,NovaToolbar} from "./nova-experience";
import {novaDay,novaGuideDay,type NovaPhase} from "@/lib/nova-days";
import { ProductGuide,type GuideDestination } from "./product-guide";
import type { GuidedState } from "@/lib/guided-experience";
import {dateKey} from "@/lib/holidays";

type InstallEvent=Event&{prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>};
type WorkspaceRoute={page:Page;invite?:string;notice?:string;section?:string;target?:string;oauthError?:string;guestHref?:string};

function routeFrom(url:URL):WorkspaceRoute {
  const parts=url.pathname.split("/").filter(Boolean);
  const [segment,token]=parts[0]==="experience"?parts.slice(1):parts;
  const param=(name:string)=>url.searchParams.get(name)??undefined;
  return {
    page:segment==="inbox"||segment==="projects"||segment==="profile"||segment==="plans"?segment:"calendar",
    invite:segment==="invite"?token:undefined,notice:param("notice"),section:param("section"),target:param("target"),
    oauthError:["oauthFailed","oauthUnavailable"].includes(param("oauth")??"")?param("oauth"):undefined,
  };
}
const selectedWorkspace=()=>new URLSearchParams(location.search).get("workspace");

function preference(key:string,value?:string|null) {
  try {
    if(value===undefined)return localStorage.getItem(key);
    if(value===null)localStorage.removeItem(key);
    else localStorage.setItem(key,value);
  } catch {
    // Storage can be unavailable in a private or embedded browser.
  }
  return null;
}

function useAppearance(guided=false) {
  const scope=guided?"guide":"cb";
  const [locale,setLocale]=useState<Locale>("zh-CN");
  const [theme,setTheme]=useState<"light"|"dark">("light");
  const [install,setInstall]=useState<InstallEvent|null>(null);
  useEffect(()=>{
    const frame=requestAnimationFrame(()=>{
      const stored=preference(scope+"-locale"),color=preference(scope+"-theme");
      if(isLocale(stored))setLocale(stored);
      if(color==="dark")setTheme("dark");
    });
    const listener=(event:Event)=>{event.preventDefault();setInstall(event as InstallEvent);};
    window.addEventListener("beforeinstallprompt",listener);
    if("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(()=>{});
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener("beforeinstallprompt",listener);};
  },[scope]);
  useEffect(()=>{document.documentElement.lang=locale;},[locale]);
  useEffect(()=>{document.documentElement.dataset.theme=theme;},[theme]);
  const changeLocale=(value:Locale)=>{setLocale(value);preference(scope+"-locale",value);};
  const changeTheme=(value:"light"|"dark")=>{setTheme(value);preference(scope+"-theme",value);};
  return {locale,theme,install,changeLocale,changeTheme};
}
function AuthScreen({session,appearance,onAuth,error:initialError,invite,guestHref}:{session:Session;appearance:ReturnType<typeof useAppearance>;onAuth:()=>Promise<void>;error?:string;invite?:string;guestHref?:string}) {
  const {locale,changeLocale}=appearance,t=translate(locale);
  const [mode,setMode]=useState(invite?"register":"login"),[busy,setBusy]=useState(false),[error,setError]=useState(initialError??"");
  const [mobileForm,setMobileForm]=useState(Boolean(invite||initialError));
  const heading=useRef<HTMLHeadingElement>(null);
  const getStarted=useRef<HTMLButtonElement>(null);
  function openForm(next:"login"|"register") {
    setMode(next);setError("");setMobileForm(true);
    requestAnimationFrame(()=>heading.current?.focus());
  }
  function backToWelcome() {
    setMobileForm(false);setError("");
    requestAnimationFrame(()=>getStarted.current?.focus());
  }
  return <main className="auth-shell" data-mobile-welcome={!mobileForm||undefined}>
    <section className="auth-presentation">
      <Brand/>
      <div className="auth-message"><h1>{t("tagline")}</h1><p>{t("welcomeCopy")}</p>
        <div className="auth-diagram" aria-hidden="true"><div className="auth-route hk-route"/><div className="auth-route sz-route"/><div className="auth-connection"/>
          <span className="city-pin pin-sz"><i/>{t("SZ")}</span><span className="city-pin pin-hk"><i/>{t("HK")}</span>
          <span className="bridge-icon"><Layers3 size={26}/></span>
        </div>
      </div>
    </section>
    <section className="auth-welcome">
      <span className="auth-welcome-icon" aria-hidden="true"/>
      <h1 className="auth-welcome-wordmark" aria-label="Bingoo"/>
      <div className="auth-welcome-actions">
        <button type="button" className="primary" ref={getStarted} onClick={()=>openForm("register")}>{t("authGetStarted")}</button>
        <button type="button" className="auth-welcome-login" onClick={()=>openForm("login")}>{t("authHaveAccount")}</button>
        {guestHref&&<a href={guestHref} className="button ghost">{t("guestSignIn")}</a>}
      </div>
      <footer><Language locale={locale} change={changeLocale} t={t}/></footer>
    </section>
    <section className="auth-entry"><div className="auth-language">
      {!invite&&<button type="button" className="icon auth-entry-back" onClick={backToWelcome} aria-label={t("authBack")} disabled={busy}><ArrowLeft size={20}/></button>}
      <Language locale={locale} change={changeLocale} t={t}/>
    </div>
      <div className="auth-form"><div className="auth-brand-mobile"><Brand/></div>
        <h2 ref={heading} tabIndex={-1}>{t(mode==="login"?"welcome":"createAccount")}</h2>
        {invite&&<Notice icon={<CircleHelp size={16} aria-hidden="true"/>}>{t("inviteIdentity")}</Notice>}
        <form className="stack" onSubmit={async event=>{
          event.preventDefault();const data=new FormData(event.currentTarget);setBusy(true);setError("");
          try {await api(mode,{email:data.get("email"),password:data.get("password"),...(mode==="register"?{name:data.get("name")}: {})});await onAuth();}
          catch(error){setError(errorCode(error));}
          finally{setBusy(false);}
        }}>
          {mode==="register"&&<label>{t("name")}<input name="name" autoComplete="name" maxLength={160} required/></label>}
          <label>{t("email")}<input name="email" type="email" autoComplete="email" maxLength={254} required/></label>
          <label>{t("password")}<input name="password" type="password" autoComplete={mode==="login"?"current-password":"new-password"} minLength={mode==="register"?10:1} maxLength={128} placeholder={mode==="register"?t("minPassword"):undefined} required/></label>
          <Status error={error} status={busy?"requestPending":""} t={t}/>
          <button className="primary" disabled={busy}>{t(mode==="login"?"signIn":"register")}</button>
        </form>
        <div className="auth-options">{session.oauth&&<button className="secondary" onClick={()=>location.assign(new URL("/api/oauth/start",location.origin))}>{t("zhihuLogin")}</button>}
          <button className="ghost" onClick={()=>{setMode(mode==="login"?"register":"login");setError("");}}>{t(mode==="login"?"register":"signIn")}</button>
          {guestHref&&!invite&&<a href={guestHref} className="button secondary">{t("guestSignIn")}</a>}
        </div>
      </div>
    </section>
  </main>;
}
export function GuestApp({token}:{token:string}) {
  const appearance=useAppearance(),t=translate(appearance.locale);
  const [task,setTask]=useState<{title:string;city:string}|null>(null),[error,setError]=useState("");
  const [request,setRequest]=useState<{id:string;payload:string}|null>(null);
  useEffect(()=>{void api<{title:string;city:string}>("guest/"+token).then(setTask).catch(error=>setError(errorCode(error)));},[token]);
  return <main className="guest-shell">
    <header><Brand/><Language t={t} locale={appearance.locale} change={appearance.changeLocale}/></header>
    <section className="surface form-panel stack"><h1>{t("guestTitle")}</h1>
      <Status error={error} status={!task&&!error?"loading":""} t={t}/>
      {task&&<><h2>{task.title}</h2><p className="muted">{t(task.city)} · {t("guestNotice")}</p>
        <ProgressForm t={t} label={t("submit")} submit={async data=>{
          const payload=JSON.stringify(data);
          const id=request?.payload===payload?request.id:crypto.randomUUID();
          setRequest({id,payload});
          await api("guest/"+token,{requestId:id,progress:data});
        }}/></>}
    </section>
  </main>;
}
function VerifyEmail({address,locale,changeLocale,reload,logout}:{address:string;locale:Locale;changeLocale:(locale:Locale)=>void;reload:()=>Promise<void>;logout:()=>Promise<void>}) {
  const t=translate(locale);
  const [verification,setVerification]=useState("");
  const [status,setStatus]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    const read=()=>setVerification(new URLSearchParams(location.hash.slice(1)).get("verify")??"");
    const frame=requestAnimationFrame(read);
    window.addEventListener("hashchange",read);
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener("hashchange",read);};
  },[]);
  async function perform(action:"send"|"verify") {
    setBusy(true);setStatus("");setError("");
    try {
      await api("email/"+action,action==="verify"?{token:verification}:{locale});
      if(action==="verify") {history.replaceState(null,"",location.pathname+location.search);await reload();}
      else setStatus("verificationSent");
    } catch(error){setError(errorCode(error));}
    finally{setBusy(false);}
  }
  return <main className="guest-shell"><header><Brand/><Language locale={locale} change={changeLocale} t={t}/></header>
    <section className="surface form-panel stack"><h1>{t("verifyEmail")}</h1><p>{address}</p>
      <Status t={t} error={error} status={status}/>
      <button className="primary" disabled={busy} onClick={()=>void perform(verification?"verify":"send")}>{t(verification?"verifyEmail":"sendVerification")}</button>
      <button className="ghost" onClick={()=>void logout().catch(error=>setError(errorCode(error)))}>{t("logout")}</button>
    </section></main>;
}

export function GuidedBingoo({free,guestEntrance=false,resumeExisting=false,...route}:WorkspaceRoute&{free:boolean;guestEntrance?:boolean;resumeExisting?:boolean}) {
  const [entry,setEntry]=useState<GuidedState>();
  const [explore,setExplore]=useState(free);
  const [booting,setBooting]=useState(guestEntrance||resumeExisting);
  const [guestError,setGuestError]=useState("");
  const appearance=useAppearance(true);
  const start=useCallback(async(reset=false,exploreMode=free,resume=false)=>{
    const result=await api<{workspace:string}>("experience/start",{reset,free:exploreMode,resume});
    const next=await api<GuidedState>("experience/progress");
    const url=new URL(location.href);
    const workspace=new URLSearchParams({workspace:result.workspace});
    if(exploreMode)workspace.set("explore","1");
    url.search=workspace.toString();
    if(reset||guestEntrance)url.pathname="/experience";
    history.replaceState(null,"",url);
    setExplore(exploreMode);
    setEntry(next);
  },[free,guestEntrance]);
  const restore=useCallback(async()=>{
    setBooting(true);setGuestError("");
    try{await start(false,free,!guestEntrance);}
    catch(error){setGuestError(errorCode(error));}
    finally{setBooting(false);}
  },[free,guestEntrance,start]);
  useEffect(()=>{
    if(!guestEntrance&&!resumeExisting)return;
    const timer=setTimeout(()=>void restore(),0);
    return ()=>clearTimeout(timer);
  },[guestEntrance,resumeExisting,restore]);
  return entry?<Bingoo key={entry.workspace} {...route} guide={entry} explore={explore} switchExplore={next=>{
    setExplore(next);
    const url=new URL(location.href);
    if(next)url.searchParams.set("explore","1");else url.searchParams.delete("explore");
    history.replaceState(null,"",url);
  }} resetGuide={()=>start(true,explore)}/>:guestEntrance||resumeExisting||booting?<main className="loading-shell"><Status t={translate(appearance.locale)} error={guestError} status={booting?"loading":""}/>
    {guestError&&<button className="secondary" onClick={()=>void restore()}>{translate(appearance.locale)("tryAgain")}</button>}</main>:
    <GuidedWelcome locale={appearance.locale} change={appearance.changeLocale} free={free} start={start} guestEntrance={guestEntrance}/>;
}

export function Bingoo({guide,explore=false,switchExplore,resetGuide,...initialRoute}:WorkspaceRoute&{
  guide?:GuidedState;explore?:boolean;switchExplore?:(next:boolean)=>void;resetGuide?:()=>Promise<void>;
}) {
  const [route,setRoute]=useState(initialRoute);
  const {page,invite,notice,oauthError,section,target}=route;
  const [guideVisit,setGuideVisit]=useState(guide);
  const [timelineRequest,setTimelineRequest]=useState<{source:"toolbar"|"brief";busy:boolean;error:string}>({source:"toolbar",busy:false,error:""});
  const appearance=useAppearance(Boolean(guide)),{locale,changeLocale,theme,changeTheme,install}=appearance,t=translate(locale);
  const appearanceScope=guide?"guide":"cb";
  const [session,setSession]=useState<Session|null>(null),[spaces,setSpaces]=useState<Space[]>([]),[active,setActive]=useState("");
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[error,setError]=useState(""),[assistant,setAssistant]=useState(false);
  const [agentSeed,setAgentSeed]=useState<(import("./client").AgentSeed&{workspace:string;nonce:number})>();
  const [agentRequests,setAgentRequests]=useState(0);
  const [productGuide,setProductGuide]=useState(false);
  const [portfolioGuide,setPortfolioGuide]=useState(0);
  const [assistantTab,setAssistantTab]=useState<{tab:"summary"|"agentGoals";nonce:number}>();
  const [sessionError,setSessionError]=useState("");
  const [spacesReady,setSpacesReady]=useState(false),[spacesError,setSpacesError]=useState("");
  const [workspaceError,setWorkspaceError]=useState(""),[workspaceAttempt,setWorkspaceAttempt]=useState(0);
  const [collapsed,setCollapsed]=useState(false),[rail,setRail]=useState<HTMLDivElement|null>(null),[createMenu,setCreateMenu]=useState(false);
  const [fillSpace,setFillSpace]=useState<string|null>(null);
  usePopoverDismiss(createMenu,".global-create",()=>setCreateMenu(false));
  const [calendarContext,setCalendarContext]=useState<{date?:string;project?:string|null}>({});
  const [simulation,setSimulation]=useState<Simulation|null>(null);
  const [spaceDialog,setSpaceDialog]=useState(false),[setup,setSetup]=useState(false),[editor,setEditor]=useState<EditorSeed|null>(null),[detail,setDetail]=useState<Entry|null>(null);
  const [busy,setBusy]=useState(false),[inviteDone,setInviteDone]=useState(false);
  const toast=useToast();
  const restoreAssistantFocus=useRef(false);
  const takeAssistantFocus=useCallback(()=>{
    const restore=restoreAssistantFocus.current;
    restoreAssistantFocus.current=false;
    return restore;
  },[]);
  const selectWorkspace=useCallback((id:string)=>{
    setActive(id);
    if(id)preference(appearanceScope+"-space",id);
  },[appearanceScope]);

  function navigate(href:string,replace=false,workspace=active) {
    const url=new URL(href,location.origin);
    if(guide){
      url.pathname="/experience"+(url.pathname==="/"?"":url.pathname);
      if(explore)url.searchParams.set("explore","1");
    }
    if(workspace&&!url.searchParams.has("workspace"))url.searchParams.set("workspace",workspace);
    if(url.href===location.href)return;
    window.history[replace?"replaceState":"pushState"](null,"",url.href);
    setRoute(routeFrom(url));
    setCreateMenu(false);setDetail(null);setEditor(null);setSimulation(null);
    window.scrollTo(0,0);
  }
  useEffect(()=>{
    const onBack=()=>{setRoute(routeFrom(new URL(location.href)));setCreateMenu(false);setDetail(null);setEditor(null);setSimulation(null);};
    window.addEventListener("popstate",onBack);
    return ()=>window.removeEventListener("popstate",onBack);
  },[]);

  const loadSpaces=useCallback(async(preferred?:string)=>{
    const list=await api<Space[]>("spaces");
    const url=new URL(location.href);
    const explicit=preferred??url.searchParams.get("workspace");
    const prior=explicit??preference(appearanceScope+"-space");
    const next=list.find(item=>item.id===prior)?.id??list.find(item=>!item.personal)?.id??list[0]?.id??"";
    setSpaces(list);selectWorkspace(next);setSpacesReady(true);setSpacesError("");
    if(explicit&&explicit!==next)setError("spaceUnavailable");
    if(next&&url.searchParams.get("workspace")!==next) {
      url.searchParams.set("workspace",next);
      window.history.replaceState(null,"",url.href);
    }
  },[selectWorkspace,setError,appearanceScope]);
  const refreshSpaces=useCallback(async()=>{
    setSpacesError("");
    await loadSpaces().catch(error=>setSpacesError(errorCode(error)));
  },[loadSpaces]);
  const load=useCallback(async()=>{
    const current=await api<Session>("session");
    setSession(current);
    if(current.user) window.dispatchEvent(new CustomEvent("cb-session-appearance",{detail:{
      locale:preference(appearanceScope+"-locale")??current.user.settings.locale,
      theme:preference(appearanceScope+"-theme")??current.user.settings.theme
    }}));
    if(current.user&&(!current.emailRequired||!current.user.email||current.user.emailVerified))await refreshSpaces();
  },[refreshSpaces,appearanceScope]);
  const retrySession=useCallback(()=>{
    setSessionError("");
    void load().catch(error=>setSessionError(errorCode(error)));
  },[load]);
  useEffect(()=>{
    const update=(event:Event)=>{
      const settings=(event as CustomEvent).detail;
      if(isLocale(settings.locale))changeLocale(settings.locale);
      if(settings.theme==="dark"||settings.theme==="light")changeTheme(settings.theme);
    };
    window.addEventListener("cb-session-appearance",update);
    const frame=requestAnimationFrame(retrySession);
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener("cb-session-appearance",update);};
    // Appearance setters read no reactive values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[retrySession]);
  useEffect(()=>{
    const recover=()=>{
      if(sessionError)retrySession();
      else if(spacesError)void refreshSpaces();
    };
    window.addEventListener("online",recover);
    window.addEventListener("pageshow",recover);
    return ()=>{window.removeEventListener("online",recover);window.removeEventListener("pageshow",recover);};
  },[sessionError,spacesError,retrySession,refreshSpaces]);
  useEffect(()=>{const frame=requestAnimationFrame(()=>setCollapsed(preference("cb-rail")==="compact"||(!preference("cb-rail")&&window.matchMedia("(max-width: 1100px)").matches)));return ()=>cancelAnimationFrame(frame);},[]);
  useEffect(()=>{
    if(!spacesReady)return;
    const selectFromHistory=()=>{
      const id=new URLSearchParams(location.search).get("workspace");
      if(id&&spaces.some(item=>item.id===id)){selectWorkspace(id);setWorkspaceError("");}
    };
    window.addEventListener("popstate",selectFromHistory);
    return ()=>window.removeEventListener("popstate",selectFromHistory);
  },[spaces,spacesReady,selectWorkspace]);
  const receiveSnapshot=useCallback((incoming:Snapshot)=>setSnapshot(previous=>{
    if(previous?.space.id!==incoming.space.id)return incoming;
    if(previous.space.revision>incoming.space.revision)return previous;
    return incoming;
  }),[]);
  useEffect(()=>{
    if(!active||!session?.user)return;
    let cancelled=false, running=false;
    const fetchWorkspace=async()=>{
      if(running)return;
      running=true;
      try {
        const incoming=await api<Snapshot>("workspace/"+active);
        if(!cancelled&&selectedWorkspace()===active){receiveSnapshot(incoming);setWorkspaceError("");}
      } catch(error){
        if(!cancelled&&selectedWorkspace()===active){
          const code=errorCode(error);
          if(code==="forbidden"||code==="signInRequired")setSnapshot(null);
          setWorkspaceError(code);
        }
      }
      finally{running=false;}
    };
    const sync=()=>{if(!document.hidden)void fetchWorkspace();};
    void fetchWorkspace();
    const timer=window.setInterval(sync,5000);
    document.addEventListener("visibilitychange",sync);
    window.addEventListener("online",sync);
    window.addEventListener("focus",sync);
    window.addEventListener("pageshow",sync);
    return ()=>{cancelled=true;clearInterval(timer);document.removeEventListener("visibilitychange",sync);window.removeEventListener("online",sync);window.removeEventListener("focus",sync);window.removeEventListener("pageshow",sync);};
  },[active,session?.user,workspaceAttempt,receiveSnapshot]);
  const updateLocale=(value:Locale)=>{
    changeLocale(value);
    if(session?.user)void api("settings",{locale:value}).catch(error=>setError(errorCode(error)));
  };
  const updateTheme=(value:"light"|"dark")=>{
    changeTheme(value);
    if(session?.user)void api("settings",{theme:value}).catch(error=>setError(errorCode(error)));
  };
  const choose=async (id:string)=>{
    if(id===active&&snapshot?.space.id===id)return;
    setCreateMenu(false);setCalendarContext({});setEditor(null);setDetail(null);setSnapshot(null);setError("");setWorkspaceError("");
    if(spaces.some(space=>space.id===id)) {
      selectWorkspace(id);
      if(id===active)setWorkspaceAttempt(attempt=>attempt+1);
    } else await loadSpaces(id);
    const url=new URL(location.href);
    url.searchParams.set("workspace",id);
    window.history.replaceState(null,"",url.href);
  };
  const act:Actions["act"]=async (command,body)=>{
    if(command==="advice"&&(body as {mode?:string}|null)?.mode==="agent"||command==="insight"&&(body as {consent?:boolean}|null)?.consent){
      setAgentRequests(count=>count+1);
      try{return await perform();}
      finally{setAgentRequests(count=>count-1);}
    }
    return perform();
    async function perform(){
    const reply=await api<unknown>("workspace/"+active+"/"+command,body);
    if(command!=="resetDemo"&&!["candidates","editCandidate","cityWindows"].includes(command)&&!(command==="insight"&&!(body as {consent?:boolean})?.consent)){
      try {
        const updated=await api<Snapshot>("workspace/"+active);
        if(selectedWorkspace()===active){
          receiveSnapshot(updated);setWorkspaceError("");
          if(command==="rename")await loadSpaces(active);
        }
      } catch(error){
        if(selectedWorkspace()===active)setWorkspaceError(errorCode(error));
      }
    }
    if(command==="save"||command==="remove"||command==="confirmDraft"||command==="applyOverlap")toast(t(command==="remove"?"removed":"saved"));
    return reply;
    }
  };
  const logout=async()=>{
    if(guide){location.assign(new URL("/",location.origin));return;}
    if("serviceWorker" in navigator) {
      const registration=await navigator.serviceWorker.getRegistration().catch(()=>undefined);
      const subscription=await registration?.pushManager?.getSubscription().catch(()=>undefined);
      if(subscription) {
        await api("push/remove",{endpoint:subscription.endpoint}).catch(()=>{});
        await subscription.unsubscribe().catch(()=>{});
      }
    }
    await api("logout",{});
    setSnapshot(null);setSpaces([]);setSpacesReady(false);selectWorkspace("");setDetail(null);setEditor(null);setWorkspaceError("");setSpacesError("");
    preference("cb-space",null);
    setSession(await api<Session>("session"));
    navigate("/",true,"");
  };
  if(!session)return <main className="loading-shell"><Brand/>{sessionError
    ? <><Status error={sessionError} t={t}/><button className="secondary" onClick={retrySession}>{t("tryAgain")}</button></>
    : <div className="startup-wait">
      <div className="delayed-loading"><Status status="loading" t={t}/></div>
      <div className="startup-recovery"><Status error="loadTimeout" t={t}/><a href="">{t("tryAgain")}</a></div>
    </div>}</main>;
  if(!session.user)return <AuthScreen session={session} appearance={appearance} onAuth={load} error={oauthError} invite={invite} guestHref={initialRoute.guestHref}/>;
  if(session.emailRequired&&session.user.email&&!session.user.emailVerified)return <VerifyEmail address={session.user.email} locale={locale} changeLocale={changeLocale} reload={load} logout={logout}/>;
  const current=snapshot?.space.id===active?snapshot:null;
  const actions:Actions|null=current?{snapshot:current,t,locale,user:session.user,act,startAgent:seed=>{setDetail(null);setEditor(null);setAssistant(true);setAgentSeed(previous=>({...seed,workspace:active,nonce:(previous?.nonce??0)+1}));},edit:seed=>{setDetail(null);setEditor(seed);},open:row=>{setSimulation(null);setEditor(null);setDetail(row);},simulate:(row,intent={origin:"manual"})=>{setSimulation(intent);setEditor(null);setDetail(row);}}:null;
  const unread=current?ofKind(current.rows,"notification").filter(row=>row.data.read!==true&&row.data.category!=="risk").length:0;
  const selected=spaces.find(item=>item.id===active);
  const latest=detail?current?.rows.find(row=>row.id===detail.id):null;
  const proposalKind=latest?.kind==="proposal"?(latest as Entry<"proposal">).data.planKind:undefined;
  const newSpace=async(demo:boolean,name?:string)=>{
    setBusy(true);setError("");
    try {const result=await api<{id:string}>("spaces",{name,demo,locale});await choose(result.id);setSpaceDialog(false);setSetup(false);}
    catch(error){setError(errorCode(error));}
    finally{setBusy(false);}
  };
  const go=(href:string)=>navigate(href);
  const refreshGuidedSpace=async()=>receiveSnapshot(await api<Snapshot>("workspace/"+active));
  async function updateTimeline(source:"toolbar"|"brief",operation:()=>Promise<GuidedState|void>) {
    setTimelineRequest({source,busy:true,error:""});
    try {
      const next=await operation();
      if(next){setGuideVisit(next);await refreshGuidedSpace();}
      setTimelineRequest({source,busy:false,error:""});
      return true;
    } catch(error){setTimelineRequest({source,busy:false,error:errorCode(error)});return false;}
  }
  const changeTimeline=(source:"toolbar"|"brief",day:string,phase:NovaPhase)=>
    updateTimeline(source,()=>api<GuidedState>("experience/progress",{action:"date",day,phase}));
  function resumeGuidedVisit() {
    if(!guideVisit||!switchExplore)return;
    const {step}=guideVisit;
    const day=step<=2?novaGuideDay:step<5?novaDay(17):novaDay(18);
    const phase=step===2?"daytime":step===5?"evening":"morning";
    void changeTimeline("toolbar",day,phase).then(ok=>{if(ok){setAssistant(false);switchExplore(false);}});
  }
  function visitGuide(target:GuideDestination) {
    setProductGuide(false);
    if(target==="brief"||target==="goals"){
      setAssistantTab(previous=>({tab:target==="brief"?"summary":"agentGoals",nonce:(previous?.nonce??0)+1}));
      setAssistant(true);
    }else if(target==="joint"){
      setPortfolioGuide(previous=>previous+1);
      go("/plans?section=portfolio");
    }
    else go(target==="calendar"?"/":"/"+target);
  }
  const guidedContent=actions&&guideVisit&&resetGuide&&switchExplore&&(explore?<NovaToolbar visit={guideVisit} actions={actions} busy={timelineRequest.busy}
    error={timelineRequest.source==="toolbar"?timelineRequest.error:""} change={(day,phase)=>void changeTimeline("toolbar",day,phase)}
    reset={()=>void updateTimeline("toolbar",resetGuide)} guide={resumeGuidedVisit}/>:
    <GuidedPanel visit={guideVisit} setVisit={setGuideVisit} actions={actions} switchExplore={switchExplore} reset={resetGuide}
      available={session.ai} refresh={refreshGuidedSpace}/>);
  const spaceProps={t,spaces,active,choose:(id:string)=>void choose(id).catch(error=>setError(errorCode(error))),newSpace:()=>setSpaceDialog(true)};
  return <div className={`app-shell ${collapsed?"compact-rail":""}`}>
    <WorkspaceRail {...spaceProps} page={page} section={section} collapsed={collapsed} toggle={()=>{preference("cb-rail",collapsed?"wide":"compact");setCollapsed(!collapsed);}}
      unread={unread} go={go} rail={setRail}/>
    <WorkspaceToolbar key={"toolbar-"+active} {...spaceProps} locale={locale} userName={session.user.name} unread={unread} go={go} rows={current?.rows??[]}
      showGuide={actions&&(!guide||explore)?()=>setProductGuide(true):undefined}
      open={row=>actions?.open(row)} logout={()=>void logout().catch(error=>setError(errorCode(error)))} create={actions&&<div className="popover-host global-create">
        <button className="primary" aria-label={t("newItem")} aria-expanded={createMenu} onClick={()=>setCreateMenu(!createMenu)}><Plus size={17}/><span>{t("newItem")}</span><ChevronDown size={13}/></button>
        {createMenu&&<div className="popover"><button onClick={()=>{setFillSpace(active);setCreateMenu(false);}}><Sparkles size={16}/>{t("fillAI")}</button>{([["event",CalendarDays],["task",ListTodo],["handover",ArrowLeftRight],["project",FolderKanban]] as const).filter(([kind])=>kind!=="project"||current?.space.role!=="member")
          .map(([kind,Icon])=><button key={kind} onClick={()=>{actions.edit({kind,...(page==="calendar"&&kind!=="project"?calendarContext:{})});setCreateMenu(false);}}><Icon size={16}/>{t(kind)}</button>)}</div>}
      </div>}/>
    <main key={page} className="workspace" id="main-content">
      {selected?.demo&&<div className="workspace-label"><span className="pill">{t("demo")}</span></div>}
      {!error&&oauthError&&<Status error={oauthError} t={t}/>}
      {!(spaceDialog||setup||(invite&&!inviteDone))&&<Status error={error} t={t}/>}
      {!actions?<div className="loading-shell">{spacesError||workspaceError
        ? <><Status error={spacesError||workspaceError} t={t}/><button className="secondary" onClick={()=>{
          if(spacesError)void refreshSpaces();
          else {setWorkspaceError("");setWorkspaceAttempt(attempt=>attempt+1);}
        }}>{t("tryAgain")}</button></>
        : active||!spacesReady?<div className="delayed-loading"><Status status="loading" t={t}/></div>:<Status status="noWorkspace" t={t}/>}</div>:<>
        {workspaceError&&<Status error={workspaceError} t={t}/>}
        {explore&&page!=="calendar"&&guidedContent}
        {!invite&&current?.space.personal&&!current.rows.length&&page==="calendar"&&<div className="onboarding">
          <button className="ghost" onClick={()=>void newSpace(true)} disabled={busy}>{t("loadDemo")}</button>
          <button className="ghost" onClick={()=>setSetup(true)}>{t("newSpace")}</button>
          <button className="ghost" onClick={()=>setProductGuide(true)}>{t("useGuide")}</button>
        </div>}
        {page==="calendar"&&<Calendar key={active} actions={actions} rail={rail} onSelection={setCalendarContext} initialDay={guide?dateKey(actions.snapshot.now):undefined} topContent={explore?guidedContent:undefined}/>}
        {(page==="plans"||page==="inbox"&&section==="sandbox")&&<SchedulePlans key={active+String(section)+portfolioGuide} actions={actions} openPortfolio={section==="portfolio"}/>}
        {page==="inbox"&&section!=="sandbox"&&<Inbox key={active+String(notice)+section} actions={actions} available={session.ai} initialNotice={notice} section={section}/>}
        {page==="projects"&&(section==="import"
          ?<Inbox key={active+"import"} actions={actions} available={session.ai} reportMode backToProjects={()=>go("/projects")}/>
          :<Projects key={active+String(target)} target={target} actions={actions} importReport={()=>go("/projects?section=import")}/>)}
        {page==="profile"&&<Profile key={active+String(section)+String(target)} initialTab={section} target={target} actions={actions} session={session} changeLocale={updateLocale} setTheme={updateTheme} theme={theme} install={install} logout={logout} choose={choose}/>}
      </>}
    </main>
    {!explore&&guidedContent}
    {actions&&fillSpace===active&&<FillDialog actions={actions} available={session.ai} project={page==="calendar"?calendarContext.project:null} close={()=>setFillSpace(null)}/>}
    {actions&&<Assistant key={"assistant-"+session.user.id+"-"+active} actions={actions} visible={assistant} agentSeed={agentSeed?.workspace===active?agentSeed:undefined} tabRequest={assistantTab} close={()=>{restoreAssistantFocus.current=true;setAssistant(false);}} available={session.ai} working={agentRequests>0}
      briefing={guideVisit?.scenario?<NovaBriefing visit={guideVisit} actions={actions} busy={timelineRequest.busy}
        error={timelineRequest.source==="brief"?timelineRequest.error:""} available={session.ai} allowPhaseChange={explore}
        change={(day,phase)=>void changeTimeline("brief",day,phase)}
        research={()=>void updateTimeline("brief",()=>api<GuidedState>("experience/progress",{action:"researchDay"}))}/>:undefined}/>}
    {actions&&<AssistantLauncher label={t("AI")} hidden={assistant} working={agentRequests>0} risk={Boolean(current?.risks.length)}
      restoreFocus={takeAssistantFocus} open={()=>setAssistant(true)}/>}
    {actions&&editor&&<Editor seed={editor} actions={actions} close={()=>setEditor(null)}/>}
    {actions&&productGuide&&<ProductGuide t={t} close={()=>setProductGuide(false)} open={visitGuide}/>}
    {actions&&latest?.kind==="draft"&&<DraftReview key={latest.id} row={latest as Entry<"draft">} actions={actions} close={()=>setDetail(null)}/>}
    {actions&&latest?.kind==="proposal"&&"planKind" in latest.data&&latest.data.planKind==="calendarBatch"&&
      <CalendarPlanDetail key={latest.id} row={latest as Entry<"proposal">} actions={actions} close={()=>setDetail(null)}/>}
    {actions&&latest&&proposalKind==="portfolioBatch"&&
      <PortfolioDetail key={latest.id} row={latest as Entry<"proposal">} actions={actions} close={()=>setDetail(null)}/>}
    {actions&&latest&&latest.kind!=="draft"&&!["calendarBatch","portfolioBatch"].includes(String(proposalKind))&&<RecordDetail key={latest.id+String(Boolean(simulation))+String(simulation?.draft?.id??"")} row={latest} actions={actions} simulation={simulation??undefined} aiAvailable={session.ai} close={()=>{setSimulation(null);setDetail(null);}}/>}
    {(spaceDialog||setup)&&<Dialog t={t} title={t("newSpace")} close={()=>{setSpaceDialog(false);setSetup(false);}}><form className="stack" onSubmit={event=>{
      event.preventDefault();const data=new FormData(event.currentTarget);void newSpace(false,String(data.get("name")));
    }}><label>{t("spaceName")}<input name="name" required maxLength={160}/></label><Status error={error} t={t}/>
      <button className="primary" disabled={busy}>{t("newSpace")}</button><button className="secondary" type="button" disabled={busy} onClick={()=>void newSpace(true)}>{t("loadDemo")}</button></form></Dialog>}
    {invite&&!inviteDone&&<Dialog title={t("join")} t={t} close={()=>{setInviteDone(true);navigate("/",true);}}><div className="stack">
      <p>{session.user.email??t("inviteIdentity")}</p><Status error={error} t={t}/><button className="primary" disabled={busy} onClick={async()=>{
        setError("");setBusy(true);
        try {const result=await api<{id:string}>("invite",{token:invite});await choose(result.id);setInviteDone(true);navigate("/",true,result.id);}
        catch(error){setError(errorCode(error));}
        finally{setBusy(false);}
      }}>{t("join")}</button><button className="secondary" onClick={()=>void logout().catch(error=>setError(errorCode(error)))}>{t("logout")}</button>
    </div></Dialog>}
  </div>;
}

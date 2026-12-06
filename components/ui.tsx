"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { X, CalendarDays, CircleAlert, Globe2, Info, LoaderCircle, TriangleAlert } from "lucide-react";
import { useToastDialog } from "./toast";
import { languageNames, locales, type Locale, type T } from "@/lib/i18n";
export function Brand() {
  return <div className="brand" role="img" aria-label="Bingoo"/>;
}
export function Language({locale,change,t,caption=false}:{locale:Locale;change:(value:Locale)=>void;t:T;caption?:boolean}) {
  const options=<select aria-label={t("setLanguage")} value={locale} onChange={event=>change(event.target.value as Locale)}>{locales.map(item=><option value={item} key={item}>{languageNames[item]}</option>)}</select>;
  return caption?<label className="language-field">{t("language")}{options}</label>:
    <label className="language"><Globe2 size={16}/>{options}</label>;
}
let modalCount=0;
let releasePageScroll:(()=>void)|undefined;
function lockPageScroll() {
  if(modalCount++===0){
    const body=document.body,root=document.documentElement;
    const top=window.scrollY,left=window.scrollX;
    const previous={position:body.style.position,top:body.style.top,left:body.style.left,width:body.style.width,overflow:root.style.overflow,paddingRight:body.style.paddingRight};
    const gutter=window.innerWidth-root.clientWidth;
    body.style.position="fixed";body.style.top=`${-top}px`;body.style.left=`${-left}px`;body.style.width="100%";
    if(gutter>0)body.style.paddingRight=`${gutter}px`;
    root.style.overflow="hidden";
    releasePageScroll=()=>{Object.assign(body.style,{position:previous.position,top:previous.top,left:previous.left,width:previous.width,paddingRight:previous.paddingRight});root.style.overflow=previous.overflow;window.scrollTo({top,left,behavior:"instant"});};
  }
  let released=false;
  return ()=>{if(released)return;released=true;if(--modalCount===0){releasePageScroll?.();releasePageScroll=undefined;}};
}
export function Dialog({title,t,close,children,footer,wide=false,variant,heading,icon,className}:{title:string;t:T;close:()=>void;children:ReactNode;footer?:ReactNode;wide?:boolean;variant?:string;heading?:string;icon?:ReactNode;className?:string}) {
  const ref=useRef<HTMLDialogElement>(null);
  const titleId=useId();
  const register=useToastDialog();
  useEffect(()=>{
    const modal=ref.current;
    if(!modal)return;
    modal.showModal();
    const unlock=lockPageScroll();
    const unregister=register(modal);
    return ()=>{
      modal.close();
      unregister();
      unlock();
    };
  },[register]);
  const dismiss=()=>{ref.current?.close();close();};
  return <dialog className={[wide?"dialog-wide":"",variant?"dialog-"+variant:"",footer?"dialog-form":"",className].filter(Boolean).join(" ")} ref={ref} aria-labelledby={titleId} onCancel={event=>{event.preventDefault();dismiss();}} onClick={event=>{if(event.target===event.currentTarget) dismiss();}}>
    <div className="dialog-inner"><header><h2 id={titleId} aria-label={heading?title:undefined}>{icon&&<span className="dialog-title-icon">{icon}</span>}{heading??title}</h2><button className="icon" type="button" onClick={dismiss} aria-label={t("close")}><X size={20}/></button></header>
      {footer?<><div className="dialog-form-body">{children}</div><footer className="dialog-form-footer">{footer}</footer></>:children}</div>
  </dialog>;
}
export function Empty({text}:{text:string}) {
  return <div className="empty"><CalendarDays size={22} aria-hidden="true"/><p>{text}</p></div>;
}
export function Notice({children,tone="info",icon,className,announce=false,as:Element="div"}:{
  children:ReactNode;tone?:"info"|"warning"|"error";icon?:ReactNode;className?:string;announce?:boolean;as?:"div"|"li";
}) {
  const Icon=tone==="error"?CircleAlert:tone==="warning"?TriangleAlert:Info;
  return <Element className={["inline-feedback",tone==="error"?"error":"notice",tone==="warning"?"caution":"",className].filter(Boolean).join(" ")}
    role={tone==="error"?"alert":announce?"status":undefined}>
    {icon??<Icon size={17} aria-hidden="true"/>}<div>{children}</div>
  </Element>;
}
export function Status({error,status,t}:{error?:string;status?:string;t:T}) {
  if(error)return <Notice tone="error">{t(error)}</Notice>;
  if(!status)return null;
  if(status==="loading"||status==="requestPending")return <p className="inline-feedback status" role="status"><LoaderCircle size={16} aria-hidden="true"/>{t(status)}</p>;
  return <Notice announce>{t(status)}</Notice>;
}

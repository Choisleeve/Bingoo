"use client";

import { Check } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

type ToastContextValue = {
  notify: (text: string) => void;
  registerDialog: (element: HTMLDialogElement) => () => void;
};
const ToastContext = createContext<ToastContextValue>({
  notify: () => {},
  registerDialog: () => () => {},
});

export function useToast() {
  return useContext(ToastContext).notify;
}

export function useToastDialog() {
  return useContext(ToastContext).registerDialog;
}

export function ToastProvider({children}:{children: ReactNode}) {
  const [message,setMessage]=useState<{text:string;id:number}|null>(null);
  const sequence=useRef(0);
  const [dialogs,setDialogs]=useState<HTMLDialogElement[]>([]);
  const [host,setHost]=useState<HTMLElement|null>(null);
  useEffect(()=>{
    const frame=requestAnimationFrame(()=>setHost(document.body));
    return ()=>cancelAnimationFrame(frame);
  },[]);
  const notify=useCallback((text:string)=>setMessage({text,id:++sequence.current}),[]);
  const registerDialog=useCallback((element:HTMLDialogElement)=>{
    setDialogs(current=>[...current,element]);
    return ()=>setDialogs(current=>current.filter(dialog=>dialog!==element));
  },[]);
  useEffect(()=>{
    if(!message)return;
    const timer=window.setTimeout(()=>setMessage(null),3200);
    return ()=>window.clearTimeout(timer);
  },[message]);
  const target=dialogs.at(-1)??host;
  return <ToastContext.Provider value={{notify,registerDialog}}>
    {children}
    {target&&createPortal(<div className="toast-layer" role="status" aria-atomic="true">
      {message&&<div className="toast-message" key={message.id}><span className="toast-symbol"><Check size={16} aria-hidden="true"/></span><span className="toast-text">{message.text}</span></div>}
    </div>,target)}
  </ToastContext.Provider>;
}

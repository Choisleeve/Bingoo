"use client";
import { useEffect } from "react";

export function usePopoverDismiss(open:boolean, selector:string, close:()=>void) {
  useEffect(()=>{
    if(!open)return;
    const pointer=(event:PointerEvent)=>{
      if(!(event.target instanceof Element)||!event.target.closest(selector))close();
    };
    const keyboard=(event:KeyboardEvent)=>{if(event.key==="Escape")close();};
    document.addEventListener("pointerdown",pointer);
    document.addEventListener("keydown",keyboard);
    return ()=>{
      document.removeEventListener("pointerdown",pointer);
      document.removeEventListener("keydown",keyboard);
    };
  },[open,selector,close]);
}

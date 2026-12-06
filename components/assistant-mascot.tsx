"use client";
import Image from "next/image";
import {useEffect,useRef,useState,useSyncExternalStore,type PointerEvent} from "react";

const idleClips=[["wave",4000],["idle",5000],["sway",3000],["ball",4000],["sleep",5000]] as const;
const motionQuery="(prefers-reduced-motion: reduce)";
const motionFile=(clip:string)=>"/assistant-motion/"+clip+".webp";
const positionKey="bingoo-assistant-position";
type Point={x:number;y:number};
function subscribeMotion(change:()=>void) {
  const media=window.matchMedia(motionQuery);
  media.addEventListener("change",change);
  return ()=>media.removeEventListener("change",change);
}
const useReducedMotion=()=>useSyncExternalStore(subscribeMotion,()=>window.matchMedia(motionQuery).matches,()=>true);
const clamp=(value:number,min:number,max:number)=>Math.min(max,Math.max(min,value));

export function IdleMascot() {
  const reduce=useReducedMotion();
  return <Image className="assistant-mascot assistant-mascot-inline" src={motionFile(reduce?"work-still":"wave")} width={38} height={38} alt="" unoptimized draggable={false}/>;
}

export function WorkingMascot() {
  const reduce=useReducedMotion();
  return <Image className="assistant-mascot assistant-mascot-inline" src={motionFile(reduce?"work-still":"work")} width={38} height={38} alt="" unoptimized draggable={false}/>;
}

export function AssistantLauncher({label,hidden,working,risk,restoreFocus,open}:{
  label:string;hidden:boolean;working:boolean;risk:boolean;restoreFocus:()=>boolean;open:()=>void;
}) {
  const reduce=useReducedMotion();
  const ref=useRef<HTMLButtonElement>(null);
  const gesture=useRef<{id:number;start:Point;origin:Point;moved:boolean}|null>(null);
  const suppressClick=useRef(false);
  const saved=useRef<Point|null>(null);
  const [position,setPosition]=useState<Point|null>(null);
  const [clipIndex,setClipIndex]=useState(0);
  const [dragging,setDragging]=useState(false);
  const [clip,duration]=idleClips[clipIndex];

  function bounds(element:HTMLElement) {
    const viewport=window.visualViewport;
    const left=(viewport?.offsetLeft??0)+6;
    const top=(viewport?.offsetTop??0)+6;
    const right=left+(viewport?.width??innerWidth)-12;
    const bottom=top+(viewport?.height??innerHeight)-12;
    const toolbar=document.querySelector(".workspace-toolbar")?.getBoundingClientRect();
    const nav=document.querySelector(".phone-nav")?.getBoundingClientRect();
    const minY=Math.max(top,(toolbar?.bottom??top)+4);
    const maxY=Math.max(minY,Math.min(bottom,nav?.height?nav.top-4:bottom)-element.offsetHeight);
    return {minX:left,maxX:Math.max(left,right-element.offsetWidth),minY,maxY};
  }

  useEffect(()=>{
    try{
      const previous=JSON.parse(localStorage.getItem(positionKey)??"null");
      if(previous&&Number.isFinite(previous.x)&&Number.isFinite(previous.y))saved.current=previous;
    }catch{}
    function place(){
      if(!ref.current||!saved.current||gesture.current)return;
      const {minX,maxX,minY,maxY}=bounds(ref.current);
      setPosition({x:minX+(maxX-minX)*clamp(saved.current.x,0,1),y:minY+(maxY-minY)*clamp(saved.current.y,0,1)});
    }
    const frame=requestAnimationFrame(place);
    window.addEventListener("resize",place);
    window.visualViewport?.addEventListener("resize",place);
    return ()=>{
      cancelAnimationFrame(frame);
      window.removeEventListener("resize",place);
      window.visualViewport?.removeEventListener("resize",place);
    };
  },[hidden]);

  useEffect(()=>{
    if(hidden||reduce||working)return;
    const timer=window.setTimeout(()=>setClipIndex(index=>(index+1)%idleClips.length),duration);
    const next=new window.Image();
    next.src=motionFile(idleClips[(clipIndex+1)%idleClips.length][0]);
    return ()=>window.clearTimeout(timer);
  },[clipIndex,duration,hidden,reduce,working]);
  useEffect(()=>{
    if(!hidden&&restoreFocus())ref.current?.focus({preventScroll:true});
  },[hidden,restoreFocus]);

  function move(event:PointerEvent<HTMLButtonElement>) {
    const current=gesture.current;
    if(!current||current.id!==event.pointerId)return;
    const dx=event.clientX-current.start.x,dy=event.clientY-current.start.y;
    if(!current.moved&&Math.hypot(dx,dy)<6)return;
    current.moved=true;
    setDragging(true);
    const {minX,maxX,minY,maxY}=bounds(event.currentTarget);
    const next={x:clamp(current.origin.x+dx,minX,maxX),y:clamp(current.origin.y+dy,minY,maxY)};
    setPosition(next);
    saved.current={x:(next.x-minX)/Math.max(1,maxX-minX),y:(next.y-minY)/Math.max(1,maxY-minY)};
  }
  function end(event:PointerEvent<HTMLButtonElement>) {
    if(gesture.current?.id!==event.pointerId)return;
    suppressClick.current=gesture.current.moved;
    gesture.current=null;
    setDragging(false);
    if(suppressClick.current&&saved.current){
      try{localStorage.setItem(positionKey,JSON.stringify(saved.current));}catch{}
    }
  }
  const source=working?motionFile(reduce?"work-still":"work"):reduce?"/liu-kanshan-assistant.png":motionFile(clip);
  return <button ref={ref} type="button" className="assistant-fab assistant-launcher" hidden={hidden}
    style={position?{left:position.x,top:position.y,right:"auto",bottom:"auto"}:undefined}
    aria-label={label} data-dragging={dragging||undefined} data-working={working||undefined}
    onPointerDown={event=>{
      if(!event.isPrimary||event.button!==0)return;
      const rect=event.currentTarget.getBoundingClientRect();
      suppressClick.current=false;
      gesture.current={id:event.pointerId,start:{x:event.clientX,y:event.clientY},origin:{x:rect.left,y:rect.top},moved:false};
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
    onClick={event=>{
      if(event.detail!==0&&suppressClick.current){suppressClick.current=false;return;}
      open();
    }}>
    <Image className="assistant-mascot" src={source} width={160} height={160} alt="" unoptimized draggable={false}/>
    {risk&&<i className="assistant-signal" aria-hidden="true"/>}
  </button>;
}

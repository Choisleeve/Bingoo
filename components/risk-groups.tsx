"use client";
import { useState, type ReactNode } from "react";
import { ChevronDown, TriangleAlert } from "lucide-react";
import type { T } from "@/lib/i18n";

export const riskKey=(code:string)=>code==="hours"?"hoursRisk":code;
const urgent=["dependency","hours","overlap","commute","delay","capacity","ruleConflict"];

export function RiskGroups<TItem extends {code:string}>({items,t,render}:{items:TItem[];t:T;render:(item:TItem)=>ReactNode}) {
  const [expanded,setExpanded]=useState<Record<string,boolean>>({});
  const groups=new Map<string,TItem[]>();
  for(const item of items){
    const group=groups.get(item.code);
    if(group)group.push(item);else groups.set(item.code,[item]);
  }
  const ordered=[...urgent.filter(code=>groups.has(code)),...[...groups.keys()].filter(code=>!urgent.includes(code))];
  const firstUrgent=ordered.find(code=>urgent.includes(code));
  return <div className="risk-groups">{ordered.map(code=>{
    const rows=groups.get(code)!;
    const open=expanded[code]??code===firstUrgent;
    return <details key={code} className="risk-group" open={open}>
      <summary onClick={event=>{event.preventDefault();setExpanded(state=>({...state,[code]:!open}));}}>
        <TriangleAlert size={16} aria-hidden="true"/><strong>{t(riskKey(code))}</strong><span className="pill">{rows.length}</span><ChevronDown size={16} aria-hidden="true"/>
      </summary>
      <ul className="risk-group-items">{rows.map(render)}</ul>
    </details>;
  })}</div>;
}

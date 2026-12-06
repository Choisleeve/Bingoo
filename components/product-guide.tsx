"use client";

import {useState} from "react";
import {ArrowUpRight,CalendarDays,ClipboardList,FolderKanban,Goal,Inbox,Layers} from "lucide-react";
import type {T} from "@/lib/i18n";
import {Dialog} from "./ui";

export type GuideDestination="calendar"|"inbox"|"projects"|"brief"|"joint"|"goals";

const tracks={
  basics:[
    {id:"calendar",title:"calendar",description:"useGuideCalendar",Icon:CalendarDays},
    {id:"projects",title:"projects",description:"useGuideProjects",Icon:Layers},
    {id:"inbox",title:"inbox",description:"useGuideInbox",Icon:Inbox},
  ],
  new:[
    {id:"brief",title:"agentMorning",description:"useGuideBrief",Icon:ClipboardList},
    {id:"joint",title:"portfolioTitle",description:"useGuideJoint",Icon:FolderKanban},
    {id:"goals",title:"agentGoals",description:"useGuideGoals",Icon:Goal},
  ],
} as const;

export function ProductGuide({t,close,open}:{t:T;close:()=>void;open:(target:GuideDestination)=>void}) {
  const [track,setTrack]=useState<keyof typeof tracks>("new");
  return <Dialog t={t} title={t("useGuide")} close={close}>
    <div className="stack product-guide">
      <div className="segmented" aria-label={t("useGuide")}>
        <button type="button" aria-pressed={track==="basics"} onClick={()=>setTrack("basics")}>{t("useGuideBasics")}</button>
        <button type="button" aria-pressed={track==="new"} onClick={()=>setTrack("new")}>{t("useGuideNew")}</button>
      </div>
      <ul className="product-guide-list">
        {tracks[track].map(({id,title,description,Icon})=><li key={id}>
          <button type="button" className="plain" onClick={()=>open(id)}>
            <span className="product-guide-icon"><Icon size={17} aria-hidden/></span>
            <span><strong>{t(title)}</strong><small>{t(description)}</small></span>
            <ArrowUpRight size={15} aria-hidden/>
          </button>
        </li>)}
      </ul>
    </div>
  </Dialog>;
}

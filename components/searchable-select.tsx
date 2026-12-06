"use client";

import { useEffect,useId,useRef,useState } from "react";
import { Search,X } from "lucide-react";
import type { T } from "@/lib/i18n";

export type SearchOption={value:string;label:string;search?:string};

export function SearchableSelect({label,t,options,value,onChange,name}:{
  label:string;t:T;options:SearchOption[];value:string|string[];onChange:(value:string|string[])=>void;name?:string;
}) {
  const [query,setQuery]=useState("");
  const [searching,setSearching]=useState(false);
  const selectId=useId(), searchId=useId();
  const input=useRef<HTMLInputElement>(null);
  const button=useRef<HTMLButtonElement>(null);
  useEffect(()=>{if(searching)input.current?.focus();},[searching]);
  const selected=typeof value==="string"?[value]:value;
  const term=query.trim().normalize("NFKC").toLocaleLowerCase();
  const matches=options.filter(option=>option.value&&[option.label,option.search].filter(Boolean).join(" ").normalize("NFKC").toLocaleLowerCase().includes(term));
  const shown=term?options.filter(option=>!option.value||selected.includes(option.value)||matches.includes(option)):options;
  const stopSearch=()=>{setQuery("");setSearching(false);};
  return <div className="choice-field people-select">
    <label htmlFor={selectId}>{label}</label>
    <div className="people-control">
      <select id={selectId} name={name} multiple={Array.isArray(value)} value={value}
        onChange={event=>{
          onChange(typeof value==="string"?event.target.value:Array.from(event.target.selectedOptions,option=>option.value));
          if(typeof value==="string")stopSearch();
        }}>
        {shown.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <button type="button" ref={button} className="secondary icon" aria-label={label+" · "+t("personSearch")}
        aria-controls={searchId} aria-expanded={searching} onClick={()=>searching?stopSearch():setSearching(true)}>
        {searching?<X size={16}/>:<Search size={16}/>}
      </button>
    </div>
    <div id={searchId} hidden={!searching}>
      <input ref={input} type="search" aria-label={t("personSearch")} placeholder={t("personSearch")} value={query}
        onChange={event=>setQuery(event.target.value)} onKeyDown={event=>{
          if(event.key==="Escape"){
            event.preventDefault();event.stopPropagation();stopSearch();button.current?.focus();
          }
          if(event.key!=="Enter")return;
          event.preventDefault();
          if(matches.length!==1||!term)return;
          const match=matches[0].value;
          onChange(typeof value==="string"?match:[...new Set([...value,match])]);
          if(typeof value==="string"){stopSearch();button.current?.focus();}
          else setQuery("");
        }}/>
      {term&&!matches.length&&<small role="status">{t("personNoMatch")}</small>}
    </div>
  </div>;
}

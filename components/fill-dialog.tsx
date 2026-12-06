"use client";

import {useEffect,useRef,useState} from "react";
import {CalendarDays,ListTodo,ArrowLeftRight,FolderKanban,ArrowLeft,ArrowRight,Check} from "lucide-react";
import {ofKind} from "@/lib/model";
import {Fields,formFields} from "./editor";
import {IdleMascot,WorkingMascot} from "./assistant-mascot";
import {Dialog,Status} from "./ui";
import {api,errorCode,localInput,type Actions} from "./client";

const icons={event:CalendarDays,task:ListTodo,handover:ArrowLeftRight,project:FolderKanban};
type Kind=keyof typeof icons;
const questions:Record<Kind,string[]>={
  event:["title","city","project","start end","mode","visibility","locked"],
  task:["title","city","project","assignee","due","hours"],
  handover:["title","city","project","provider","receiver","expected windowEnd","hours","criteria"],
  project:["title","city","notes","lead","members"]
};
const keys=(question:string)=>question.split(" ");
type Values=Record<string,unknown>;
type Field=ReturnType<typeof formFields>[number];

export function FillDialog({actions,available,project,close}:{actions:Actions;available:boolean;project?:string|null;close:()=>void}){
  const {t,snapshot}=actions;
  const [kind,setKind]=useState<Kind>("event");
  const [step,setStep]=useState(0);
  const [drafts,setDrafts]=useState<Partial<Record<Kind,Values>>>({});
  const [fromReview,setFromReview]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[suggestion,setSuggestion]=useState("");
  const saving=useRef(false),heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{heading.current?.focus({preventScroll:true});},[step]);
  const projects=ofKind(snapshot.rows,"project").filter(row=>!row.data.archived);
  const description=String(drafts[kind]?.title??"");
  const hk=/香港|hong kong/i.test(description), sz=/深圳|shenzhen/i.test(description);
  const hours=description.match(/(\d+(?:\.\d+)?)\s*(?:小时|小時|hours?\b)/i);
  const values:Values={city:hk&&sz?"both":hk?"HK":sz?"SZ":"unknown",hours:hours?Number(hours[1]):undefined,project:projects.find(row=>row.id===project)?.id??null,visibility:"shared",mode:"unknown",locked:false,...drafts[kind]};
  const fields:Field[]=[...formFields(kind,actions,values.project as string|null,values),
    {key:"project",type:"select",options:[{value:"",label:t("none")},...projects.map(row=>({value:row.id,label:row.data.title}))]},
    {key:"visibility",type:"select",options:["shared","busy","private"].map(value=>({value,label:t(value)}))}];
  const steps=questions[kind].filter(q=>q!=="project"||projects.length);
  const last=steps.length+1;
  const review=step>=last, current=steps[step-1];
  const find=(key:string)=>fields.find(field=>field.key===key)!;
  function set(key:string,value:unknown){
    setSuggestion("");setError("");
    setDrafts(old=>({...old,[kind]:{...old[kind],[key]:value}}));
  }
  function move(next:number){setError("");setSuggestion("");setStep(next);}
  function display(key:string){
    const f=find(key),value=values[key];
    const label=(v:unknown)=>f.options?.find(option=>option.value===v)?.label??String(v);
    if(Array.isArray(value))return value.map(label).join(", ")||t("none");
    if(value===undefined||value===null||value==="")return t("none");
    if(typeof value==="boolean")return t(value?"locked":"fillFlexible");
    return f.type==="datetime"?localInput(String(value)).replace("T"," "):label(value);
  }
  async function suggest(){
    setBusy(true);setError("");
    try{
      const reply=await api<{title:string}>("workspace/"+snapshot.space.id+"/fillTitle",{locale:actions.locale,text:values.title,consent:true});
      setSuggestion(reply.title);
    }catch(e){setError(errorCode(e));}finally{setBusy(false);}
  }
  async function submit(){
    if(busy||saving.current||!step)return;
    if(!review){
      if(current==="title"){
        const text=String(values.title??"").trim();
        if(!text){setError("fillMissing");return;}
        set("title",text);
      }
      const [start,end]=keys(current).map(key=>values[key]);
      if(start&&end&&Date.parse(String(start))>=Date.parse(String(end))){setError("fillOrder");return;}
      move(fromReview?last:step+1);setFromReview(false);return;
    }
    saving.current=true;setBusy(true);setError("");
    const data=Object.fromEntries(steps.flatMap(keys).filter(key=>key!=="project"&&key!=="visibility"&&values[key]!=null).map(key=>[key,values[key]]));
    try{
      await actions.act("save",{kind,data,project:kind==="project"?null:values.project,visibility:kind==="event"?values.visibility:undefined});
      close();
    }catch(e){setError(errorCode(e));}finally{saving.current=false;setBusy(false);}
  }
  return <Dialog title={t("AI")} t={t} close={close} className="fill-dialog">
    <form onSubmit={e=>{e.preventDefault();void submit();}}>
      <div className="fill-step" key={step}>
        <div className="fill-question">{busy?<WorkingMascot/>:<IdleMascot/>}
          <h3 ref={heading} tabIndex={-1}>{t(!step?"fillKind":review?"fillReview":"fill_"+keys(current)[0])}</h3>
        </div>
        {!step?<div className="fill-kinds">{(Object.keys(icons) as Kind[]).filter(k=>k!=="project"||snapshot.space.role!=="member").map(k=>{
          const Icon=icons[k];return <button type="button" key={k} onClick={()=>{setKind(k);move(1);}}><Icon size={19}/>{t(k)}</button>;
        })}</div>:review?<section className="fill-review"><strong>{t(kind)}</strong>{steps.map((q,i)=><button type="button" key={q} disabled={busy} onClick={()=>{setFromReview(true);move(i+1);}}>
          {keys(q).map(key=><span key={key}><small>{t(find(key).label??key)}</small><b>{display(key)}</b></span>)}
        </button>)}</section>:<fieldset disabled={busy} className="fill-answer">
          <Fields fields={keys(current).map(find)} value={values} onChange={set} t={t}/>
          {current==="title"&&available&&(suggestion?<button type="button" className="secondary" onClick={()=>set("title",suggestion)}>{t("fillUse")} · {suggestion}</button>:<button type="button" className="plain" disabled={!String(values.title??"").trim()} onClick={()=>void suggest()}>{t("fillSuggest")}</button>)}
        </fieldset>}
      </div>
      <Status error={error} status={busy?"working":""} t={t}/>
      {step>0&&<div className="fill-actions"><button type="button" className="plain" disabled={busy} onClick={()=>{setFromReview(false);move(step-1);}}><ArrowLeft size={15}/>{t("fillBack")}</button>
        <button type="submit" className="primary" disabled={busy}>{t(review?"fillCreate":fromReview||step===last-1?"fillCheck":"fillNext")}{review?<Check size={15}/>:<ArrowRight size={15}/>}</button>
      </div>}
    </form>
  </Dialog>;
}

"use client";
import {experienceGroups} from "@/lib/city-language";
import {CityPrerequisites,CityRuleFields,HandoverProtocolEditor,LanguageCues} from "./city-record-fields";
import { useEffect,useId,useRef,useState,type FormEvent } from "react";
import { LockKeyhole, Trash2 } from "lucide-react";
import { DAY, dateKey } from "@/lib/holidays";
import { handoverState, kinds, ofKind, type Kind,type Data } from "@/lib/model";
import { allowedTransitions, office } from "@/lib/schedule";
import { useToast } from "./toast";
import { errorCode, fromInput, localInput, titleOf, type Actions, type EditorSeed } from "./client";
import { Dialog,Notice,Status } from "./ui";
import { TimeSelect } from "./time-select";
import { SearchableSelect, type SearchOption } from "./searchable-select";

type Option=SearchOption;
type Field={key:string;type?:"text"|"textarea"|"select"|"multi"|"numeric"|"datetime"|"time"|"checkbox"|"choices"|"numberChoices"|"dates"|"batch";label?:string;options?:Option[];required?:boolean;min?:number;max?:number;step?:number;presets?:number[];searchable?:boolean};
const field=(key:string,type:Field["type"]="text",label?:string):Field=>({key,type,label});
const select=(key:string,options:Option[],label?:string):Field=>({key,type:"select",options,label});
const check=(key:string,label?:string)=>field(key,"checkbox",label);
const num=(key:string,min:number,max:number,label?:string,step=1):Field=>({key,type:"numeric",min,max,label,step});
const numChoices=(key:string,min:number,max:number,presets:number[],label?:string,step=1):Field=>({
  ...num(key,min,max,label,step),type:"numberChoices",presets,
});
function NumberChoices({item,label,value,onChange,t}:{item:Field;label:string;value:number|null;onChange:(value:number|null)=>void;t:Actions["t"]}) {
  const presets=item.presets??[];
  const [custom,setCustom]=useState(value!==null&&!presets.includes(value));
  return <fieldset className="choice-field">
    <legend>{label}</legend>
    <select aria-label={label} value={custom?"custom":String(value??"")} onChange={event=>{
      const next=event.target.value;
      setCustom(next==="custom");
      if(next!=="custom")onChange(Number(next));
    }}>
      <option value="" disabled>{t("none")}</option>
      {presets.map(option=><option key={option} value={option}>{option}</option>)}
      <option value="custom">{t("customValue")}</option>
    </select>
    {custom&&<input aria-label={label+" · "+t("customValue")} type="number" min={item.min} max={item.max} step={item.step}
      required value={value??""} onChange={event=>onChange(event.target.value===""?null:Number(event.target.value))}/>}
  </fieldset>;
}
function BatchSelect({label,value,options,t,onChange}:{label:string;value:string;options:Option[];t:Actions["t"];onChange:(value:string)=>void}) {
  const [custom,setCustom]=useState(Boolean(value&&!options.some(option=>option.value===value)));
  return <fieldset className="choice-field">
    <legend>{label}</legend>
    <select aria-label={label} value={custom?"__new_batch__":value} onChange={event=>{
      const next=event.target.value;
      setCustom(next==="__new_batch__");
      onChange(next==="__new_batch__"?"":next);
    }}>
      <option value="">{t("none")}</option>
      {options.map(option=><option value={option.value} key={option.value}>{option.label}</option>)}
      <option value="__new_batch__">{t("newBatchOption")}</option>
    </select>
    {custom&&<input id="field-batch" aria-label={t("newBatchOption")} maxLength={150} required value={value} onChange={event=>onChange(event.target.value)}/>}
  </fieldset>;
}
const atTime=(key:string)=>field(key,"datetime");
const memo=(key:string,label?:string)=>field(key,"textarea",label);
export const progressFields:Field[]=[{key:"status",type:"select",options:["pending","active","done","blocked"].map(value=>({value,label:value}))},num("percent",0,100),atTime("eta"),memo("blocker"),memo("note")];

export function Fields({fields,value,onChange,t}:{fields:Field[];value:Record<string,unknown>;onChange:(key:string,value:unknown)=>void;t:Actions["t"]}) {
  return <div className="formgrid">{fields.map(item=>{
    const current=value[item.key],label=t(item.label??item.key);
    const string=String(current??"");
    const opts=item.options??[];
    if(item.searchable)return <SearchableSelect key={item.key} label={label} options={opts} t={t}
      value={item.type==="multi"?(Array.isArray(current)?current.map(String):[]):string}
      onChange={selection=>onChange(item.key,selection||null)}/>;
    if(item.type==="batch")return <BatchSelect key={item.key} label={label} value={string} options={opts} t={t} onChange={batch=>onChange(item.key,batch)}/>;
    if(item.type==="time")return <TimeSelect key={item.key} label={label} value={string} t={t} onChange={time=>onChange(item.key,time)}/>;
    if(item.type==="numberChoices")return <NumberChoices key={item.key} item={item} label={label} t={t}
      value={typeof current==="number"?current:null} onChange={amount=>onChange(item.key,amount)}/>;
    if(item.type==="choices") {
      const selected=Array.isArray(current)?current.map(Number):[];
      return <fieldset className="choice-field wide" key={item.key}><legend>{label}</legend>
        <div className="week-choices">{opts.map(option=>{
          const day=Number(option.value);
          return <label key={day}><input type="checkbox" checked={selected.includes(day)} onChange={event=>
            onChange(item.key,event.target.checked?[...selected,day].sort((a,b)=>a-b):selected.filter(value=>value!==day))}/>{option.label}</label>;
        })}</div>
      </fieldset>;
    }
    if(item.type==="checkbox") return <label className="checkbox" key={item.key}><input type="checkbox" checked={Boolean(current)} onChange={e=>onChange(item.key,e.target.checked)}/>{label}</label>;
    const common={id:"field-"+item.key,name:item.key,required:item.required};
    let input;
    if(item.type==="textarea") input=<textarea {...common} rows={3} maxLength={4000} value={string} onChange={event=>onChange(item.key,event.target.value)}/>;
    else if(item.type==="select") input=<select {...common} value={string} onChange={event=>onChange(item.key,event.target.value||null)}>{opts.map(option=><option value={option.value} key={option.value}>{option.label}</option>)}</select>;
    else if(item.type==="multi") input=<select {...common} multiple size={Math.min(4,Math.max(2,opts.length))} value={Array.isArray(current)?current.map(String):[]} onChange={event=>onChange(item.key,Array.from(event.target.selectedOptions,option=>option.value))}>{opts.map(option=><option value={option.value} key={option.value}>{option.label}</option>)}</select>;
    else {
      const type=item.type==="datetime"?"datetime-local":item.type==="numeric"?"number":"text";
      const shown=item.type==="datetime"?localInput(current as string|null):item.type==="dates"?(Array.isArray(current)?current.join(", "):string):string;
      input=<input {...common} type={type} min={item.min} max={item.max} step={item.step} value={shown} maxLength={type==="text"?item.type==="dates"?1400:160:undefined}
        onChange={event=>{
          const text=event.target.value;
          onChange(item.key,item.type==="numeric"?(text===""?null:Number(text)):item.type==="datetime"?fromInput(text):text);
        }}/>;
    }
    return <label className={["textarea","multi","dates"].includes(item.type??"")?"wide":item.type==="datetime"?"datetime-field":undefined} key={item.key}>{label}{input}</label>;
  })}</div>;
}
export function formFields(kind:Kind,actions:Actions,project:string|null,data:Record<string,unknown>) {
  const {snapshot,t,locale}=actions;
  const list=(ids:string[])=>ids.map(value=>({value,label:t(value)}));
  const opts=(rows:[string,string][])=>[{value:"",label:t("none")},...rows.map(([value,label])=>({value,label}))];
  const peopleRows=ofKind(snapshot.rows,"person");
  const accounts=snapshot.members.map(member=>({value:member.id,label:member.name,search:peopleRows.filter(row=>row.data.user===member.id).map(row=>[row.data.title,row.data.email].filter(Boolean).join(" ")).join(" ")}));
  const people=[{value:"",label:t("none")},...accounts,...peopleRows.map(row=>({value:row.id,label:row.data.title,
    search:[row.data.email,accounts.find(account=>account.value===row.data.user)?.label].filter(Boolean).join(" ")}))];
  const personSelect=(key:string,options:Option[]=people):Field=>({...select(key,options),searchable:true});
  const batches=[...new Set(ofKind(snapshot.rows,"handover").filter(row=>row.project_id===project).map(row=>row.data.batch).filter(Boolean))];
  if(typeof data.batch==="string"&&data.batch&&!batches.includes(data.batch))batches.push(data.batch);
  const tasks=opts(ofKind(snapshot.rows,"task").filter(row=>kind==="task"||row.project_id===project).map(row=>[row.id,row.data.title]));
  const teams=opts(ofKind(snapshot.rows,"team").map(row=>[row.id,row.data.title]));
  const projects=opts(ofKind(snapshot.rows,"project").map(row=>[row.id,row.data.title]));
  const target=data.scope==="project"?projects:data.scope==="team"?teams:data.scope==="personal"?people:[{value:"",label:t("none")}];
  const weekdays=[1,2,3,4,5,6,0].map(i=>({value:String(i),label:new Intl.DateTimeFormat(locale,{weekday:locale==="en"?"short":"long",timeZone:"UTC"}).format(Date.UTC(2026,10,29)+i*DAY)}));
  const common:Field[]=[{key:"title",required:true},select("city",list(["unknown","HK","SZ","both"])),memo("notes",kind==="project"?"projectGoal":"notes")];
  const variants:Record<Kind,Field[]>={
    event:[{key:"start",type:"datetime",required:true},{key:"end",type:"datetime",required:true},select("place",list(["unknown","HK","SZ"])),select("mode",list(["unknown","online","offline","hybrid"])),
      select("category",list(["work","life"])),personSelect("assignee"),{...personSelect("participants",people.slice(1)),type:"multi"},num("reminder",0,1440,"reminderMinutes"),select("repeat",list(["none","daily","weekly"])),check("locked"),check("hard")],
    task:[atTime("due"),num("hours",0,720,undefined,.25),personSelect("assignee"),select("team",teams),{...select("dependencies",tasks.slice(1)),type:"multi"},check("milestone"),check("confirmed"),
      ...progressFields.map(item=>item.key==="status"?{...item,options:list(["pending","active","done","blocked"])}:item),check("locked"),check("hard")],
    handover:[personSelect("provider"),personSelect("receiver"),select("before",tasks),select("after",tasks),atTime("expected"),atTime("windowEnd"),num("hours",0,720,undefined,.25),memo("criteria"),check("allowBatch"),{...field("batch","batch"),options:batches.map(value=>({value,label:value}))},check("locked"),check("hard")],
    project:[num("priority",1,5),select("strategy",list(["balanced","delivery","workload","stability","life"]).map(option=>option.value==="life"?{...option,label:t("lifeBalance")}:option)),
      personSelect("lead",[{value:"",label:t("none")},...accounts]),
      {...personSelect("members",accounts),type:"multi"},check("restricted"),check("archived","archive")],
    team:[check("temporary"),{...personSelect("members",people.slice(1)),type:"multi"}],
    person:[field("email")],
    rule:[select("scope",list(["personal","team","project","workspace"])),{...select("target",target),searchable:data.scope==="personal"},field("start","time"),field("end","time"),field("breakStart","time"),field("breakEnd","time"),
      {...select("weekdays",weekdays),type:"choices"},
      numChoices("capacity",.25,24,[4,5,6,7,7.5,8,8.5,9,10,12],"capacityField",.25),
      numChoices("hkToSz",0,600,[0,30,45,60,75,90,105,120,150,180]),
      numChoices("szToHk",0,600,[0,30,45,60,75,90,105,120,150,180]),
      numChoices("buffer",0,180,[0,10,15,20,30,45,60,90,120,180]),
      select("holiday",list(["official","statutory","none"])),select("winter",[{value:"12-22",label:t("winterDay")},{value:"12-25",label:t("christmas")}]),field("working","dates","workingField"),field("off","dates","offField"),
      field("language"),memo("delivery","deliveryMethod"),memo("communication"),check("hard")],
    memory:[select("scope",list(["personal","team","project"])),{...select("target",target.filter(option=>data.scope!=="personal"||!option.value)),searchable:data.scope==="personal"},memo("options"),memo("decision","decisionField"),memo("outcome"),memo("rule","ruleText"),select("cityGroup",[{value:"",label:t("none")},...experienceGroups.map(item=>({value:item,label:t("cityMemory_"+item)}))]),check("enabled")]
  };
  return [...common,...variants[kind]];
}
const scheduleDate=(day:string,hour:string)=>fromInput(day+"T"+hour);
const baseDefaults:Record<Kind,Record<string,unknown>>={
  event:{mode:"unknown",place:"unknown",category:"work",repeat:"none",assignee:null,reminder:null},
  task:{status:"pending",dependencies:[]},handover:{state:"waiting"},project:{priority:3,strategy:"balanced",members:[]},
  team:{members:[]},person:{user:null},rule:{...office,scope:"personal",target:null},memory:{scope:"personal",target:null}
};
export function Editor({seed,actions,close}:{seed:EditorSeed;actions:Actions;close:()=>void}) {
  const {t,act,snapshot,user}=actions;
  const kind=kinds.parse(seed.kind);
  const row=seed.row;
  const initialDay=seed.date??dateKey(snapshot.now);
  const [data,setData]=useState<Record<string,unknown>>({city:"unknown",...baseDefaults[kind],...(kind==="event"?{start:scheduleDate(initialDay,"09:00"),end:scheduleDate(initialDay,"10:00")}:{}) ,...row?.data,...seed.data});
  const [project,setProject]=useState(row?.project_id??seed.project??null);
  const [privacy,setPrivacy]=useState(row?.visibility??"shared");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [deleting,setDeleting]=useState(false);
  const editorForm=useRef<HTMLFormElement>(null);
  useEffect(()=>{
    if(!seed.focus)return;
    const frame=requestAnimationFrame(()=>{
      editorForm.current?.querySelector<HTMLElement>(seed.focus==="visibility"?"[name=visibility]:checked":"#field-locked")?.focus();
    });
    return ()=>cancelAnimationFrame(frame);
  },[seed.focus]);
  const formId=useId();
  const set=(key:string,value:unknown)=>setData(previous=>({...previous,[key]:value,...(key==="scope"?{target:null}:{})}));
  const canProject=["event","task","handover"].includes(kind);
  const archived=ofKind(snapshot.rows,"project").filter(item=>!item.data.archived||item.id===project);
  const recordLocked=Boolean((row?.data as {locked?:boolean}|undefined)?.locked);
  const ownEvent=(!row||row.owner===user.id)&&(!data.assignee||data.assignee===user.id);
  const invalidPrivacy=kind==="event"&&privacy!=="shared"&&!ownEvent;
  async function submit(event:FormEvent) {
    event.preventDefault();
    if(invalidPrivacy)return;
    setBusy(true);setError("");
    const payload={...data};
    if(kind==="person"&&!payload.email) payload.email=null;
    if(kind==="rule") for(const key of ["working","off"]) if(typeof payload[key]==="string") payload[key]=String(payload[key]).split(/[,，\s]+/).filter(Boolean);
    if(kind==="memory"&&!payload.cityGroup)delete payload.cityGroup;
    if(kind==="memory"&&payload.scope==="project") payload.target=payload.target??project;
    const linked=canProject?project:(kind==="memory"||kind==="rule")&&payload.scope==="project"?payload.target:null;
    try {
      await act("save",{kind,data:payload,id:row?.id,version:row?.version,project:linked,visibility:kind==="event"?privacy:undefined});
      close();
    } catch(error){setError(errorCode(error));}
    finally{setBusy(false);}
  }
  async function remove() {
    setBusy(true);setError("");
    try {await act("remove",{id:row?.id,version:row?.version});close();}
    catch(error){setError(errorCode(error));}
    finally{setBusy(false);}
  }
  const footer=<>
    <Status error={error} t={t}/>
    {deleting&&<Notice tone="warning">{t("deleteConfirm")}</Notice>}
    <div className="form-actions">
      {row&&kind!=="project"&&!recordLocked&&<button type="button" className="danger ghost" disabled={busy} onClick={()=>deleting?void remove():setDeleting(true)}><Trash2 size={16}/>{t("remove")}</button>}
      <button type="button" onClick={close} className="secondary">{t("cancel")}</button>
      <button form={formId} type="submit" className="primary" disabled={busy||invalidPrivacy}>{t("save")}</button>
    </div>
  </>;
  return <Dialog title={row?titleOf(row,t):t("newItem")+" "+t(kind)} heading={kind==="event"?t(row?"editEvent":"newEvent"):undefined}
    variant={kind==="event"?"event-editor":undefined} close={close} t={t} footer={footer}><form ref={editorForm} id={formId} onSubmit={submit} className="stack">
    {recordLocked&&<Notice icon={<LockKeyhole size={16} aria-hidden="true"/>}>{t("locked")}</Notice>}
    {canProject&&<label>{t("project")}<select value={project??""} onChange={e=>setProject(e.target.value||null)}>
      <option value="">{t("none")}</option>{archived.map(item=><option key={item.id} value={item.id}>{item.data.title}</option>)}</select></label>}
    {kind==="handover"&&row&&<p className="muted">{t(String((row.data as Record<string,unknown>).state))}</p>}
    <Fields fields={formFields(kind,actions,project,data)} value={data} t={t} onChange={set}/>
    {(kind==="event"||kind==="task")&&<CityPrerequisites actions={actions} value={(data.prerequisites??[]) as NonNullable<Data<"event">["prerequisites"]>} onChange={items=>set("prerequisites",items)}/>}
    {kind==="handover"&&<HandoverProtocolEditor actions={actions} value={data.protocol as Data<"handover">["protocol"]} onChange={value=>set("protocol",value)}/>}
    {kind==="rule"&&<CityRuleFields actions={actions} data={data} set={set}/>}
    {["event","task","handover","project"].includes(kind)&&<details className="insight-section"><summary>{t("cityShareScope")}</summary>
      <label>{t("cityShareScope")}<select value={(data.sharing as Data<"event">["sharing"])?.mode??"full"} onChange={event=>{
        const mode=event.target.value;
        if(mode==="full"){setData(current=>{const next={...current};delete next.sharing;return next;});}
        else if(mode==="team")set("sharing",{mode,team:""});
        else set("sharing",{mode});
      }}>{["full","collaboration","status","team"].map(mode=><option value={mode} key={mode}>{t("cityShare_"+mode)}</option>)}</select></label>
      {(data.sharing as Data<"event">["sharing"])?.mode==="team"&&<label>{t("team")}<select required value={(data.sharing as {team:string}).team}
        onChange={event=>set("sharing",{mode:"team",team:event.target.value})}>
        <option value="">{t("unknown")}</option>{ofKind(snapshot.rows,"team").map(team=><option key={team.id} value={team.id}>{team.data.title}</option>)}
      </select></label>}
    </details>}
    {kind==="event"&&<fieldset className="event-privacy"><legend>{t("visibility")}</legend>{(["shared","busy","private"] as const).map(item=><label className="checkbox" key={item}>
      <input name="visibility" type="radio" value={item} checked={privacy===item} disabled={!ownEvent&&item!=="shared"&&privacy!==item} onChange={()=>setPrivacy(item)}/>{t(item)}</label>)}
      {!ownEvent&&<small className="event-privacy-help">{t("eventPrivacyOwner")}</small>}
    </fieldset>}
  </form></Dialog>;
}

export function ProgressForm({initial,t,submit,label}:{initial?:Record<string,unknown>;t:Actions["t"];submit:(data:unknown)=>Promise<void>;label:string}) {
  const [data,setData]=useState(()=>({status:initial?.status??"active",percent:initial?.percent??null,eta:initial?.eta??null,blocker:initial?.blocker??"",note:initial?.note??""}));
  const [error,setError]=useState(""),[busy,setBusy]=useState(false);
  const toast=useToast();
  return <form className="stack" onSubmit={async event=>{
    event.preventDefault();setBusy(true);setError("");
    try {await submit(data);toast(t("submittedUpdate"));}
    catch(error){setError(errorCode(error));}
    finally{setBusy(false);}
  }}>
    <Fields fields={progressFields.map(item=>item.key==="status"?{...item,options:item.options?.map(option=>({...option,label:t(option.label)}))}:item)} value={data} t={t} onChange={(key,value)=>setData(previous=>({...previous,[key]:value}))}/>
    <LanguageCues text={String(data.note??"")+" "+String(data.blocker??"")} t={t}/>
    <Status error={error} status={busy?"requestPending":""} t={t}/><button className="primary" disabled={busy}>{label}</button>
  </form>;
}
export const handoverActions=(state:unknown)=>handoverState.safeParse(state).success?allowedTransitions[state as keyof typeof allowedTransitions]:[];

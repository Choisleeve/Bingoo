import type {CityWork} from "@/lib/city-work";
import { assignedUser, ofKind, type Entry, type Space } from "@/lib/model";
import type { User } from "@/lib/auth";
import type { Risk } from "@/lib/schedule";
import type { Locale,T } from "@/lib/i18n";
export type Session={user:User|null;oauth:boolean;ai:boolean;push:string|null;emailRequired:boolean};
export type Snapshot={now:number;space:Space;members:{id:string;name:string;role:Space["role"]}[];rows:Entry[];risks:Risk[];cityWork?:CityWork;cityWorkRev?:number};
export type Call=(action:string,body:unknown)=>Promise<unknown>;
export type EditorSeed={kind:Entry["kind"];row?:Entry;project?:string|null;date?:string;focus?:"visibility"|"locked";data?:Record<string,unknown>};
export type Simulation={origin:"manual"|"ai";draft?:Entry;revises?:Entry;focusItem?:string;candidateType?:string;candidatePreview?:string;insightId?:string};
export type AgentSeed={goal:string;project?:string;target?:string;day?:string;id?:string};
export type Actions={startAgent?:(seed:AgentSeed)=>void;edit:(seed:EditorSeed)=>void;open:(row:Entry)=>void;simulate:(row:Entry,simulation?:Simulation)=>void;act:Call;t:T;locale:Locale;snapshot:Snapshot;user:User};
export function canManagePlan(actions:Actions, projectId:string|null) {
  const {snapshot,user}=actions;
  if(snapshot.space.role==="admin")return true;
  const project=ofKind(snapshot.rows,"project").find(row=>row.id===projectId);
  if(project?.data.lead===user.id)return true;
  return snapshot.space.role==="lead"&&(!projectId||Boolean(project&&(!project.data.restricted||project.owner===user.id||project.data.members.includes(user.id))));
}
export const canSimulateHandover=(actions:Actions,row:Entry<"handover">)=>
  !row.data.locked&&!row.data.hard&&row.data.state!=="connected"&&canManagePlan(actions,row.project_id);
export function scheduleItemMatchesHandover(actions:Actions,item:Entry,handover:Entry<"handover">) {
  if(item.kind==="task")return handover.data.before===item.id||handover.data.after===item.id;
  if(item.kind!=="event"||item.visibility!=="shared"||!canManagePlan(actions,item.project_id))return false;
  const event=item as Entry<"event">;
  const {rows,now}=actions.snapshot;
  const next=ofKind(rows,"task").find(row=>row.id===handover.data.after);
  const people=ofKind(rows,"person");
  const receiver=assignedUser(handover.data.receiver??next?.data.assignee,people);
  const start=Date.parse(event.data.start);
  const end=Date.parse(event.data.end);
  return Boolean(receiver&&!event.data.locked&&!event.data.hard&&start>now&&end>start&&
    (event.owner===receiver||event.owner===actions.user.id)&&(assignedUser(event.data.assignee,people)??event.owner)===receiver&&
    start<Date.parse(handover.data.windowEnd??next?.data.due??"")&&end>Date.parse(handover.data.actual??handover.data.expected??""));
}
export async function api<T>(path:string,body?:unknown):Promise<T> {
  const controller=body===undefined?new AbortController():null;
  const deadline=controller?setTimeout(()=>controller.abort(),8_000):undefined;
  let response;
  let reply;
  try {
    const headers=new Headers();
    if(["experience","guest-login"].includes(location.pathname.split("/")[1]))headers.set("x-bingoo-experience","1");
    if(body!==undefined)headers.set("Content-Type","application/json");
    response=await fetch("/api/"+path,body===undefined?{headers,cache:"no-store",signal:controller?.signal}:{method:"POST",headers,body:JSON.stringify(body),cache:"no-store"});
    reply=await response.json().catch(()=>({error:"serverError"}));
  } catch {
    throw new Error(controller?.signal.aborted?"loadTimeout":"network");
  } finally {
    if(deadline!==undefined)clearTimeout(deadline);
  }
  if(controller?.signal.aborted)throw new Error("loadTimeout");
  if(!response.ok) throw new Error(reply.error??"serverError");
  return reply;
}
export const errorCode=(error:unknown)=>error instanceof Error?error.message:"serverError";
export const localInput=(value:string|null|undefined)=>value?new Date(Date.parse(value)+8*3600000).toISOString().slice(0,16):"";
export const fromInput=(value:string)=>value?new Date(value+":00+08:00").toISOString():null;
export const titleOf=(row:Entry,t:T)=>row.source==="busy"?t("busySlot"):row.source==="statusOnly"?t("cityStatusOnly"):String((row.data as {title?:string}).title??t(row.kind));

"use client";
import {useSyncExternalStore} from "react";
import type {Actions} from "./client";
import {errorCode} from "./client";

type Job={pending:boolean;result?:unknown;error?:string};
const idle:Job={pending:false};
const jobs=new Map<string,Job>();
const listeners=new Set<()=>void>();
function subscribe(listener:()=>void){
  listeners.add(listener);
  return ()=>{listeners.delete(listener);};
}
function publish(key:string,job:Job){
  jobs.set(key,job);
  if(jobs.size>100){
    for(const [oldKey,value] of jobs){
      if(oldKey!==key&&!value.pending){jobs.delete(oldKey);break;}
    }
  }
  listeners.forEach(listener=>listener());
}
export function useAssistantJob(actions:Actions,key:string){
  const scope=actions.user.id+"/"+actions.snapshot.space.id+"/"+key;
  const job=useSyncExternalStore(subscribe,()=>jobs.get(scope)??idle,()=>idle);
  function start(run:()=>Promise<unknown>){
    if(jobs.get(scope)?.pending)return;
    publish(scope,{pending:true});
    void run().then(result=>publish(scope,{pending:false,result}),error=>publish(scope,{pending:false,error:errorCode(error)}));
  }
  return {job,start};
}

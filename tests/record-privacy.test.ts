import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {canSee,type Context} from "../lib/workspace";
import {schemas,type Entry} from "../lib/model";

test("feedback and insights stop exposing details after the target visibility changes",()=>{
  const owner=randomUUID(),viewer=randomUUID(),workspace=randomUUID();
  const event:Entry<"event">={id:randomUUID(),kind:"event",owner,workspace_id:workspace,project_id:null,version:1,
    visibility:"private",source:"manual",created_at:"",updated_at:"",
    data:schemas.event.parse({title:"Private client",start:"2026-12-16T09:00:00+08:00",end:"2026-12-16T10:00:00+08:00"})};
  const feedback={...event,id:randomUUID(),kind:"feedback",visibility:"shared",data:{target:event.id,note:"Client details"}} as Entry;
  const insight={...feedback,id:randomUUID(),kind:"insight",data:{target:event.id,facts:[{id:event.id}]}} as Entry;
  const c={space:{id:workspace,owner,role:"member"},user:{id:viewer,name:"Member",email:null,settings:{}},
    members:[],rows:[event,feedback,insight]} as unknown as Context;
  assert.equal(canSee(c,feedback),false);
  assert.equal(canSee(c,insight),false);
  event.visibility="busy";
  assert.equal(canSee(c,feedback),false);
  assert.equal(canSee(c,insight),false);
  event.visibility="shared";
  event.data.sharing={mode:"status"};
  assert.equal(canSee(c,feedback),false);
  assert.equal(canSee(c,insight),false);
  event.data.sharing=undefined;
  assert.equal(canSee(c,feedback),true);
  assert.equal(canSee(c,insight),true);
});

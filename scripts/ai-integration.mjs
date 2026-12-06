import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const base=process.env.COBOARDER_TEST_URL??"http://127.0.0.1:4317";
const deep=process.env.COBOARDER_AI_DEEP==="1";
let cookie="";
async function api(path,body,code=200){
  const response=await fetch(base+"/api/"+path,{headers:{cookie,...(body?{origin:base,"Content-Type":"application/json"}:{})},
   ...(body?{method:"POST",body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(55_000)});
  const set=response.headers.get("set-cookie");
  if(set)cookie=set.split(";")[0];
  const result=await response.json();
  assert.equal(response.status,code,path+" "+JSON.stringify({error:result.error,fields:result.fields}));
  return result;
}
const run=async()=>{
 const key=randomUUID();
 await api("register",{name:"AI acceptance test",email:"ai-"+key+"@example.test",password:randomUUID()});
 const space=await api("spaces",{name:"AI acceptance "+key});
 const route="workspace/"+space.id;
 const report="項目：港深聯合品牌推廣。目標：協同發佈品牌素材。深圳同事李敏負責海報製作，已完成 50%，預計需要 4 小時。Hong Kong reviewer Alex owns creative review and needs 6 hours. 香港嗰邊要等海報製作交付先開始審核。李敏交付海報俾 Alex 做 creative review。";
 await api(route+"/extract",{report,consent:false},400);
 const draft=await api(route+"/extract",{report,consent:true,deep});
 assert.equal(draft.kind,"draft");
 assert.equal((await api(route+"/extract",{report,consent:true,deep})).id,draft.id);
 assert.ok(draft.data.draft.tasks.length>=2);
 assert.ok(draft.data.draft.tasks.every(task=>task.due===null&&report.includes(task.evidence)));
 assert.ok((await api(route)).rows.every(row=>row.kind!=="task"));
 const applied=await api(route+"/confirmDraft",{id:draft.id,version:draft.version,draft:draft.data.draft,project:null,merge:false});
 const snapshot=await api(route);
 assert.ok(snapshot.rows.some(row=>row.id===applied.id&&row.kind==="project"));
 assert.ok(snapshot.rows.filter(row=>row.kind==="task"&&row.source==="zhihu").length>=2);
 const result=await api(route+"/advice",{query:"跨团队交接 验收标准 进度",consent:true,locale:"zh-CN",deep:false});
 assert.ok(result.advice&&result.sources.length>0);
 assert.ok(result.sources.every(source=>source.url.startsWith("https://")));
 console.log(JSON.stringify({ok:true,actualZhihu:true,deep,tasks:draft.data.draft.tasks.length,handovers:draft.data.draft.handovers.length,searchSources:result.sources.length}));
};
await run();

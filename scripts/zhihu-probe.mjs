const secret=process.env.ZHIHU_ACCESS_SECRET;
if(!secret) {console.error("ZHIHU_ACCESS_SECRET is missing");process.exit(2);}
const base="https://developer.zhihu.com";
const headers={Authorization:"Bearer "+secret,"X-Request-Timestamp":String(Math.floor(Date.now()/1000)),"Content-Type":"application/json"};
const checks=[
  ["quota","/api/v1/quota?APIIDs=zhida_openai,zhihu_search,knowledge"],
  ["search","/api/v1/content/zhihu_search?"+new URLSearchParams({Query:"跨团队验收交接",Count:"1"})],
  ["publicRag","/api/v1/knowledge/search",{Query:"项目交接",RecallScopes:["public"],Limit:1}],
  ["direct","/v1/chat/completions",{model:"zhida-fast-1p5",messages:[{role:"user",content:'Return only JSON {"verified":true}'}],stream:false}],
];
await Promise.all(checks.map(async ([label,path,body])=>{
  try {
    const response=await fetch(base+path,{headers,redirect:"error",signal:AbortSignal.timeout(42_000),...(body?{method:"POST",body:JSON.stringify(body)}:{})});
    const data=await response.json();
    const ok=response.ok&&(body?.model?Boolean(data.choices?.[0]?.message?.content):data.Code===0);
    console.log(JSON.stringify({label,status:response.status,code:data.Code??data.error?.code??null,ok,
      remaining:label==="quota"?data.Data?.map(({APIID,RemainingQuota})=>({APIID,RemainingQuota})):undefined}));
    if(!ok) process.exitCode=1;
  } catch(error) {
    console.error(label,error.name);
    process.exitCode=1;
  }
}));

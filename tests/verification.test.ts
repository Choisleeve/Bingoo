import assert from "node:assert/strict";
import test from "node:test";
import { createUser,openSession,userForSession } from "../lib/auth";
import { transaction } from "../lib/db";
import { confirmEmail,emailRequired } from "../lib/email";
import { hash,token } from "../lib/security";
import { guestTask } from "../lib/links";
import { context,insert,saveRecord } from "../lib/workspace";
import { overlapOptions } from "../lib/planning";
import { at,dateKey,DAY } from "../lib/holidays";
import { schemas } from "../lib/model";
import { NextRequest } from "next/server";
import { oauth } from "../lib/oauth";
import { parseAgentAdvice } from "../lib/zhihu";
import { collectInsight,researchInsight,type InsightContext } from "../lib/insight";
import { demo } from "../lib/demo";
import { advanceInsightDemo,insightDemo } from "../lib/insight-demo";
import { candidates,editCandidate } from "../lib/planning";

process.env.COBOARDER_DB_PATH="memory://";
delete process.env.DATABASE_URL;

test("Zhihu Agent can offer only a matching scheduling candidate",()=>{
  const result={summary:"Review time is short.",options:[
    {title:"Extend review",action:"Check the deadline first.",candidateType:"review"},
    {title:"Change the meeting",action:"Ask the meeting participants.",candidateType:"moveMeeting"},
  ],checks:["Confirm reviewer availability."],nextStep:"Ask the receiver to confirm."};
  const parsed=parseAgentAdvice(JSON.stringify(result),["review"]);
  assert.deepEqual(parsed?.options.map(option=>option.candidateType),["review",null]);
  assert.equal(parseAgentAdvice("Unstructured reply",["review"]),null);
});

test("insights keep workspace details out of Zhihu and reject invented evidence references",async(t)=>{
  const scenario:NonNullable<InsightContext>={target:"private-id",version:1,project:"private-project",
    facts:[{id:"private-id",version:1,kind:"handover",title:"CONFIDENTIAL EVENT"},
      {id:"private-task",version:1,kind:"task",title:"CONFIDENTIAL CUSTOMER"}],edges:[{from:"private-task",to:"private-id"}],blockedBy:["private-task"],
    codes:["hours","portfolio"],hours:{available:2,required:6},history:[{
      id:"private-history",title:"CONFIDENTIAL TITLE",outcome:"CONFIDENTIAL OUTCOME",confirmed:false,tags:["rework"],concern:true,
    }],candidates:[],preview:null};
  const previous=process.env.ZHIHU_ACCESS_SECRET;
  process.env.ZHIHU_ACCESS_SECRET="unit-test-fixture";
  const fake=t.mock.method(globalThis,"fetch",async(url:string,options?:RequestInit)=>{
    assert.doesNotMatch(url+String(options?.body),/CONFIDENTIAL|private-id|private-project|private-history|private-task/);
    if(url.includes("zhihu_search"))return Response.json({Data:[{Title:"Public practice",Url:"https://www.zhihu.com/question/1",ContentText:"Review independently."}]});
    assert.match(String(options?.body),/rework/);
    const report={choices:[
      {option:99,sources:[1],history:[1],title:"先查测试与接口等瓶颈环节排队"},
      {option:2,sources:[1,4],history:[1,3],title:"锁定8条依赖"},
    ]};
    return Response.json({choices:[{message:{content:JSON.stringify(report)}}]});
  });
  try{
    assert.equal((await researchInsight(scenario,"en",false)).calls,0);
    assert.equal(fake.mock.callCount(),0);
    const result=await researchInsight(scenario,"en",true);
    assert.equal(fake.mock.callCount(),2);
    assert.deepEqual(result.report?.steps,[
      {action:"askProgress",target:"private-task",sources:[],history:[]},
      {action:"askReviewTime",target:"private-id",sources:[1],history:[1]},
    ]);
    assert.doesNotMatch(JSON.stringify(result.report),/接口|8条依赖|99/);
  }finally{
    if(previous===undefined)delete process.env.ZHIHU_ACCESS_SECRET;else process.env.ZHIHU_ACCESS_SECRET=previous;
  }
});

test("frozen demo clock yields repeatable risk facts and a validated edited sandbox review",async(t)=>{
  t.mock.timers.enable({apis:["Date"],now:new Date("2026-12-05T11:00:00+08:00")});
  await transaction(async q=>{
    const user=await createUser(q,"Insight demo fixture");
    const nova=await context(q,user,await insightDemo(q,user));
    const handover=nova.rows.find(item=>item.kind==="handover")!;
    const baseline=await collectInsight(q,nova,handover.id);
    assert.ok(baseline);
    assert.equal(baseline.codes.includes("hours"),false);
    await advanceInsightDemo(q,nova,user,handover.version);
    const scenario=await collectInsight(q,nova,handover.id);
    assert.ok(scenario);
    assert.deepEqual(scenario.hours,{available:2,required:6});
    await assert.rejects(advanceInsightDemo(q,nova,user,handover.version));
    assert.ok(scenario.codes.includes("portfolio"));
    assert.equal(scenario.history.length,4);
    assert.ok(scenario.edges.length>0);
    assert.deepEqual(scenario,await collectInsight(q,nova,handover.id));
    const standard=await context(q,user,await demo(q,user));
    const target=standard.rows.find(item=>item.kind==="handover")!;
    const [candidate]=await candidates(q,standard,target.id);
    const edit={expected:candidate.change.expected??undefined,windowEnd:candidate.change.windowEnd??undefined};
    const edited=await editCandidate(q,standard,target.id,target.version,edit,candidate.preview);
    const review=await collectInsight(q,standard,target.id,edited.preview,{edit,basePreview:candidate.preview});
    assert.equal(review?.candidates[0]?.preview,edited.preview);
    assert.equal(review?.candidates[0]?.validated,true);
  });
});

test("overlap suggestions find a conflict from either side and stop after it is resolved",async()=>{
  await transaction(async q=>{
    const user=await createUser(q,"Overlap fixture");
    const {rows:[space]}=await q<{id:string}>("SELECT id FROM workspaces WHERE owner=$1",[user.id]);
    const c=await context(q,user,space.id,true);
    const day=dateKey(Date.now()+7*DAY);
    const time=(value:string)=>new Date(at(day,value)).toISOString();
    const earlier=await insert(q,c,"event",schemas.event.parse({title:"Earlier",city:"HK",start:time("09:00"),end:time("11:00"),mode:"online"}),{visibility:"private"});
    const later=await insert(q,c,"event",schemas.event.parse({title:"Later",city:"HK",start:time("10:00"),end:time("11:00"),mode:"online",locked:true}),{visibility:"private"});
    assert.deepEqual(await overlapOptions(q,c,later.id),[]);
    const [option]=await overlapOptions(q,c,earlier.id);
    assert.equal(option?.type,"rescheduleEvent");
    assert.ok(Date.parse(option.start)>=Date.parse(time("11:00")));
    assert.equal(Date.parse(option.end)-Date.parse(option.start),2*3600_000);
    await saveRecord(q,c,{kind:"event",id:earlier.id,version:earlier.version,data:{...earlier.data,start:option.start,end:option.end}});
    assert.deepEqual(await overlapOptions(q,c,earlier.id),[]);
  });
});

test("Production requires an explicit switch to pause email verification",()=>{
  const settings={COBOARDER_REQUIRE_EMAIL:"",APP_ORIGIN:"https://bingoo.example.test",RAILWAY_ENVIRONMENT_NAME:"test",COBOARDER_TEST_SKIP_EMAIL_VERIFICATION:"1"};
  const previous=Object.fromEntries(Object.keys(settings).map(key=>[key,process.env[key]]));
  Object.assign(process.env,settings);
  try {
    assert.equal(emailRequired(),false);
    process.env.RAILWAY_ENVIRONMENT_NAME="production";
    assert.equal(emailRequired(),true);
    process.env.COBOARDER_REQUIRE_EMAIL="0";
    assert.equal(emailRequired(),false);
    delete process.env.COBOARDER_REQUIRE_EMAIL;
    process.env.RAILWAY_ENVIRONMENT_NAME="test";
    delete process.env.COBOARDER_TEST_SKIP_EMAIL_VERIFICATION;
    assert.equal(emailRequired(),true);
  } finally {
    for(const [key,value] of Object.entries(previous)) {
      if(value===undefined)delete process.env[key];else process.env[key]=value;
    }
  }
});

test("email ownership token requires the initiating session, expires and is single-use",async()=>{
  const {user,session,other,valid,expired}=await transaction(async q=>{
    const user=await createUser(q,"Email owner","validation@example.test","qa");
    const session=await openSession(q,user),other=await openSession(q,user),valid=token(),expired=token();
    await q("INSERT INTO email_verifications VALUES($1,$2,$3,now()+interval '30 minutes'),($4,$2,$3,now()-interval '1 minute')",
      [hash(valid),user.id,hash(session),hash(expired)]);
    return {user,session,other,valid,expired};
  });
  await assert.rejects(confirmEmail(user,other,valid),{code:"linkExpired"});
  await assert.rejects(confirmEmail(user,session,expired),{code:"linkExpired"});
  await confirmEmail(user,session,valid);
  await assert.rejects(confirmEmail(user,session,valid),{code:"linkExpired"});
  assert.equal((await userForSession(session))?.emailVerified,true);
});

test("an expired guest link cannot reveal its task",async()=>{
  const secret=token();
  await transaction(async q=>{
    const user=await createUser(q,"Guest link owner");
    const {rows:[space]}=await q<{id:string}>("SELECT id FROM workspaces WHERE owner=$1",[user.id]);
    const c=await context(q,user,space.id,true);
    const task=await insert(q,c,"task",schemas.task.parse({title:"Private fixture"}));
    await q("INSERT INTO links(hash,workspace_id,kind,target,expires_at) VALUES($1,$2,'guest',$3,now()-interval '1 minute')",
      [hash(secret),space.id,task.id]);
  });
  await assert.rejects(transaction(q=>guestTask(q,secret)),{code:"linkExpired"});
});

test("Disabled Zhihu OAuth redirects to the configured public origin behind a proxy",async(t)=>{
  const fetchSpy=t.mock.method(globalThis,"fetch",()=>{throw new Error("Disabled OAuth must not call Zhihu");});
  const origin=process.env.APP_ORIGIN, stateVerified=process.env.ZHIHU_OAUTH_STATE_VERIFIED;
  process.env.APP_ORIGIN="https://bingoo.example.test";
  process.env.ZHIHU_OAUTH_STATE_VERIFIED="false";
  try {
    for(const route of ["oauth/start","oauth/callback"]) {
      const req=new NextRequest("http://0.0.0.0:3000/api/"+route);
      const response=await oauth(req,route,null);
      assert.equal(response.headers.get("location"),"https://bingoo.example.test/?oauth=oauthUnavailable");
    }
    assert.equal(fetchSpy.mock.callCount(),0);
  } finally {
    if(origin===undefined)delete process.env.APP_ORIGIN;else process.env.APP_ORIGIN=origin;
    if(stateVerified===undefined)delete process.env.ZHIHU_OAUTH_STATE_VERIFIED;else process.env.ZHIHU_OAUTH_STATE_VERIFIED=stateVerified;
  }
});

test("Zhihu OAuth callback refuses a missing or mismatched state before token exchange",async(t)=>{
  const fetchSpy=t.mock.method(globalThis,"fetch",()=>{throw new Error("OAuth token exchange must not run");});
  const settings={APP_ORIGIN:"https://coborder.example.test",ZHIHU_OAUTH_APP_ID:"fixture",ZHIHU_OAUTH_APP_KEY:"fixture",
    ZHIHU_OAUTH_REDIRECT_URI:"https://coborder.example.test/api/oauth/callback",ZHIHU_OAUTH_STATE_VERIFIED:"true"};
  const previous=Object.fromEntries(Object.keys(settings).map(key=>[key,process.env[key]]));
  Object.assign(process.env,settings);
  const authState=token();
  try {
    for(const state of ["","different"]) {
      const url=new URL("/api/oauth/callback?authorization_code=fixture",settings.APP_ORIGIN);
      if(state)url.searchParams.set("state",state);
      const cookie=encodeURIComponent(JSON.stringify({state:authState,session:hash(""),mode:"login"}));
      const response=await oauth(new NextRequest(url,{headers:{cookie:"__Host-cb_zhihu_state="+cookie}}),"oauth/callback",null);
      assert.match(response.headers.get("location")??"",/oauth=oauthFailed/);
    }
    assert.equal(fetchSpy.mock.callCount(),0);
  } finally {
    for(const [key,value] of Object.entries(previous)) {
      if(value===undefined)delete process.env[key];else process.env[key]=value;
    }
  }
});

test("city work hours and holidays constrain a real shared window without exposing private titles",async()=>{
  const {collaborationWindows}=await import("../lib/dual-city");
  const {cityWorkSchema}=await import("../lib/city-work");
  const {office}=await import("../lib/schedule");
  await transaction(async q=>{
    const actor=await createUser(q,"Window QA owner");
    const reviewer=await createUser(q,"Window QA Hong Kong");
    const {rows:[space]}=await q<{id:string}>("SELECT id FROM workspaces WHERE owner=$1",[actor.id]);
    await q("INSERT INTO memberships VALUES($1,$2,'member')",[space.id,reviewer.id]);
    const profile=cityWorkSchema.parse({base:"SZ",week:["SZ","SZ","SZ","SZ","SZ","rest","rest"],
      hours:{start:"09:00",end:"17:00",breakStart:"12:00",breakEnd:"13:00"}});
    await q("UPDATE users SET settings=$1 WHERE id=$2",[JSON.stringify({cityWork:profile}),actor.id]);
    const c=await context(q,{...actor,settings:{cityWork:profile}},space.id);
    await insert(q,c,"rule",schemas.rule.parse({...office,title:"HK office",city:"HK",scope:"personal",target:reviewer.id,
      segments:[{start:"10:00",end:"12:00"},{start:"13:00",end:"16:00"}],off:["2026-12-15"]}),{owner:reviewer.id});
    await insert(q,c,"event",schemas.event.parse({title:"SECRET PRIVATE SLOT",assignee:reviewer.id,start:"2026-12-14T11:00:00+08:00",end:"2026-12-14T11:30:00+08:00"}),{owner:reviewer.id,visibility:"busy"});
    const request={day:"2026-12-14",members:[actor.id,reviewer.id],place:"online"} as const;
    const input={...request,members:[...request.members]};
    const window=await collaborationWindows(q,c,input);
    assert.deepEqual(window.joint,[[at(input.day,"10:00"),at(input.day,"11:00")],[at(input.day,"11:30"),at(input.day,"12:00")],[at(input.day,"13:00"),at(input.day,"16:00")]]);
    assert.doesNotMatch(JSON.stringify(window),/SECRET PRIVATE SLOT/);
    assert.deepEqual((await collaborationWindows(q,c,{...input,day:"2026-12-15"})).joint,[]);
    const weekend=await collaborationWindows(q,c,{...input,day:"2026-12-19"});
    assert.deepEqual(weekend.joint,[]);
    assert.ok(weekend.people.every(person=>person.reason==="cityWindowRest"));
    assert.equal(weekend.nextDay,"2026-12-21");
    const holiday=await collaborationWindows(q,c,{...input,day:"2026-12-25"});
    assert.equal(holiday.people.find(person=>person.id===reviewer.id)?.reason,"cityWindowHoliday");
    assert.doesNotMatch(JSON.stringify({weekend,holiday}),/SECRET PRIVATE SLOT/);
  });
});

test("mixed-language report cues preserve phrases and never invent a precise time",async()=>{
  const {reportSignals}=await import("../lib/city-language");
  const report="聽朝俾個 draft 我哋望望先，client 嗰邊未 final confirm，唔好住出街。";
  const cues=reportSignals(report);
  assert.deepEqual(cues.map(item=>item.key),["draft","reviewFirst","clientPending","holdPublication","timeUnconfirmed"]);
  assert.ok(cues.every(item=>report.includes(item.evidence)));
});

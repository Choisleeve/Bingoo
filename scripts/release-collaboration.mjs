import assert from "node:assert/strict";
import { chromium, devices, webkit } from "playwright";
import { access, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";

const file=process.env.COBOARDER_DEMO_ACCOUNTS_FILE;
if(!file||!process.env.CRON_SECRET)throw new Error("Provide the demo fixture path and CRON_SECRET.");
const fixture=JSON.parse(await readFile(file,"utf8"));
const origin=new URL(fixture.origin).origin;
if(!["localhost","127.0.0.1"].includes(new URL(origin).hostname))throw new Error("Use a dedicated loopback rehearsal instance.");
const endpoint="workspace/"+fixture.workspace;
const chrome="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const executablePath=await access(chrome).then(()=>chrome,()=>undefined);
const desktop=await chromium.launch({headless:true,executablePath});
const mobile=await webkit.launch({headless:true});
const coordinator=await desktop.newContext({viewport:{width:1440,height:900},locale:"en"});
const reviewer=await mobile.newContext({...devices["iPhone 13"],locale:"en"});
const guest=await desktop.newContext();
const browserRequest=async(context,path,body,status=200)=>{
  const response=await context.request.fetch(origin+"/api/"+path,{method:body?"POST":"GET",...(body?{data:body,headers:{origin}}:{})});
  assert.equal(response.status(),status,path);
  return response.json();
};
const work=(context,operation,data,status)=>browserRequest(context,endpoint+(operation?"/"+operation:""),data,status);
const reminderName="QA release handoff "+randomUUID().slice(0,8);
try {
  await Promise.all([coordinator,reviewer].map(async(context,index)=>{
    await context.addInitScript(workspace=>{
      try {localStorage.setItem("cb-locale","en");localStorage.setItem("cb-space",workspace);} catch {}
    },fixture.workspace);
    const {email,password}=fixture.accounts[index];
    await browserRequest(context,"login",{email,password});
  }));
  const leadView=await work(coordinator),memberView=await work(reviewer);
  assert.notEqual(leadView.space.role,memberView.space.role);
  const person=leadView.rows.find(row=>row.kind==="person"&&row.data.city==="HK");
  assert.ok(person?.data.user);
  const project=leadView.rows.find(row=>row.kind==="project");
  const [leadPage,memberPage]=await Promise.all([coordinator.newPage(),reviewer.newPage()]);
  const projectUrl=origin+"/projects?target="+project.id;
  await Promise.all([leadPage.goto(projectUrl),memberPage.goto(projectUrl)]);
  await Promise.all([leadPage,memberPage].map(page=>page.getByRole("heading",{name:"City progress"}).waitFor()));
  const overdue=new Date(Date.now()-3600000).toISOString();
  const task=await work(coordinator,"save",{kind:"task",project:project.id,data:{title:reminderName,city:"HK",assignee:person.id,due:overdue,hours:2}});
  await memberPage.getByRole("button",{name:new RegExp(reminderName)}).waitFor({timeout:20000});
  const cron=async()=>{
    const response=await fetch(origin+"/api/cron",{headers:{authorization:"Bearer "+process.env.CRON_SECRET}});
    assert.equal(response.status,200);
    return response.json();
  };
  await cron();
  const [reviewerState,coordinatorState]=await Promise.all([work(reviewer),work(coordinator)]);
  const request=reviewerState.rows.find(row=>row.kind==="followup"&&row.data.target===task.id);
  assert.ok(request);
  assert.ok(reviewerState.rows.some(row=>row.kind==="notification"&&row.data.target===request.id));
  assert.ok(!coordinatorState.rows.some(row=>row.kind==="notification"&&row.data.target===request.id));
  await cron();
  assert.equal((await work(reviewer)).rows.filter(row=>row.kind==="followup"&&row.data.target===task.id).length,1);
  await work(reviewer,"progress",{id:task.id,version:task.version,progress:{status:"active",percent:40,note:"Ready for review"}});
  assert.equal((await work(coordinator)).rows.find(row=>row.id===request.id)?.data.status,"answered");
  const invite=await work(coordinator,"link",{kind:"guest",target:task.id,days:1});
  const external=await browserRequest(guest,"guest/"+invite.token);
  assert.deepEqual(Object.keys(external).sort(),["city","title"]);
  await browserRequest(guest,"guest/"+invite.token,{requestId:randomUUID(),progress:{status:"done",percent:100,note:"QA completion"}});
  assert.equal((await work(coordinator)).rows.find(row=>row.id===task.id)?.data.percent,100);
  await work(coordinator,"revoke",{id:invite.id});
  await browserRequest(guest,"guest/"+invite.token,undefined,404);
  console.log("PASS: independent desktop Chrome and mobile WebKit accounts, polling sync, Cron notices and deduplication, member feedback, restricted guest update and revocation");
} finally {await Promise.all([desktop.close(),mobile.close()]);}

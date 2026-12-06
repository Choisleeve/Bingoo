import assert from "node:assert/strict";
import { chromium } from "playwright";
import { randomUUID } from "node:crypto";
import { access, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const base=process.env.COBOARDER_TEST_URL??"http://127.0.0.1:4317";
const chrome=process.env.COBOARDER_CHROME??"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const executablePath=await access(chrome).then(()=>chrome,()=>undefined);
const profile=await mkdtemp(join(tmpdir(),"coborder-push-"));
const context=await chromium.launchPersistentContext(profile,{headless:process.env.COBOARDER_PUSH_HEADFUL!=="1",executablePath,ignoreDefaultArgs:["--disable-background-networking"]});
const page=context.pages()[0]??await context.newPage();
const api=async (path,data)=>{
  const response=await context.request.fetch(base+"/api/"+path,{method:data?"POST":"GET",...(data?{data,headers:{origin:base}}:{})});
  assert.equal(response.status(),200,path);
  return response.json();
};
try {
  const uid=randomUUID();
  await api("register",{name:"Push verification account",email:"push-"+uid+"@example.test",password:randomUUID()});
  const space=await api("spaces",{name:"Push verification"});
  await api("settings",{locale:"en",push:true});
  const session=await api("session");
  assert.ok(session.push,"Server VAPID configuration required");
  await page.goto(base);
  await context.grantPermissions(["notifications"],{origin:base});
  const permission=await page.evaluate(()=>({permission:Notification.permission,secure:isSecureContext}));
  console.log("Browser permissions",permission);
  const subscription=await page.evaluate(async key=>{
    await navigator.serviceWorker.register("/sw.js");
    const registration=await navigator.serviceWorker.ready;
    const applicationServerKey=Uint8Array.from(atob(key.replace(/-/g,"+").replace(/_/g,"/")),char=>char.charCodeAt(0));
    const deadline=AbortSignal.timeout(30_000);
    const timeout=new Promise((_,reject)=>deadline.addEventListener("abort",()=>reject(new Error("Chrome push subscription timed out")),{once:true}));
    const result=await Promise.race([registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey}),timeout]);
    return result.toJSON();
  },session.push);
  assert.ok(subscription.endpoint);
  await api("push",{endpoint:subscription.endpoint,keys:subscription.keys,expirationTime:subscription.expirationTime??null});
  await api("workspace/"+space.id+"/save",{kind:"event",data:{title:"Push test reminder",mode:"online",start:new Date(Date.now()+60_000).toISOString(),end:new Date(Date.now()+3600_000).toISOString(),reminder:2}});
  const response=await fetch(base+"/api/cron",{headers:{Authorization:"Bearer "+process.env.CRON_SECRET}});
  assert.equal(response.status,200);
  const cron=await response.json();
  assert.ok(cron.pushAttempts>=1);
  await page.waitForFunction(async()=>{
    const registration=await navigator.serviceWorker.ready;
    return (await registration.getNotifications()).some(notification=>notification.title==="Bingoo"&&notification.body==="You have a Bingoo update.");
  },undefined,{timeout:20_000});
  console.log("PASS: real Chrome push subscription, VAPID delivery, Service Worker notification");
  await api("push/remove",{endpoint:subscription.endpoint});
} finally {
  await context.close();
  await rm(profile,{recursive:true,force:true});
}

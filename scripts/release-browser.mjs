import assert from "node:assert/strict";
import { chromium, devices, webkit } from "playwright";
import { randomUUID } from "node:crypto";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";

import { tmpdir } from "node:os";
import { join } from "node:path";

const origin=process.env.COBOARDER_TEST_URL??"http://127.0.0.1:4323";
if(new URL(origin).protocol!=="http:"||!["127.0.0.1","localhost"].includes(new URL(origin).hostname)) {
  throw new Error("This suite creates disposable fixtures. Use an isolated loopback release rehearsal.");
}
const chrome="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const executablePath=await access(chrome).then(()=>chrome,()=>undefined);
const locales=["zh-CN","zh-HK","en"];
const translations=Object.fromEntries(await Promise.all(locales.map(async locale=>
  [locale,JSON.parse(await readFile(new URL("../locales/"+locale+".json",import.meta.url),"utf8"))])));
for(const locale of locales) assert.deepEqual(Object.keys(translations[locale]).sort(),Object.keys(translations.en).sort());

async function suite(browser,device,locale,inspectInstallability) {
  const context=await browser.newContext({...device,locale,serviceWorkers:"allow"});
  const faults=[];
  await context.addInitScript(locale=>{try {localStorage.setItem("cb-locale",locale);} catch {}},locale);
  const words=translations[locale];
  const page=await context.newPage();
  page.on("pageerror",error=>faults.push(error.message));
  const api=async(path,body,status=200)=>{
    const response=await context.request.fetch(origin+"/api/"+path,{
      method:body?"POST":"GET",...(body?{data:body,headers:{origin}}:{})
    });
    assert.equal(response.status(),status,path);
    return response.json();
  };
  const checkWidth=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  try {
    await page.goto(origin);
    if(device.viewport.width<=650)await page.getByRole("button",{name:words.authHaveAccount,exact:true}).click();
    await page.getByRole("heading",{name:words.welcome,exact:true}).waitFor();
    await checkWidth();
    await page.getByLabel(words.email,{exact:true}).fill("invalid-"+randomUUID()+"@example.test");
    await page.getByLabel(words.password,{exact:true}).fill("unrecognized-password");
    await page.getByRole("button",{name:words.signIn,exact:true}).click();
    await page.getByRole("alert").filter({hasText:words.loginFailed}).waitFor();

    const id=randomUUID();
    await api("register",{name:"Release QA",email:"browser-stage-"+id+"@example.test",password:id});
    for(const [route,key] of [["/","calendar"],["/inbox","inbox"],["/projects","projects"],["/profile","profile"]]) {
      await page.goto(origin+route);
      if(key==="profile") await page.getByRole("heading",{name:words.settings,exact:true}).waitFor();
      else await page.getByRole("heading",{name:words[key],exact:true}).first().waitFor();
      if(key==="projects") await page.getByText(words.empty,{exact:true}).first().waitFor();
      if(key==="inbox") {
        await page.getByText(words.empty,{exact:true}).first().waitFor();
      }
      if(key==="profile") {
        for(const key of ["rules","settings"]) {
          await page.locator(".profile-tabs").getByRole("button",{name:words[key],exact:true}).click();
          await checkWidth();
        }
        await page.getByRole("heading",{name:words.install,exact:true}).waitFor();
      }
      await checkWidth();
    }
    const demo=await api("spaces",{demo:true,locale});
    const workspace=await api("workspace/"+demo.id);
    const task=workspace.rows.find(row=>row.kind==="task");
    const link=await api("workspace/"+demo.id+"/link",{kind:"guest",target:task.id,days:1});
    await page.goto(origin+"/guest/"+link.token);
    await page.getByRole("heading",{name:words.guestTitle,exact:true}).waitFor();
    await page.getByRole("button",{name:words.submit,exact:true}).waitFor();
    await checkWidth();
    await api("workspace/"+demo.id+"/revoke",{id:link.id});
    await page.reload();
    await page.getByRole("alert").filter({hasText:words.linkExpired}).waitFor();
    const manifest=await (await context.request.get(origin+"/manifest.webmanifest")).json();
    assert.equal(manifest.display,"standalone");
    assert.ok(manifest.icons.some(icon=>icon.sizes==="512x512"));
    assert.ok(await page.evaluate(async()=>Boolean((await navigator.serviceWorker.ready).active)));
    if(inspectInstallability) {
      const cdp=await context.newCDPSession(page);
      const {installabilityErrors}=await cdp.send("Page.getInstallabilityErrors");
      assert.deepEqual(installabilityErrors.filter(item=>item.errorId!=="in-incognito"),[]);
      if(locale==="en") {
        await context.setOffline(true);
        await page.goto(origin+"/projects");
        await page.getByText("You’re offline. Refresh when you reconnect.").waitFor();
        await context.setOffline(false);
      }
    }
    assert.deepEqual(faults,[]);
    console.log(JSON.stringify({locale,viewport:device.viewport,width:"pass",routes:"login/calendar/inbox/projects/profile/guest",manifest:true,installability:inspectInstallability?"CDP assessment":"manifest only"}));
  } finally {await context.close();}
}
const chromeBrowser=await chromium.launch({headless:true,executablePath});
let safari;
const installProfile=await mkdtemp(join(tmpdir(),"coborder-install-"));
try {
  const installedContext=await chromium.launchPersistentContext(installProfile,{headless:true,executablePath});
  try {
    const page=installedContext.pages()[0];
    await page.goto(origin);
    await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
    const cdp=await installedContext.newCDPSession(page);
    const result=await cdp.send("Page.getInstallabilityErrors");
    assert.deepEqual(result.installabilityErrors,[]);
    console.log("PASS: regular Chrome profile reports no installation eligibility errors");
  } finally {await installedContext.close();}
  for(const locale of locales) await suite(chromeBrowser,locale==="zh-CN"?{viewport:{width:1440,height:900}}:devices["Pixel 7"],locale,true);
  safari=await webkit.launch({headless:true});
  for(const locale of locales) await suite(safari,devices["iPhone 13"],locale,false);
} finally {await safari?.close();await chromeBrowser.close();await rm(installProfile,{force:true,recursive:true});}

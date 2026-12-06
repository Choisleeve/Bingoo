import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
import {performance} from "node:perf_hooks";
import {chromium,devices,webkit} from "playwright";

const baseURL=process.env.COBOARDER_TEST_URL??"http://127.0.0.1:4149";
const output="output/final-release";
const [desktop,phone]=await Promise.all([chromium.launch({channel:"chrome"}),webkit.launch()]);
await mkdir(output,{recursive:true});
const scenarios=[
  {name:"1440-cn-light",browser:desktop,context:{viewport:{width:1440,height:900}},locale:"zh-CN",light:true,labels:["开始体验","处理审核风险","交给 Bingoo","征询审核人","确认并应用","推进演示并保存经验","交接已验收，经验已保存"]},
  {name:"390-hk-light",browser:phone,context:devices["iPhone 13"],locale:"zh-HK",light:true,labels:["開始體驗","處理審核風險","交給 Bingoo","徵詢審核人","確認並套用","推進示範並儲存經驗","交接已驗收，經驗已儲存"]},
  {name:"768-en-dark",browser:desktop,context:{viewport:{width:768,height:940}},locale:"en",light:false,labels:["Start experience","Handle the review risk","Hand off to Bingoo","Ask the reviewer","Confirm and apply","Advance demo and save lesson","Handoff accepted and lesson saved"]},
];
const identities=[];
try{
  for(const entry of scenarios){
    const ctx=await entry.browser.newContext({baseURL,...entry.context,reducedMotion:"reduce"});
    await ctx.addInitScript(({locale,light})=>{localStorage.setItem("guide-locale",locale);localStorage.setItem("guide-theme",light?"light":"dark");},
      {locale:entry.locale,light:entry.light});
    const page=await ctx.newPage();
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    const screenshot=async name=>page.screenshot({path:output+"/"+entry.name+"-"+name+".png",animations:"disabled"});
    await page.goto("/experience");
    await page.getByRole("button",{name:entry.labels[0],exact:true}).waitFor();
    await screenshot("entry");
    const durations=[];
    const started=performance.now();
    let checkpoint=started;
    for(let step=0;step<6;step++){
      await page.getByRole("button",{name:entry.labels[step],exact:true}).click();
      if(step===5)await page.getByRole("heading",{name:entry.labels[6],exact:true}).waitFor();
      else {
        const label=entry.labels[step+1];
        await page.getByRole("button",{name:label,exact:true}).waitFor();
        await page.waitForFunction(text=>[...document.querySelectorAll(".guide-panel button")].some(button=>
          button.textContent.trim()===text&&!button.disabled),label);
      }
      const now=performance.now();
      durations.push(Math.round(now-checkpoint));
      checkpoint=now;
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
      assert.ok(overflow<=2,entry.name+" step "+step+" overflow "+overflow);
      if([0,2,3,5].includes(step))await screenshot(["brief","report","sandbox","replan","","complete"][step]);
    }
    const state=await page.evaluate(async()=>fetch("/api/experience/progress",{headers:{"x-bingoo-experience":"1"}}).then(response=>response.json()));
    identities.push(state.workspace);
    assert.equal(state.step,5);
    const refs=state.knowledge?.sources?.length??0;
    if(process.env.COBOARDER_REQUIRE_ZHIHU==="1")assert.ok(refs>0,JSON.stringify(state.run.state.error));
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({device:entry.name,elapsedMs:Math.round(performance.now()-started),screenWaitMs:durations,
      sources:refs,fromSearchCache:state.knowledge?.cached===true,insightCalls:state.insightCalls,actionableSuggestions:state.advice?.length??0}));
    await ctx.close();
  }
  assert.equal(new Set(identities).size,scenarios.length);
  const ctx=await desktop.newContext({baseURL,viewport:{width:1024,height:880}});
  const page=await ctx.newPage();
  await page.goto("/experience/explore");
  await page.getByRole("button",{name:"自由探索",exact:true}).click();
  await page.getByRole("combobox",{name:"演示日期"}).waitFor();
  await page.getByRole("link",{name:"排期方案",exact:true}).first().click();
  await page.getByRole("heading",{name:"排期方案",exact:true}).waitFor();
  assert.ok(new URL(page.url()).pathname.startsWith("/experience/"));
  await page.screenshot({path:output+"/1024-explore.png",animations:"disabled"});
  await page.getByRole("button",{name:"重置体验",exact:true}).click();
  await page.getByRole("combobox",{name:"演示日期"}).waitFor();
  assert.equal(await page.getByRole("combobox",{name:"演示日期"}).inputValue(),"2026-12-06");
  await ctx.close();
}finally{await Promise.all([desktop.close(),phone.close()]);}

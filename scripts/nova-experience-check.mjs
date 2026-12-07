import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {chromium,devices,webkit} from "playwright";

const baseURL=process.env.COBOARDER_TEST_URL??"http://127.0.0.1:4160";
const output="output/nova-15";
const [chromiumBrowser,webkitBrowser]=await Promise.all([chromium.launch({channel:"chrome"}),webkit.launch()]);
const priorities=[6,10,16,17,20];
const day=number=>"2026-12-"+String(number).padStart(2,"0");
const headers={"x-bingoo-experience":"1"};
await mkdir(output,{recursive:true});
async function request(context,path,data,status=200,experience=true){
  const options={headers:experience?headers:{}};
  const result=await (data===undefined?context.request.get("/api/"+path,options):context.request.post("/api/"+path,{...options,data}));
  assert.equal(result.status(),status,path);
  return result.json();
}
async function launch(browser,options,theme){
  const context=await browser.newContext({baseURL,...options,locale:"zh-CN"});
  await context.addInitScript(theme=>{localStorage.setItem("guide-theme",theme);},theme);
  const page=await context.newPage();
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto("/");
  await page.getByRole("link",{name:"访客登录",exact:true}).click();
  const selection=page.getByRole("combobox",{name:"演示日期",exact:true});
  await selection.waitFor({timeout:30_000});
  assert.equal(await selection.inputValue(),day(6));
  assert.equal(await page.locator("main .nova-brief").count(),0);
  const layout=await page.evaluate(()=>{
    const bounds=selector=>document.querySelector(selector).getBoundingClientRect();
    const title=[".calendar-overview",".phone-calendar-intro"].map(bounds).find(box=>box.height>0);
    return {toolbarBottom:bounds(".workspace-toolbar").bottom,titleBottom:title.bottom,
      dateTop:bounds(".nova-toolbar").top,dateBottom:bounds(".nova-toolbar").bottom,
      calendarTop:bounds(".calendar-surface").top};
  });
  assert.ok(layout.dateTop>=Math.max(layout.toolbarBottom,layout.titleBottom)-1,JSON.stringify(layout));
  assert.ok(layout.calendarTop-layout.dateBottom>=0&&layout.calendarTop-layout.dateBottom<=24,JSON.stringify(layout));
  assert.equal(await page.getByText("三分钟安排一场双城发布会",{exact:true}).count(),0);
  assert.equal((await request(context,"session",undefined,200,false)).user,null);
  assert.match(page.url(),/\/experience\?/);
  return {context,page,selection,errors,id:new URL(page.url()).searchParams.get("workspace")};
}
try{
  const standard=await launch(chromiumBrowser,{viewport:{width:1440,height:960}},"light");
  const mobile=await launch(webkitBrowser,devices["iPhone 13"],"light");
  const tablet=await launch(chromiumBrowser,{viewport:{width:768,height:1024}},"dark");
  assert.equal(new Set([standard.id,mobile.id,tablet.id]).size,3);
  await request(standard.context,"workspace/"+mobile.id,undefined,403);

  const summary=[];
  const prefix="workspace/"+standard.id;
  for(let index=6;index<=20;index++){
    const date=day(index);
    const brief={};
    for(const phase of ["morning","daytime","evening"]){
      const selected=await request(standard.context,"experience/progress",{action:"date",day:date,phase});
      assert.equal(selected.date,date);
      assert.equal(selected.phase,phase);
      assert.equal(selected.brief.day,date);
      assert.equal(selected.brief.phase,phase==="evening"?"evening":"morning");
      brief[phase]={agenda:selected.brief.agenda.length,risks:selected.brief.risks,completed:selected.brief.done.length,window:selected.brief.joint.length};
    }
    const snapshot=await request(standard.context,prefix);
    assert.equal(new Date(snapshot.now+8*3600000).toISOString().slice(0,10),date);
    const video=snapshot.rows.find(row=>row.data.title==="品牌宣传片");
    assert.equal(Boolean(video.data.eta),index>=16);
    assert.notEqual(snapshot.rows.find(row=>row.data.title==="宣传物料交付与香港品牌审核").data.state,"accepted");
    const names=new Map([...snapshot.members.map(member=>[member.id,member.name]),
      ...snapshot.rows.filter(row=>row.kind==="person").map(row=>[row.id,row.data.title])]);
    const events=snapshot.rows.filter(row=>row.kind==="event"&&new Date(Date.parse(row.data.start)+8*3600000).toISOString().slice(0,10)===date)
      .sort((a,b)=>a.data.start.localeCompare(b.data.start))
      .map(row=>({title:row.data.title,start:row.data.start,end:row.data.end,city:row.data.city,category:row.data.category,owner:names.get(row.data.assignee??row.owner)}));
    const milestones=snapshot.rows.flatMap(row=>{
      if(row.kind!=="task"&&row.kind!=="handover")return [];
      const scheduled=row.kind==="task"?row.data.due:row.data.expected;
      if(!scheduled||new Date(Date.parse(scheduled)+8*3600000).toISOString().slice(0,10)!==date)return [];
      const owner=row.kind==="task"?names.get(row.data.assignee):[names.get(row.data.provider),names.get(row.data.receiver)].filter(Boolean).join(" → ");
      return [{title:row.data.title,scheduled,kind:row.kind,owner}];
    });
    assert.ok(events.length>=2,date);
    const weekend=[6,12,13,19,20].includes(index);
    if(weekend)assert.ok(events.every(event=>event.category==="life"));
    else if(index!==17)assert.ok(brief.morning.window>0,date);
    summary.push({date,weekend,events,milestones,brief});
  }
  const back=await request(standard.context,"experience/progress",{action:"date",day:day(6),phase:"morning"});
  assert.equal(back.date,day(6));
  assert.ok(!(await request(standard.context,prefix)).rows.find(row=>row.data.title==="品牌宣传片").data.eta);
  assert.equal((await request(mobile.context,"experience/progress")).date,day(6));

  for(const [label,device,cases] of [
    ["desktop",standard,[[6,"morning"],[16,"daytime"],[17,"morning"],[20,"evening"]]],
    ["phone",mobile,[[6,"morning"],[10,"morning"],[16,"daytime"],[18,"evening"]]],
    ["tablet",tablet,[[13,"evening"],[17,"morning"],[20,"evening"]]],
  ]){
    await device.page.reload();
    await device.selection.waitFor({timeout:30_000});
    const assistant=device.page.locator(".assistant");
    for(const [date,phase] of cases){
      if(await device.selection.inputValue()!==day(date)){
        const mark=device.page.waitForResponse(r=>r.url().endsWith("/api/experience/progress")&&r.request().method()==="POST"&&r.ok());
        await device.selection.selectOption(day(date));
        await mark;
      }
      assert.equal(await device.page.locator("main .nova-brief").count(),0);
      if(date===6&&phase==="morning")await device.page.screenshot({path:output+"/"+label+"-calendar.png",animations:"disabled",scale:"css"});
      await device.page.locator(".assistant-launcher").click();
      await assistant.getByRole("button",{name:"简报",exact:true}).click();
      const requested=phase==="morning"?"早间":phase==="daytime"?"日间":"晚间";
      const button=assistant.getByRole("button",{name:requested,exact:true});
      if(await button.getAttribute("aria-pressed")!=="true")await button.click();
      await assistant.locator(".nova-brief").getByRole("heading",{name:phase==="morning"?"晨间简报":phase==="daytime"?"日间建议":"晚间复盘",exact:true}).waitFor();
      await device.page.waitForFunction(()=>!document.querySelector('.assistant .nova-brief [aria-pressed="true"]')?.disabled);
      assert.ok(await device.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+" width");
      await device.page.screenshot({path:output+"/"+label+"-"+date+"-"+phase+".png",animations:"disabled",scale:"css"});
      if(label==="desktop"&&date===20){
        await assistant.locator(".nova-brief .city-weekly > summary").click();
        await assistant.getByText("已记录通勤",{exact:true}).waitFor();
        await device.page.screenshot({path:output+"/desktop-20-weekly.png",animations:"disabled",scale:"css"});
      }
      await assistant.getByRole("button",{name:"收起看山AI助手"}).click();
      await assistant.waitFor({state:"hidden"});
      assert.equal(await device.page.locator("main .nova-brief").count(),0);
    }
    assert.deepEqual(device.errors,[]);
  }

  await mobile.page.getByRole("button",{name:"回到起点",exact:true}).click();
  await mobile.page.waitForFunction(()=>document.querySelector(".nova-date select")?.value==="2026-12-06");
  await mobile.page.getByRole("button",{name:"后一天",exact:true}).click();
  await mobile.page.waitForFunction(()=>document.querySelector(".nova-date select")?.value==="2026-12-07");
  await mobile.page.getByRole("button",{name:"前一天",exact:true}).click();
  await mobile.page.waitForFunction(()=>document.querySelector(".nova-date select")?.value==="2026-12-06");
  await mobile.page.getByRole("combobox",{name:"关键日期",exact:true}).selectOption(day(16));
  await mobile.page.waitForFunction(()=>document.querySelector(".nova-date select")?.value==="2026-12-16");
  await mobile.page.getByRole("button",{name:"重置体验",exact:true}).click();
  await mobile.page.waitForFunction(previous=>new URL(location.href).searchParams.get("workspace")!==previous,mobile.id);
  await mobile.page.waitForFunction(()=>document.querySelector(".nova-date select")?.value==="2026-12-06");
  assert.equal(await mobile.selection.inputValue(),day(6));
  await request(mobile.context,"workspace/"+mobile.id,undefined,403);
  assert.ok(priorities.every(date=>summary.some(item=>item.date===day(date))));
  await writeFile(output+"/daily-check.json",JSON.stringify(summary,null,2)+"\n");
  console.log("PASS 15 days × 3 brief periods, desktop/phone visitor entry, mobile/tablet/desktop, no future facts, privacy, rewind, date controls and reset.");
}finally{await Promise.all([chromiumBrowser.close(),webkitBrowser.close()]);}

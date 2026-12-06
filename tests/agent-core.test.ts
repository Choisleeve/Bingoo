import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createUser } from "../lib/auth";
import { agentBriefFeed, readAgentHome, runAgent, runAgentCron, saveAgentPreference } from "../lib/agent-core";
import { transaction } from "../lib/db";
import { insightDemo } from "../lib/insight-demo";
import { ofKind, schemas } from "../lib/model";
import { context, insert } from "../lib/workspace";

process.env.COBOARDER_DB_PATH="memory://";
delete process.env.DATABASE_URL;

test("goals persist, reject stale and cross-account writes, and simulate without changing a handoff",async()=>{
  const {actor,other,space,target}=await transaction(async q=>{
    const actor=await createUser(q,"Agent owner");
    const other=await createUser(q,"Independent member");
    const space=await insightDemo(q,actor);
    await q("INSERT INTO memberships VALUES($1,$2,'member')",[space,other.id]);
    const c=await context(q,actor,space);
    return {actor,other,space,target:ofKind(c.rows,"handover")[0]};
  });
  const id=randomUUID(), goal="如果交付延期一天";
  const create={action:"create",id,goal,config:{target:target.id,delayHours:24}};
  let run=await runAgent(actor,space,create);
  assert.equal((await runAgent(actor,space,create)).id,id);
  await assert.rejects(runAgent(other,space,{action:"advance",id,version:run.version}),{code:"missingRecord"});
  run=await runAgent(actor,space,{action:"pause",id,version:run.version});
  await assert.rejects(runAgent(actor,space,{action:"advance",id,version:1}),{code:"stale"});
  run=await runAgent(actor,space,{action:"resume",id,version:run.version});
  for(let count=0;count<5&&run.status!=="review";count++){
    const home=await transaction(async q=>readAgentHome(q,await context(q,actor,space)));
    assert.equal(home.runs[0].version,run.version);
    run=await runAgent(actor,space,{action:"advance",id,version:run.version});
  }
  assert.equal(run.status,"review");
  assert.ok(run.state.result?.scenario?.affected.includes(target.id));
  assert.equal(Date.parse(run.state.result!.scenario!.expected)-Date.parse(target.data.expected!),86_400_000);
  assert.equal(run.state.result!.scenario!.required,6);
  await transaction(async q=>{
    const c=await context(q,actor,space);
    assert.equal(ofKind(c.rows,"handover").find(row=>row.id===target.id)?.version,target.version);
    const outsider=await readAgentHome(q,await context(q,other,space));
    assert.equal(outsider.runs.length,0);
    await saveAgentPreference(q,c,{version:0,policy:{level:2,learn:true,timeZone:"Asia/Hong_Kong"}});
  });
  const first=await runAgentCron(Date.parse("2026-12-07T01:00:00Z"));
  const repeated=await runAgentCron(Date.parse("2026-12-07T01:00:00Z"));
  assert.equal(first.briefs,1);
  assert.equal(repeated.briefs,0);
  await transaction(async q=>{
    const c=await context(q,actor,space);
    assert.equal((await readAgentHome(q,c)).briefs[0].phase,"morning");
    await saveAgentPreference(q,c,{version:1,policy:{level:1,learn:false,timeZone:"Asia/Hong_Kong"}});
    assert.equal((await readAgentHome(q,c)).briefs.length,0);
  });
});

test("briefs show real work on demand and a delayed cron saves both daily editions once",async()=>{
  const now=Date.parse("2026-12-16T11:00:00Z");
  const {actor,space,handoff}=await transaction(async q=>{
    const actor=await createUser(q,"Brief owner");
    const {rows:[space]}=await q<{id:string}>("SELECT id FROM workspaces WHERE owner=$1",[actor.id]);
    const c=await context(q,actor,space.id);
    const handoff=await insert(q,c,"handover",schemas.handover.parse({
      title:"Review capacity check",city:"HK",provider:actor.id,receiver:actor.id,
      expected:"2026-12-16T04:00:00Z",windowEnd:"2026-12-16T06:00:00Z",hours:8,
    }));
    const updated=await context(q,actor,space.id);
    const feed=await agentBriefFeed(q,updated,false,false,now);
    assert.equal(feed.briefs.length,0);
    assert.equal(feed.preview?.phase,"evening");
    assert.ok(feed.preview?.riskItems?.some(risk=>risk.id===handoff.id));
    const {rows:[count]}=await q<{count:number}>("SELECT count(*)::int AS count FROM agent_briefs WHERE owner=$1",[actor.id]);
    assert.equal(count.count,0);
    await saveAgentPreference(q,updated,{version:0,policy:{level:2,learn:false,timeZone:"Asia/Hong_Kong"}});
    return {actor,space:space.id,handoff:handoff.id};
  });
  assert.equal((await runAgentCron(now)).briefs,2);
  assert.equal((await runAgentCron(now)).briefs,0);
  await transaction(async q=>{
    const c=await context(q,actor,space);
    const feed=await agentBriefFeed(q,c,false,false,now);
    assert.equal(feed.preview,undefined);
    assert.deepEqual(feed.briefs.map(brief=>brief.phase),["evening","morning"]);
    assert.ok(feed.briefs.every(brief=>brief.riskItems?.some(risk=>risk.id===handoff)));
  });
});

test("calendar scenarios replan shared meetings atomically, respect locked events and report team leave",async()=>{
  const {insert}=await import("../lib/workspace");
  const {schemas}=await import("../lib/model");
  const {office}=await import("../lib/schedule");
  const {createCalendarDraft,decideCalendarPlan}=await import("../lib/calendar-plan");
  const {simulateLocation}=await import("../lib/agent-location");
  const {agentRows}=await import("../lib/agent-tools");
  const {at,dateKey,DAY}=await import("../lib/holidays");
  const monday=dateKey(at("2027-02-12")+3*DAY);
  const tuesday=dateKey(at(monday)+DAY);
  const wednesday=dateKey(at(tuesday)+DAY);
  const stamp=(date:string,time:string)=>new Date(at(date,time)).toISOString();
  const setup=await transaction(async q=>{
    const owner=await createUser(q,"Calendar owner"), member=await createUser(q,"Meetings reviewer");
    const {rows:[space]}=await q<{id:string}>("SELECT id FROM workspaces WHERE owner=$1",[owner.id]);
    await q("INSERT INTO memberships VALUES($1,$2,'member')",[space.id,member.id]);
    const c=await context(q,owner,space.id);
    await insert(q,c,"rule",schemas.rule.parse({...office,title:"Work week",scope:"workspace",city:"HK",holiday:"none"}));
    const team=await insert(q,c,"team",schemas.team.parse({title:"香港审核组",city:"HK",members:[member.id]}));
    const seed=async(day:string,title:string,locked=false,city:"HK"|"SZ"="HK")=>await insert(q,c,"event",schemas.event.parse({
      title,locked,city,place:city,mode:"offline",start:stamp(day,"10:00"),end:stamp(day,"11:00"),participants:[member.id],
    })) as import("../lib/model").Entry<"event">;
    const event=await seed(monday,"Hong Kong preparing");
    const locked=await seed(tuesday,"Fixed slot",true);
    await seed(tuesday,"Shenzhen counterpart",false,"SZ");
    const first=await simulateLocation(q,c,{kind:"cluster",city:"HK",day:wednesday},agentRows(c));
    assert.ok(first.options[0].moves.some(move=>move.id===event.id));
    assert.ok(first.options[0].blocked.includes(locked.id));
    assert.ok(first.options[0].moves.every(move=>move.id!==locked.id));
    const leave=await simulateLocation(q,c,{kind:"leave",day:monday,days:1,team:team.id},agentRows(c));
    assert.ok(leave.affected.includes(event.id));
    assert.ok(leave.options.every(option=>option.moves.every(move=>!move.start.startsWith(monday))));
    const draft=await createCalendarDraft(q,c,first.options[0].moves);
    assert.equal(ofKind(c.rows,"event").find(row=>row.id===event.id)?.data.start,event.data.start);
    await decideCalendarPlan(q,c,draft.id,draft.version,"submit");
    return {owner,member,space:space.id,draft,event};
  });
  const {owner,member,space,draft,event}=setup;
  await transaction(async q=>{
    const author=await context(q,owner,space),reviewer=await context(q,member,space);
    await assert.rejects(decideCalendarPlan(q,author,draft.id,draft.version+1,"apply"),{code:"approvalRequired"});
    await decideCalendarPlan(q,reviewer,draft.id,draft.version+1,"approve");
  });
  await transaction(async q=>{
    const c=await context(q,owner,space);
    await decideCalendarPlan(q,c,draft.id,draft.version+2,"apply");
    const moved=ofKind(c.rows,"event").find(row=>row.id===event.id);
    assert.equal(dateKey(Date.parse(moved!.data.start)),wednesday);
    await decideCalendarPlan(q,c,draft.id,draft.version+3,"revert");
    assert.equal(ofKind(c.rows,"event").find(row=>row.id===event.id)?.data.start,event.data.start);
  });
});

test("a new goal produces an editable project graph without inventing dates or duplicating an existing project",async()=>{
  const {confirmDraft}=await import("../lib/imports");
  const actor=await transaction(q=>createUser(q,"Project drafts"));
  const space=await transaction(async q=>(await q<{id:string}>("SELECT id FROM workspaces WHERE owner=$1",[actor.id])).rows[0].id);
  const id=randomUUID();
  let run=await runAgent(actor,space,{action:"create",id,goal:"新建「香港新品发布会」项目，让深圳团队一起筹备",config:{}});
  for(let i=0;i<4;i++)run=await runAgent(actor,space,{action:"advance",id,version:run.version});
  assert.equal(run.status,"review");
  assert.equal(run.state.result?.projectDraft?.title,"香港新品发布会");
  assert.ok(run.state.result!.projectDraft!.stages[1].dependsOn.length);
  assert.equal(run.state.result?.projectDraft?.handover?.title,"港深交接");
  run=await runAgent(actor,space,{action:"projectDraft",id,version:run.version});
  const draftId=run.state.projectDraft;
  run=await runAgent(actor,space,{action:"projectDraft",id,version:run.version});
  assert.equal(run.state.projectDraft,draftId);
  const project=await transaction(async q=>{
    const c=await context(q,actor,space);
    assert.equal(ofKind(c.rows,"project").length,0);
    const draft=ofKind(c.rows,"draft").find(row=>row.id===draftId)!;
    const project=await confirmDraft(q,c,draft.id,draft.version,draft.data.draft,null,false);
    assert.equal(ofKind(c.rows,"project").length,1);
    assert.ok(ofKind(c.rows,"task").every(task=>task.data.due===null&&task.data.assignee===null));
    const handover=ofKind(c.rows,"handover")[0];
    assert.ok(handover.data.before&&handover.data.after);
    assert.equal(handover.data.expected,null);
    return project;
  });
  const home=await transaction(async q=>readAgentHome(q,await context(q,actor,space)));
  assert.equal(home.runs.find(item=>item.id===id)?.config.project,project);
});

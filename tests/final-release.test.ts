import assert from "node:assert/strict";
import test from "node:test";
import {createUser,userForSession} from "../lib/auth";
import {transaction} from "../lib/db";
import {advanceGuided,startGuided,readGuided} from "../lib/guided-experience";
import {at,dateKey,DAY} from "../lib/holidays";
import {handoffTimeline,saveTemplateVersion,templateVersions} from "../lib/handoff-detail";
import {ofKind,schemas,type Entry} from "../lib/model";
import {parseOpenGoal} from "../lib/open-goal";
import {decidePortfolio,portfolioOptions,submitPortfolio} from "../lib/portfolio";
import {office} from "../lib/schedule";
import {context,insert,update} from "../lib/workspace";

process.env.COBOARDER_DB_PATH="memory://";
delete process.env.DATABASE_URL;

test("joint plans reserve shared capacity across projects and reject a stale multi-project apply atomically",async()=>{
  const seed=await transaction(async q=>{
    const owner=await createUser(q,"Portfolio owner"),reviewer=await createUser(q,"Portfolio reviewer");
    const {rows:[{id:space}]}=await q<{id:string}>("SELECT id FROM workspaces WHERE owner=$1",[owner.id]);
    await q("INSERT INTO memberships VALUES($1,$2,'member')",[space,reviewer.id]);
    const c=await context(q,owner,space);
    await insert(q,c,"rule",schemas.rule.parse({...office,title:"Shared hours",scope:"workspace",city:"HK",holiday:"none"}));
    const projects=[];
    for(const [i,title] of ["Launch","Advertising","Support"].entries()){
      projects.push(await insert(q,c,"project",schemas.project.parse({title,priority:i+2})));
    }
    let day=at(dateKey(Date.now()))+7*DAY;
    while(new Date(day+8*3_600_000).getUTCDay()!==3)day+=DAY;
    const due=new Date(at(dateKey(day),"18:00")).toISOString();
    const tasks:Entry<"task">[]=[];
    for(const [i,project] of projects.entries()){
      tasks.push(await insert(q,c,"task",schemas.task.parse({title:"Shared task "+i,city:"HK",due,hours:7,assignee:reviewer.id,
        locked:i===2,dependencies:i===1?[tasks[0].id]:[]}),{project:project.id}) as Entry<"task">);
    }
    const result=await portfolioOptions(q,c);
    assert.ok(result.options.length);
    assert.equal(result.options[0].moves.length,2);
    assert.equal(result.options[0].impact.length,3);
    assert.ok(!result.options[0].moves.some(move=>move.id===tasks[2].id));
    const proposal=await submitPortfolio(q,c,result.options[0].preview) as Entry<"proposal">;
    const member=await context(q,reviewer,space);
    await decidePortfolio(q,member,proposal,proposal.version,"approve");
    return {owner,reviewer,space,proposal,tasks};
  });
  await transaction(async q=>{
    const c=await context(q,seed.owner,seed.space,true);
    const task=ofKind(c.rows,"task").find(row=>row.id===seed.tasks[1].id)!;
    await update(q,c,task,{...task.data,locked:true},"manual");
  });
  await assert.rejects(transaction(async q=>{
    const c=await context(q,seed.owner,seed.space,true);
    const proposal=ofKind(c.rows,"proposal").find(row=>row.id===seed.proposal.id)!;
    await decidePortfolio(q,c,proposal,proposal.version,"apply");
  }),{code:"planStale"});
  await transaction(async q=>{
    const c=await context(q,seed.owner,seed.space);
    assert.equal(ofKind(c.rows,"task").find(row=>row.id===seed.tasks[0].id)?.data.due,seed.tasks[0].data.due);
    const task=ofKind(c.rows,"task").find(row=>row.id===seed.tasks[1].id)!;
    await update(q,c,task,{...task.data,locked:false},"manual");
    const {options}=await portfolioOptions(q,c);
    const proposal=await submitPortfolio(q,c,options[0].preview) as Entry<"proposal">;
    await decidePortfolio(q,await context(q,seed.reviewer,seed.space),proposal,proposal.version,"approve");
    const fresh=await context(q,seed.owner,seed.space);
    const ready=ofKind(fresh.rows,"proposal").find(row=>row.id===proposal.id)!;
    await decidePortfolio(q,fresh,ready,ready.version,"apply");
    assert.equal(ofKind(fresh.rows,"proposal").find(row=>row.id===ready.id)?.data.status,"applied");
    assert.equal(ofKind(fresh.rows,"audit").filter(row=>row.data.action==="portfolioApplied").length,2);
  });
});

test("open-ended goal plans validate graph references and ignore invented assignments or dates",()=>{
  const good={title:"Accessible product launch",completion:["All launch assets pass the a11y checklist"],tasks:[
    {title:"Check captions on videos",city:"SZ",dependsOn:[]},{title:"Verify captions with QA",city:"HK",dependsOn:[0]},
  ],handover:{title:"Caption checklist",before:0,after:1},questions:["Who signs off the checklist?"]};
  assert.equal(parseOpenGoal(JSON.stringify(good))?.handover?.before,good.tasks[0].title);
  assert.equal(parseOpenGoal(JSON.stringify({...good,tasks:[{...good.tasks[0],dependsOn:[1]},good.tasks[1]]})),null);
  const sanitized=parseOpenGoal(JSON.stringify({...good,tasks:[{...good.tasks[0],assignee:"Invented person",hours:12,due:"2026-12-07"},good.tasks[1]]}));
  assert.deepEqual(sanitized?.stages[0],{title:good.tasks[0].title,city:"SZ",dependsOn:[]});
});

test("guided workflow calculates and applies with role-scoped demo approvals and records an observed outcome",async()=>{
  const {actor,workspace,session}=await transaction(async q=>{
    const {workspace,session}=await startGuided(q,null,false);
    const {rows:[actor]}=await q<Awaited<ReturnType<typeof createUser>>>("SELECT u.id,u.name,u.email,u.settings FROM users u JOIN guided_visits g ON g.owner=u.id WHERE workspace_id=$1",[workspace]);
    return {actor,workspace,session};
  });
  assert.equal(await userForSession(session),null);
  assert.equal((await userForSession(session,true))?.id,actor.id);
  await advanceGuided(actor,{action:"inspect"});
  const options=await advanceGuided(actor,{action:"analyse",research:false});
  assert.ok(options.options[0]);
  const result=await advanceGuided(actor,{action:"choose",preview:options.options[0].preview});
  assert.ok(result.options[0]);
  assert.notEqual(result.options[0].preview,options.options[0].preview);
  await advanceGuided(actor,{action:"apply",preview:result.options[0].preview});
  const end=await advanceGuided(actor,{action:"learn"});
  assert.equal(end.step,5);
  const earlier=await advanceGuided(actor,{action:"date",day:"2026-12-16",phase:"morning"});
  assert.equal(earlier.proposal,undefined);
  assert.equal(earlier.run,undefined);
  await transaction(async q=>{
    const c=await context(q,actor,workspace);
    assert.equal(ofKind(c.rows,"handover").find(row=>row.id===end.target)?.data.state,"waiting");
    assert.ok(!ofKind(c.rows,"proposal").some(row=>row.id===end.proposal));
  });
  await advanceGuided(actor,{action:"date",day:"2026-12-18",phase:"evening"});
  await transaction(async q=>{
    const c=await context(q,actor,workspace);
    const proposal=ofKind(c.rows,"proposal").find(row=>row.id===end.proposal)!;
    assert.equal(proposal.data.status,"applied");
    assert.equal(dateKey(Date.parse(String(proposal.data.appliedAt))), "2026-12-17");
    assert.ok(proposal.data.negotiationId);
    assert.equal((proposal.data.execution as {confirmedAcceptance:boolean;deliveryDelta:number}).confirmedAcceptance,true);
    assert.equal((proposal.data.execution as {deliveryDelta:number}).deliveryDelta,0);
    const timeline=await handoffTimeline(q,c,end.target);
    assert.equal(timeline?.waits,15*60_000);
    const hand=ofKind(c.rows,"handover").find(row=>row.id===end.target)!;
    const actual=Date.parse(hand.data.actual!);
    const waiting={...hand,data:{...hand.data,acknowledged:null}};
    const replay={...c,clock:actual+5*60_000,rows:c.rows.map(row=>row.id===hand.id?waiting:row)};
    assert.equal((await handoffTimeline(q,replay,end.target))?.waits,5*60_000);

    const next=await startGuided(q,null,false);
    assert.notEqual(next.workspace,workspace);
    assert.equal((await readGuided(q,actor)).workspace,workspace);
  });
});

test("Nova's fifteen dates have separate agendas, dated briefs and isolated replay facts",async()=>{
  const visit=await transaction(async q=>{
    const start=await startGuided(q,null,false,undefined,true);
    const {rows:[actor]}=await q<Awaited<ReturnType<typeof createUser>>>("SELECT u.id,u.name,u.email,u.settings FROM users u JOIN guided_visits g ON g.owner=u.id WHERE workspace_id=$1",[start.workspace]);
    return {...start,actor};
  });
  assert.equal((await transaction(q=>readGuided(q,visit.actor))).date,"2026-12-06");
  for(let date=6;date<=20;date++){
    const day="2026-12-"+String(date).padStart(2,"0");
    const morning=await advanceGuided(visit.actor,{action:"date",day,phase:"morning"});
    assert.equal(morning.brief?.day,day);
    assert.ok((morning.brief?.agenda.length??0)>=2,day);
    assert.equal(morning.scenario?.city==="rest",[6,12,13,19,20].includes(date));
    await transaction(async q=>{
      const c=await context(q,visit.actor,visit.workspace);
      const video=ofKind(c.rows,"task").find(row=>row.data.title==="品牌宣传片");
      assert.equal(Boolean(video?.data.eta),date>=16);
    });
    const evening=await advanceGuided(visit.actor,{action:"date",day,phase:"evening"});
    assert.equal(evening.brief?.phase,"evening");
    assert.equal(evening.date,day);
  }
  const changed=await advanceGuided(visit.actor,{action:"date",day:"2026-12-06",phase:"morning"});
  assert.equal(changed.phase,"morning");
  const other=await transaction(q=>startGuided(q,null,false,undefined,true));
  assert.notEqual(other.workspace,visit.workspace);
  const reset=await transaction(q=>startGuided(q,visit.actor,true,visit.session,true));
  assert.notEqual(reset.workspace,visit.workspace);
  assert.equal(await userForSession(visit.session,true),null);
});

test("handoff history keeps earlier protocol versions after an update",async()=>{
  await transaction(async q=>{
    const actor=await createUser(q,"Template owner");
    const {rows:[{id}]}=await q<{id:string}>("SELECT id FROM workspaces WHERE owner=$1",[actor.id]);
    const c=await context(q,actor,id);
    const protocol={senderTeam:null,receiverTeam:null,deliverable:"Draft PDF",versionNotes:"",confirmHours:2,senderFlow:"",receiverFlow:"",
      batchCriteria:"",timeoutAction:"",escalate:null};
    const prior=await insert(q,c,"team",schemas.team.parse({title:"Review",handoffDefaults:protocol})) as Entry<"team">;
    const handoff=await insert(q,c,"handover",schemas.handover.parse({title:"Existing handoff",protocol})) as Entry<"handover">;
    await saveTemplateVersion(q,c,prior);
    const updated=await update(q,c,prior,{...prior.data,handoffDefaults:{...protocol,deliverable:"Final PDF"}},"manual") as Entry<"team">;
    await saveTemplateVersion(q,c,updated,prior);
    const versions=await templateVersions(q,c,prior.id);
    assert.deepEqual(versions.map(item=>item.protocol.deliverable),["Final PDF","Draft PDF"]);
    assert.equal(ofKind(c.rows,"handover").find(row=>row.id===handoff.id)?.data.protocol?.deliverable,"Draft PDF");
  });
});

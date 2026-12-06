import { z } from "zod";
import type { AgentResult, AgentRun } from "./agent-contract";
import { cityWork, officeFor } from "./city-work";
import { collaborationWindows } from "./dual-city";
import { at, dateKey, DAY, HOUR } from "./holidays";
import { assignedUser, ofKind, type Entry } from "./model";
import { compare, keys } from "./plan-comparison";
import { candidates } from "./planning";
import { evaluate } from "./schedule";
import { hash, requireValue } from "./security";
import { canManage, get, risksFor, schedulingInput, visible, workspaceNow, type Context } from "./workspace";
import type { Query } from "./db";
import { simulateLocation } from "./agent-location";
import { outlineProject } from "./agent-project-draft";
import {portfolioOptions} from "./portfolio";
import { weekOf } from "./city-work";

export function agentRows(context: Context) {
  return visible(context).filter(row => !["busy", "statusOnly", "collaborationOnly"].includes(row.source));
}
export function agentFingerprint(context: Context) {
  const kinds = ["project","task","handover","event","rule","person","team","memory"];
  return hash(JSON.stringify({
    rows: visible(context).filter(row => kinds.includes(row.kind)).map(row => [row.id, row.version, row.source]).sort(),
    office: context.user.settings.cityWorkRev ?? 0,
    strategy: context.space.strategy,
    members: context.members.map(member => [member.id, member.role]).sort(),
  }));
}

export function understand(run: AgentRun, context: Context, rows: Entry[]) {
  const normalized = (value:string) => value.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
  const goal = normalized(run.goal);
  const matches = <K extends "project"|"handover">(kind: K) =>
    ofKind(rows, kind).filter(row => goal.includes(normalized(row.data.title)));
  const handovers = ofKind(rows, "handover");
  const projectMatches = matches("project");
  const focus = handovers.filter(row => row.project_id === projectMatches[0]?.id);
  const target = run.config.target ? get(context, run.config.target, "handover") as Entry<"handover"> :
    matches("handover").length === 1 ? matches("handover")[0] : focus.length === 1 ? focus[0] : undefined;
  const project = run.config.project ?? target?.project_id ?? (projectMatches.length === 1 ? projectMatches[0].id : undefined);
  if (project) get(context, project, "project");
  requireValue(!target || !project || target.project_id === project, "badReference");
  const delay = goal.match(/(?:延期|延后|延後|推迟|推遲)([一二三四五六七\d]+)(天|日|小時|小时)|delay(?:ed)?(?:by)?(\d+)(day|hour)/i);
  const digit = delay?.[1] ?? delay?.[3];
  const hours = digit ? (Number(digit) || "一二三四五六七".indexOf(digit) + 1) * (/天|日|day/.test(delay![0]) ? 24 : 1) : undefined;
  const delayHours = run.config.delayHours ?? (hours && hours <= 168 ? hours : undefined);
  const today=dateKey(workspaceNow(context));
  const rawDate=run.goal.match(/\b20\d{2}-\d{2}-\d{2}\b/)?.[0];
  const parsedDate=rawDate&&z.iso.date().safeParse(rawDate).success?rawDate:undefined;
  const weekday=goal.match(/(?:周|週)([一二三四五六日天])/);
  const week=weekOf(dateKey(at(today)+(/下周|下週/.test(goal)?7*DAY:0)));
  const weekdayIndex=weekday?"一二三四五六日天".indexOf(weekday[1]):-1;
  const scenarioDay=run.config.day??parsedDate??(weekdayIndex>=0?week[Math.min(weekdayIndex,6)]:undefined)??(/明天|聽日|tomorrow/.test(goal)?dateKey(at(today)+DAY):undefined)??(/今天|今日|today/.test(goal)?today:undefined);
  const city=/香港|hongkong/.test(goal)?"HK":/深圳|shenzhen/.test(goal)?"SZ":undefined;
  const teams=ofKind(rows,"team").filter(row=>goal.includes(normalized(row.data.title))||(city&&row.data.city===city));
  const intentLocation=/休假|放假|leave|unavailable/.test(goal)||city&&/不去|不到|不能到|取消赴|cannotgo|won'tgoto/.test(goal)||
    /集中|合并会议|合併會議|cluster|consolidat/.test(goal);
  let location=run.config.locationScenario;
  if(!location&&scenarioDay){
    if(/休假|放假|leave|unavailable/.test(goal)&&teams.length===1)location={kind:"leave",day:scenarioDay,days:1,team:teams[0].id};
    else if(city&&/不去|不到|不能到|取消赴|cannotgo|won'tgoto/.test(goal))location={kind:"excludeCity",day:scenarioDay,city};
    else if(city&&/集中|合并会议|合併會議|cluster|consolidat/.test(goal))location={kind:"cluster",day:scenarioDay,city};
  }
  const named=run.goal.match(/[「“"]([^」”"]{1,160})[」”"]/u)?.[1];
  const newProject=!project&&(run.config.newProject??(/新建|新增|createanewproject|startanewproject/.test(goal)?named:undefined));
  const matchedNew=newProject?ofKind(rows,"project").find(row=>normalized(row.data.title)===normalized(newProject)):undefined;
  const resumeProject=project??matchedNew?.id;
  const portfolio=run.config.portfolio||/跨项目.{0,8}(排期|资源|優化|优化)|跨專案.{0,8}(排程|資源|優化)|portfolio.{0,12}(schedul|resourc)/.test(goal);
  const intent = portfolio?"portfolio":location||intentLocation?"location":run.config.dynamicPlan&&!resumeProject&&!target?"openProject":
    newProject&&!matchedNew?"newProject":run.config.delayHours || /如果|假如|假設|whatif|延期|delay/.test(goal) ? "scenario" :
    /协商|協商|negotia/.test(goal) ? "negotiation" :
    /共同空|共同時間|共同时间|availab/.test(goal) ? "availability" :
    /研究|查资料|查資料|research/.test(goal) && !project ? "research" : "goal";
  const need = (intent === "scenario" || intent === "negotiation") && !target ? "agentChooseHandover" :
    intent === "scenario" && !delayHours ? "agentSpecifyDelay" :
    intent==="location"&&!location?"agentSpecifyLocation":
    !resumeProject && intent === "goal" ? "agentChooseProject" : undefined;
  return { project:resumeProject, target: target?.id, intent, need, delayHours, location, newProject:newProject||undefined } as const;
}

export const topics = {
  handover: "跨团队交付延期时，如何保留审核时间并与接收方核对验收条件",
  launch: "品牌发布会筹备 如何提前确认关键交付、验收负责人和备选安排",
  meeting: "安排跨城项目会议前，如何确认参与者时间、地点及远程备选",
} as const;

export function researchTopic(run:AgentRun):keyof typeof topics {
  if (run.state.target || run.state.intent === "negotiation") return "handover";
  if (run.state.intent === "availability"||run.state.intent==="location"||/开会|開會|会议|會議|meeting/.test(run.goal)) return "meeting";
  return "launch";
}

export async function analyzeGoal(q: Query, c: Context, run: AgentRun, rows: Entry[], record: (tool:string,count?:number)=>void):Promise<{result:AgentResult;target?:string;refs:string[]}> {
  const { project, target, intent } = run.state;
  if(intent==="portfolio"){
    const portfolio=await portfolioOptions(q,c);
    record("read_projects",portfolio.projectCount);
    record("compare_scenarios",portfolio.options.length);
    return {result:{portfolio},refs:[...new Set([...portfolio.blocked,...portfolio.options.flatMap(option=>[
      ...option.moves.map(move=>move.id),...option.impact.map(impact=>impact.project),
    ])])]};
  }
  if(intent==="newProject"){
    const projectDraft=outlineProject(run);
    record("outline_project",projectDraft.stages.length);
    return {result:{projectDraft},target:undefined,refs:[]};
  }
  if(intent==="location"&&run.config.locationScenario){
    const location=await simulateLocation(q,c,run.config.locationScenario,rows,project);
    record("read_calendar",location.affected.length);
    record("simulate_schedule",location.affected.length);
    record("compare_scenarios",location.options.length);
    record("calculate_city_impact");
    return {result:{location},target:undefined,refs:[...new Set([...location.affected,...location.options.flatMap(option=>[...option.moves.map(move=>move.id),...option.blocked])])]};
  }
  const taskRows = ofKind(rows, "task");
  const people = ofKind(rows, "person");
  const transfers = ofKind(rows, "handover").filter(row => row.project_id === project || row.id === target);
  const focus = taskRows.filter(row => row.project_id === project && project);
  const assignees = new Set(focus.flatMap(row => row.data.assignee ? [assignedUser(row.data.assignee, people)] : []));
  const relevantProjects = new Set([project,...taskRows.filter(row => row.data.assignee && assignees.has(assignedUser(row.data.assignee, people))).map(row => row.project_id)].filter((id):id is string=>Boolean(id)) );
  const risks = await risksFor(q,c);
  const riskIds = new Set(risks.map(item => item.id));
  const projects = ofKind(rows,"project").filter(row => relevantProjects.has(row.id) && !row.data.archived).slice(0,12)
    .map(row => ({
      id:row.id, active:taskRows.filter(task => task.project_id === row.id && task.data.status !== "done").length,
      atRisk:taskRows.filter(task => task.project_id === row.id && riskIds.has(task.id)).length,
    }));
  const tasks = [...focus].sort((a,b) => (a.data.due ?? "~").localeCompare(b.data.due ?? "~")).slice(0,40)
    .map(row => ({id:row.id,due:row.data.due,blocking:row.data.dependencies.filter(id => taskRows.some(task => task.id === id && task.data.status !== "done")),done:row.data.status === "done"}));
  const visibleRisks = risks.filter(item => rows.some(row => row.id === item.id &&
    (row.id === target || Boolean(row.project_id&&relevantProjects.has(row.project_id)) || (intent === "availability" && row.kind === "event")))).slice(0,30)
    .map(({id,code,available,required}) => ({id,code,available,required}));
  const profile = cityWork(c.user.settings.cityWork);
  const memory = ofKind(rows,"memory").filter(row => row.data.enabled && (
    row.data.scope === "personal" && row.owner === c.user.id ||
    row.data.scope === "project" && row.data.target === project ||
    row.data.scope === "team" && focus.some(task => task.data.team === row.data.target)
  )).slice(0,6).map(row=>row.id);
  record("read_projects",projects.length);
  record("read_handovers",transfers.length);
  record("read_preferences",Number(Boolean(c.user.settings.cityWork)));
  record("retrieve_memory",memory.length);
  record("diagnose_risk",visibleRisks.length);

  const selected = transfers.find(row => row.id === target) ??
    transfers.find(row => riskIds.has(row.id)) ?? transfers[0];
  const result:AgentResult = {
    projects,tasks,risks:visibleRisks,memory,
    preferences:{base:profile.base,maxTrips:profile.maxTrips,preferRemote:profile.remoteFirst,cluster:profile.cluster||profile.keepSameCityDays},
  };
  if (selected || intent === "availability") {
    const day = run.config.day ?? (selected?.data.windowEnd ? dateKey(Date.parse(selected.data.windowEnd)) : dateKey(workspaceNow(c)));
    const ids = [...new Set([selected?.data.provider,selected?.data.receiver].filter((value):value is string =>
      Boolean(value && (c.members.some(member => member.id === value) || people.some(person => person.id === value)))))];
    record("read_calendar");
    const window = await collaborationWindows(q,c,{day,place:run.config.place ?? "online",members:ids.length ? ids : [c.user.id],project:project??undefined});
    result.window = {day,joint:z.array(z.tuple([z.number(),z.number()])).parse(window.joint)};
    record("calculate_availability",window.joint.length);
  }
  if (selected && intent === "scenario" && run.config.delayHours) {
    const before = selected.data.expected;
    if (before && !selected.data.actual) {
      const expected = new Date(Date.parse(before) + HOUR * run.config.delayHours).toISOString();
      const { rows: schedule, busy } = await schedulingInput(q,c);
      const initial = evaluate(schedule,workspaceNow(c),busy);
      const simulated = schedule.map(row => row.id === selected.id ? {...selected,data:{...selected.data,expected}} : row);
      const old = new Set(initial.map(keys));
      const newRisks = evaluate(simulated,workspaceNow(c),busy).filter(risk => !old.has(keys(risk)) && rows.some(row => row.id === risk.id))
        .slice(0,24).map(({id,code}) => ({id,code}));
      const measurement = compare(schedule,selected,{expected,windowEnd:selected.data.windowEnd},workspaceNow(c),busy);
      const affected = new Set<string>([selected.id,...newRisks.map(risk=>risk.id)]);
      if (selected.data.after) affected.add(selected.data.after);
      for (let pass=0; pass<taskRows.length; pass++) {
        const size=affected.size;
        for (const task of taskRows) if (task.data.dependencies.some(id=>affected.has(id))) affected.add(task.id);
        for (const transfer of ofKind(rows,"handover")) {
          if (!transfer.data.before || !affected.has(transfer.data.before)) continue;
          affected.add(transfer.id);
          if (transfer.data.after) affected.add(transfer.data.after);
        }
        if(affected.size===size) break;
      }
      const reviewEnd = selected.data.windowEnd;
      const reviewEnds = reviewEnd ? [reviewEnd,...[4,24].map(hours=>new Date(Date.parse(reviewEnd)+hours*HOUR).toISOString())] : [];
      const comparisons = reviewEnds.map(end=>{
        const assessment=compare(schedule,selected,{expected,windowEnd:end},workspaceNow(c),busy);
        return {end,hours:assessment.available,valid:assessment.validated&&!selected.data.locked&&!selected.data.hard};
      });
      result.scenario = {target:selected.id,before,expected,required:measurement.required,availableBefore:measurement.impact.availableBefore,
        availableAfter:measurement.available,comparisons,affected:[...affected].filter(id=>rows.some(row=>row.id===id)).slice(0,30),newRisks,
        ...(selected.data.locked||selected.data.hard?{locked:true as const}:{})};
      record("simulate_schedule",result.scenario.affected.length);
    }
  }
  if (selected && canManage(c,selected.project_id)) {
    const raw = await candidates(q,c,selected.id);
    const personal=ofKind(rows,"memory").filter(row=>memory.includes(row.id)&&row.owner===c.user.id&&row.data.scope==="personal");
    const favors=(type:string)=>personal.some(row=>row.data.options===type)?1:0;
    raw.sort((a,b)=>favors(b.type)-favors(a.type));
    const planSchema=z.array(z.object({preview:z.string(),type:z.string(),available:z.number().nullable(),validated:z.boolean()}).passthrough());
    planSchema.parse(raw);
    const permitted = new Set(rows.map(row => row.id));
    result.plans = raw.slice(0,4).filter(plan => !plan.linked || permitted.has(plan.linked.id)).map(plan => ({
      ...plan,remaining:plan.remaining.filter(risk=>permitted.has(risk.id)).map(({id,code,available,required})=>({id,code,available,required})),
    }));
    record("compare_scenarios",result.plans.length);
    if (result.plans.some(plan=>plan.impact?.travel)) record("calculate_city_impact");
  }
  return {result,target:selected?.id,refs:[...new Set([
    ...projects.map(row=>row.id),...tasks.flatMap(row=>[row.id,...row.blocking]),...memory,...visibleRisks.map(row=>row.id),
    ...result.scenario?.affected??[],...result.plans?.flatMap(plan=>plan.linked?[plan.linked.id]:[])??[],...(selected?[selected.id]:[]),
  ])]};
}

function zoneMidnight(day:string,timeZone:string) {
  const utc=Date.parse(day+"T00:00:00Z");
  const formatter=new Intl.DateTimeFormat("en",{timeZone,timeZoneName:"longOffset"});
  const offset=(at:number)=>{
    const zone=formatter.formatToParts(at).find(part=>part.type==="timeZoneName")?.value;
    const match=zone?.match(/GMT([+-])(\d{2}):(\d{2})/);
    return match?(Number(match[2])*60+Number(match[3]))*60_000*(match[1]==="-"?-1:1):0;
  };
  return utc-offset(utc-offset(utc));
}

export async function makeBrief(q:Query,c:Context,day:string,phase:"morning"|"evening",timeZone="Asia/Hong_Kong",now=workspaceNow(c)) {
  const rows=agentRows(c),tasks=ofKind(rows,"task");
  const next=dateKey(at(day)+DAY), dayAfter=dateKey(at(day)+2*DAY);
  const first=zoneMidnight(day,timeZone), last=zoneMidnight(next,timeZone);
  const events=ofKind(rows,"event").filter(row=>Date.parse(row.data.start)<last&&Date.parse(row.data.end)>first);
  const agenda=events.sort((a,b)=>a.data.start.localeCompare(b.data.start)).slice(0,8).map(row=>row.id);
  const logs=ofKind(rows,"audit").filter(log=>Date.parse(log.created_at)>=first&&Date.parse(log.created_at)<last);
  const done=tasks.filter(task=>task.data.status==="done"&&logs.some(log=>{
    const after=log.data.after as {status?:string}|undefined, previous=log.data.previous as {status?:string}|undefined;
    return log.data.target===task.id&&after?.status==="done"&&previous?.status!=="done";
  })).slice(0,8).map(row=>row.id);
  const differences=[...new Set(logs.flatMap(log=>{
    const current=rows.find(row=>row.id===log.data.target);
    if(!current)return [];
    const before=log.data.previous as Record<string,unknown>|null;
    const after=log.data.after as Record<string,unknown>|null;
    if(!before||!after)return [];
    return ["start","end","due","eta","expected","windowEnd"].some(field=>before[field]!==after[field])?[current.id]:[];
  }))].slice(0,8);
  const cutoff=phase==="evening"?zoneMidnight(dayAfter,timeZone):last;
  const focus=tasks.filter(row=>row.data.status!=="done"&&row.data.due&&Date.parse(row.data.due)<cutoff)
    .sort((a,b)=>a.data.due!.localeCompare(b.data.due!)).slice(0,8).map(row=>row.id);
  const decisions=ofKind(rows,"proposal").filter(row=>["awaiting","ready"].includes(String(row.data.status))).slice(0,6).map(row=>row.id);
  const transfers=ofKind(rows,"handover").filter(row=>!["accepted","connected"].includes(row.data.state)&&
    [row.data.expected,row.data.windowEnd].some(value=>value&&Date.parse(value)<cutoff));
  const scope=new Set([...agenda,...focus,...transfers.map(row=>row.id)]);
  const riskItems=(await risksFor(q,c)).filter(risk=>scope.has(risk.id));
  const risks=new Set(riskItems.map(item=>item.id)).size;
  const followups=ofKind(rows,"followup").filter(row=>row.owner===c.user.id&&["open","acknowledged"].includes(String(row.data.status))).slice(0,6).map(row=>row.id);
  const window=phase==="morning"?await collaborationWindows(q,c,{day,members:[c.user.id],place:"online"}):null;
  const data={day,phase,agenda,done,focus,decisions,followups,risks,riskItems:riskItems.slice(0,12),differences,
    generatedAt:new Date(now).toISOString(),base:officeFor(cityWork(c.user.settings.cityWork),day),joint:window?.joint??[]};
  const upcoming=events.find(row=>Date.parse(row.data.end)>now&&(row.data.prerequisites?.some(item=>item.required&&!item.done)||row.data.mode==="offline"));
  const topic=phase==="morning"&&(upcoming||risks)?(upcoming?"meeting":"handover"):undefined;
  return {data,topic} as const;
}

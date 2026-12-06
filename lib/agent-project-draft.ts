import { translate } from "./i18n";
import type { AgentRun, AgentResult } from "./agent-contract";
import { draftSchema } from "./zhihu";

const workflows = {
  launch:["Scope","Materials","Review","Rehearsal","Delivery"],
  handover:["Scope","Materials","Review","Delivery"],
  meeting:["Scope","Agenda","Participants","Delivery"],
  general:["Scope","Milestone","Review","Delivery"],
} as const;

export function outlineProject(run:AgentRun): NonNullable<AgentResult["projectDraft"]> {
  const t=translate(run.config.locale??"zh-CN");
  const title=run.config.newProject!;
  const subject=run.goal+" "+title;
  const workflow=/发布会|發布會|launch|rehearsal/i.test(subject)?workflows.launch:
    /交接|验收|驗收|handoff|delivery/i.test(subject)?workflows.handover:
    /会议|會議|workshop|meeting/i.test(subject)?workflows.meeting:workflows.general;
  const locations=[/香港|hong\s*kong|\bHK\b/i.test(subject),/深圳|shenzhen|\bSZ\b/i.test(subject)];
  const city=locations.every(Boolean)?"both":locations[0]?"HK":locations[1]?"SZ":"unknown";
  const names=workflow.map(stage=>t("agentStage"+stage));
  const stages:NonNullable<AgentResult["projectDraft"]>["stages"]=names.map((name,index)=>({title:name,city,dependsOn:index?[names[index-1]]:[]}));
  const handover=city==="both"&&workflow!==workflows.meeting
    ?{title:t("agentCrossCityHandover"),before:names[1],after:names[2]}
    :undefined;
  return {title,stages,handover};
}
export function projectDraftData(run:AgentRun) {
  const outline=run.state.result?.projectDraft;
  if(!outline)return null;
  const t=translate(run.config.locale??"zh-CN");
  return draftSchema.parse({
    project:outline.title,goal:[run.goal,...outline.completion??[]].join("\n"),members:[],rules:[],
    handovers:outline.handover?[{...outline.handover,evidence:run.goal}]:[],
    tasks:outline.stages.map((stage,index)=>({
      title:stage.title,city:stage.city,dependencies:stage.dependsOn,milestone:index===outline.stages.length-1,evidence:run.goal,
    })),
    missing:[t("agentNewDraftMissing"),...outline.questions??[]],
  });
}

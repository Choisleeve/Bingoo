import { z } from "zod";
import type { SandboxPlan } from "@/components/sandbox-preview";
import type { Source } from "./zhihu";
import type { PortfolioResult } from "./portfolio-contract";

const id = z.uuid();
export const locationScenario=z.discriminatedUnion("kind",[
  z.object({kind:z.literal("cluster"),day:z.iso.date(),city:z.enum(["HK","SZ"])}).strict(),
  z.object({kind:z.literal("leave"),day:z.iso.date(),days:z.number().int().min(1).max(7),team:id}).strict(),
  z.object({kind:z.literal("excludeCity"),day:z.iso.date(),city:z.enum(["HK","SZ"])}).strict(),
]);
export const calendarMove=z.object({id,version:z.number().int().positive(),before:z.iso.datetime({offset:true}),
  beforeEnd:z.iso.datetime({offset:true}),start:z.iso.datetime(),end:z.iso.datetime()}).strict();
export const calendarPlanSchema=z.object({
  planKind:z.literal("calendarBatch"),target:z.uuid(),expectedVersion:z.number().int().positive(),owner:z.uuid().optional(),
  moves:z.array(calendarMove).min(1).max(8),requiredUsers:z.array(z.uuid()),approvals:z.array(z.object({user:z.uuid(),at:z.string()})),
  status:z.enum(["draft","awaiting","ready","applied","rejected","reverted"]),
  appliedVersions:z.record(z.uuid(),z.number().int().positive()).optional(),origin:z.literal("ai"),
});
export type CalendarPlan=z.infer<typeof calendarPlanSchema>;
export type CalendarMove=z.infer<typeof calendarMove>;
export type LocationScenario=z.infer<typeof locationScenario>;
export type LocationResult={
  input:LocationScenario; affected:string[]; impacts:{id:string;before:number|null;after:number|null;required:number|null}[];
  options:{id:string;day:string;moves:CalendarMove[];blocked:string[];beforeTrips:number|null;afterTrips:number|null}[];
};
const goal = z.string().trim().min(4).max(500);
export const agentConfig = z.object({
  project: id.optional(),
  locationScenario: locationScenario.optional(),
  newProject: z.string().trim().min(1).max(160).optional(),
  locale: z.enum(["zh-CN","zh-HK","en"]).optional(),
  target: id.optional(),
  research: z.boolean().default(false),
  track: z.boolean().default(false),
  delayHours: z.number().int().min(1).max(168).optional(),
  day: z.iso.date().optional(),
  place: z.enum(["online", "HK", "SZ"]).optional(),
  portfolio:z.boolean().optional(),
  dynamicPlan:z.boolean().optional(),
}).strict();
export const agentPolicy = z.object({
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  learn: z.boolean(),
  backgroundResearch:z.boolean().optional(),
  timeZone: z.string().max(80).refine(value => {
    try { new Intl.DateTimeFormat("en", { timeZone: value }); return true; }
    catch { return false; }
  }),
}).strict();
export type AgentPolicy = z.infer<typeof agentPolicy>;
export const defaultPolicy: AgentPolicy = { level: 1, learn: false, timeZone: "Asia/Hong_Kong" };
const runRef = { id, version: z.number().int().positive() };
export const agentCommand = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), id, goal, config: agentConfig }).strict(),
  z.object({ action: z.literal("revise"), ...runRef, goal, config: agentConfig }).strict(),
  z.object({ action: z.enum(["advance","pause","resume","cancel","refresh","complete"]), ...runRef }).strict(),
  z.object({ action: z.literal("negotiate"), ...runRef, message: z.string().trim().min(1).max(500) }).strict(),
  z.object({ action: z.literal("projectDraft"), ...runRef }).strict(),
  z.object({ action: z.literal("calendarDraft"), ...runRef, option:z.string().max(64) }).strict(),
  z.object({ action: z.literal("scenarioDraft"), ...runRef, end: z.iso.datetime() }).strict(),
  z.object({ action: z.enum(["approve","draft"]), ...runRef, option: z.string().max(32) }).strict(),
  z.object({ action: z.literal("feedback"), ...runRef, note: z.string().trim().min(1).max(1800), lesson: z.string().trim().max(500) }).strict(),
]);
export const agentPreferenceCommand = z.object({ version:z.number().int().nonnegative(), policy:agentPolicy }).strict();

export type AgentStatus = "queued"|"understanding"|"planning"|"running"|"researching"|"needsInput"|"review"|
  "members"|"approval"|"tracking"|"completed"|"paused"|"cancelled"|"failed";
export type AgentStep = { tool:string; at:string; count?:number; issue?:string };
export type AgentResult = {
  projects?: { id:string; active:number; atRisk:number }[];
  tasks?: { id:string; due:string|null; blocking:string[]; done:boolean }[];
  risks?: { id:string; code:string; available?:number; required?:number }[];
  preferences?: { base:string; maxTrips:number|null; preferRemote:boolean; cluster:boolean };
  memory?: string[];
  window?: { day:string; joint:[number,number][] };
  plans?: (SandboxPlan & { preview:string })[];
  scenario?: { target:string; expected:string; before:string; availableBefore:number|null; availableAfter:number|null; required:number|null; affected:string[]; newRisks:{id:string;code:string}[]; comparisons?:{end:string;hours:number|null;valid:boolean}[]; locked?:true };
  location?:LocationResult;
  portfolio?:PortfolioResult;
  projectDraft?: {
    title:string;
    method?:"dynamic";
    completion?:string[];
    questions?:string[];
    needsSchedule?:number;
    stages:{title:string;dependsOn:string[];city:"HK"|"SZ"|"both"|"unknown"}[];
    handover?:{title:string;before:string;after:string};
  };
  knowledge?: { topic:string; sources:Source[]; unavailable?:boolean;cached?:boolean };
  feedback?: string;
};
export type AgentState = {
  steps?: AgentStep[]; result?: AgentResult; refs?: string[]; fingerprint?: string;
  project?: string|null; target?: string; intent?: "goal"|"scenario"|"research"|"negotiation"|"availability"|"location"|"newProject"|"portfolio"|"openProject";
  need?: "agentChooseProject"|"agentChooseHandover"|"agentSpecifyDelay"|"agentScopeChanged"|"agentScenarioStarted"|"agentSpecifyLocation";
  resume?: AgentStatus; researchAt?: number; negotiation?:string; approval?:string; draft?:string; draftType?:string; projectDraft?:string; calendarDraft?:string; rounds?:number;
  outcome?:string; stale?:boolean; error?:string; changes?:number; applied?:boolean;
};
export type AgentRun = {
  id:string; version:number; goal:string; status:AgentStatus; config:z.infer<typeof agentConfig>;
  state:AgentState; updated_at:string; created_at:string;
};
export type AgentBrief = { day:string; phase:"morning"|"evening"; agenda:string[]; done:string[]; focus:string[]; decisions:string[]; risks:number; base:string; joint:[number,number][]; knowledge?:{topic:string; sources:Source[]}; differences?:string[];
  generatedAt?:string;riskItems?:{id:string;code:string;available?:number;required?:number}[];followups?:string[];
};
export type AgentBriefFeed={today:string;briefs:AgentBrief[];preview?:AgentBrief};
export type AgentHome = {
  runs:AgentRun[]; policy:AgentPolicy; policyVersion:number; briefs:AgentBrief[];
  learning: { option:string; count:number }[]; rejected:string[];
};

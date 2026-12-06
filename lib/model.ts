import {experienceGroups} from "./city-language";
import { z } from "zod";
export const id = z.uuid();
export const city = z.enum(["HK","SZ","both","unknown"]);
export const dateTime = z.iso.datetime({offset:true});
export const visibility = z.enum(["shared","busy","private"]);
export const strategy = z.enum(["balanced","delivery","workload","stability","life"]);
export const handoverState = z.enum(["waiting","submitted","received","accepted","connected","returned","blocked","delayed"]);
export const taskState = z.enum(["pending","active","done","blocked"]);
const title = z.string().trim().min(1).max(160);
const notes = z.string().trim().max(4000);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const dates = z.iso.date();
const base = {title, notes:notes.default(""), city:city.default("unknown")};
export const progress = z.object({status:taskState,percent:z.number().int().min(0).max(100).nullable().default(null),eta:dateTime.nullable().default(null),blocker:notes.default(""),note:notes.default("")}).strict();
const sharing=z.discriminatedUnion("mode",[
  z.object({mode:z.enum(["full","collaboration","status"])}).strict(),
  z.object({mode:z.literal("team"),team:id}).strict(),
]);
const prerequisite=z.object({label:z.string().trim().min(1).max(160),done:z.boolean(),required:z.boolean()}).strict();
const protocol=z.object({
  senderTeam:id.nullable(),receiverTeam:id.nullable(),deliverable:notes,versionNotes:notes,confirmHours:z.number().min(0).max(168).nullable(),
  senderFlow:notes,receiverFlow:notes,batchCriteria:notes,timeoutAction:notes,escalate:id.nullable(),
}).strict();
export const schemas = {
  event:z.object({...base,sharing:sharing.optional(),start:dateTime,end:dateTime,place:city.default("unknown"),mode:z.enum(["offline","online","hybrid","unknown"]).default("unknown"),category:z.enum(["work","life"]).default("work"),assignee:id.nullable().default(null),locked:z.boolean().default(false),hard:z.boolean().default(false),reminder:z.number().int().min(0).max(1440).nullable().default(null),repeat:z.enum(["none","daily","weekly"]).default("none"),participants:z.array(id).max(24).optional(),prerequisites:z.array(prerequisite).max(12).optional()}).strict(),
  project:z.object({...base,sharing:sharing.optional(),priority:z.number().int().min(1).max(5).default(3),archived:z.boolean().default(false),restricted:z.boolean().default(false),members:z.array(id).max(100).default([]),lead:id.nullable().default(null),strategy:strategy.default("balanced")}).strict(),
  task:z.object({...base,sharing:sharing.optional(),due:dateTime.nullable().default(null),hours:z.number().min(0).max(720).nullable().default(null),assignee:id.nullable().default(null),team:id.nullable().default(null),dependencies:z.array(id).max(30).default([]),milestone:z.boolean().default(false),confirmed:z.boolean().default(false),locked:z.boolean().default(false),hard:z.boolean().default(false),...progress.shape,status:taskState.default("pending"),prerequisites:z.array(prerequisite).max(12).optional()}).strict(),
  handover:z.object({...base,sharing:sharing.optional(),provider:id.nullable().default(null),receiver:id.nullable().default(null),before:id.nullable().default(null),after:id.nullable().default(null),expected:dateTime.nullable().default(null),actual:dateTime.nullable().default(null),windowEnd:dateTime.nullable().default(null),acknowledged:dateTime.nullable().default(null),hours:z.number().min(0).max(720).nullable().default(null),criteria:notes.default(""),state:handoverState.default("waiting"),allowBatch:z.boolean().default(false),batch:z.string().max(150).default(""),protocol:protocol.optional(),locked:z.boolean().default(false),hard:z.boolean().default(false)}).strict(),
  team:z.object({...base,temporary:z.boolean().default(false),handoffDefaults:protocol.optional(),members:z.array(id).max(100).default([])}).strict(),
  person:z.object({...base,user:id.nullable().default(null),email:z.email().max(254).nullable().default(null)}).strict(),
  rule:z.object({...base,scope:z.enum(["personal","team","project","workspace"]),target:id.nullable().default(null),start:time,end:time,breakStart:time,breakEnd:time,weekdays:z.array(z.number().int().min(0).max(6)).min(1).max(7),capacity:z.number().positive().max(24),hkToSz:z.number().int().min(0).max(600),szToHk:z.number().int().min(0).max(600),buffer:z.number().int().min(0).max(180),holiday:z.enum(["official","statutory","none"]),winter:z.enum(["12-22","12-25"]).default("12-25"),working:z.array(dates).max(100).default([]),off:z.array(dates).max(100).default([]),hard:z.boolean().default(false),language:z.string().max(80).default(""),delivery:notes.default(""),communication:notes.default(""),segments:z.array(z.object({start:time,end:time}).refine(item=>item.start<item.end)).max(8).optional(),
    receiveHours:z.number().min(0).max(168).nullable().optional(),reviewHours:z.number().min(0).max(168).nullable().optional(),
    afterHours:z.boolean().optional(),asyncDelivery:z.boolean().optional(),batchReview:z.boolean().optional(),defaultFlow:notes.optional()}).strict(),
  memory:z.object({...base,scope:z.enum(["personal","team","project"]),target:id.nullable().default(null),options:notes.default(""),decision:notes.default(""),outcome:notes.default(""),rule:notes.default(""),cityGroup:z.enum(experienceGroups).optional(),enabled:z.boolean().default(false)}).strict()
};
export type Kind = keyof typeof schemas;
export type Data<K extends Kind> = z.infer<(typeof schemas)[K]>;
export type ExtraKind = "feedback"|"proposal"|"draft"|"audit"|"notification"|"negotiation"|"followup"|"insight";
export type Entry<K extends Kind | ExtraKind = Kind | ExtraKind> = {
  id:string; workspace_id:string; owner:string; project_id:string|null; kind:K; version:number;
  visibility:z.infer<typeof visibility>; source:string; data:K extends Kind ? Data<K> : Record<string,unknown>; created_at:string; updated_at:string
};
export type Space = {id:string;name:string;owner:string;personal:boolean;demo:boolean;revision:number;strategy:z.infer<typeof strategy>;role:"admin"|"lead"|"member"};
export const kinds = z.enum(["event","task","handover","project","team","person","rule","memory"]);
export const publicEntryFields = "id,workspace_id,owner,project_id,kind,version,visibility,source,data,created_at,updated_at";
export const ofKind = <K extends Kind | ExtraKind>(rows: Entry[], kind:K) => rows.filter(row => row.kind === kind) as Entry<K>[];
export const assignedUser = (who:string|null|undefined,people:Entry<"person">[]) => who ? people.find(person=>person.id===who)?.data.user ?? who : null;

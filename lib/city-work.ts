import {z} from "zod";
import {at,DAY,HOUR,dateKey} from "./holidays";

export const officeMode=z.enum(["HK","SZ","flexible","remote","rest","unset"]);
export type OfficeMode=z.infer<typeof officeMode>;
const clock=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const city=z.enum(["HK","SZ","unknown"]);
export const cityWorkSchema=z.object({
  home:city.default("unknown"),base:city.default("unknown"),location:z.string().trim().max(120).default(""),
  week:z.array(officeMode).length(7).default(["unset","unset","unset","unset","unset","unset","unset"]),
  overrides:z.array(z.object({from:z.iso.date(),to:z.iso.date(),mode:officeMode}).refine(item=>item.to>=item.from&&at(item.to)-at(item.from)<=90*DAY)).max(30).default([]),
  actual:z.record(z.iso.date(),city).refine(entries=>Object.keys(entries).length<=90).default({}),
  hkToSz:z.number().int().min(0).max(600).nullable().default(null),szToHk:z.number().int().min(0).max(600).nullable().default(null),
  buffer:z.number().int().min(0).max(180).nullable().default(null),
  maxTrips:z.number().int().min(0).max(21).nullable().default(null),cluster:z.boolean().default(false),remoteFirst:z.boolean().default(false),
  afterHours:z.boolean().default(false),keepSameCityDays:z.boolean().default(false),
  earliest:clock.nullable().default(null),latest:clock.nullable().default(null),
  hours:z.object({start:clock,end:clock,breakStart:clock,breakEnd:clock}).refine(value=>
    value.start<value.end&&value.breakStart<=value.breakEnd&&value.start<=value.breakStart&&value.breakEnd<=value.end).nullable().default(null),
}).strict();
export type CityWork=z.infer<typeof cityWorkSchema>;
export const defaultCityWork=cityWorkSchema.parse({});
export function cityWork(value:unknown):CityWork {
  const parsed=cityWorkSchema.safeParse(value);
  return parsed.success?parsed.data:defaultCityWork;
}
export function officeFor(config:CityWork,day:string):OfficeMode {
  return [...config.overrides].reverse().find(rule=>rule.from<=day&&day<=rule.to)?.mode??
    config.week[(new Date(at(day)+8*HOUR).getUTCDay()+6)%7]??"unset";
}
export function weekOf(day:string) {
  const start=at(day)-((new Date(at(day)+8*HOUR).getUTCDay()+6)%7)*DAY;
  return Array.from({length:7},(_,index)=>dateKey(start+index*DAY));
}

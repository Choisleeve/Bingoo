import { at, DAY, HOUR } from "@/lib/holidays";
import type { Entry } from "@/lib/model";

export function calendarStart(row:Entry) {
  if(row.kind==="event")return (row as Entry<"event">).data.start;
  if(row.kind==="task")return (row as Entry<"task">).data.due;
  if(row.kind==="handover"){
    const data=(row as Entry<"handover">).data;
    return data.actual??data.expected;
  }
  return null;
}
function calendarEnd(row:Entry) {
  return row.kind==="event"?(row as Entry<"event">).data.end:null;
}
export function dayEntries(rows:Entry[],day:string) {
  const origin=at(day);
  return rows.filter(row=>{
    const start=calendarStart(row),end=calendarEnd(row);
    return start&&Date.parse(start)<origin+DAY&&(end?Date.parse(end)>origin:Date.parse(start)>=origin);
  });
}
export function plotHours(days:{day:string;rows:Entry[]}[]) {
  let first=8,last=21;
  for(const {day,rows} of days)for(const row of rows) {
    const start=calendarStart(row);
    if(!start)continue;
    const midnight=at(day), from=Math.max(0,(Date.parse(start)-midnight)/HOUR);
    const end=calendarEnd(row);
    const to=end?Math.min(24,(Date.parse(end)-midnight)/HOUR):Math.min(24,from+0.5);
    first=Math.min(first,Math.floor(from));
    last=Math.max(last,Math.ceil(to));
  }
  return {first,last};
}
export function laneEntries(rows:Entry[],day:string,first:number,last:number) {
  const midnight=at(day);
  const entries=rows.flatMap(row=>{
    const start=calendarStart(row);
    if(!start)return [];
    const end=calendarEnd(row);
    const from=Math.max(first,(Date.parse(start)-midnight)/HOUR);
    const to=end?Math.min(last,(Date.parse(end)-midnight)/HOUR):Math.min(last,from+0.5);
    return [{row,from,to,layoutEnd:Math.max(from+.5,to),lane:0,lanes:1}];
  }).sort((a,b)=>a.from-b.from||b.to-a.to);
  // Partition overlapping intervals into independent groups before assigning columns.
  let group:typeof entries=[];
  let occupied:number[]=[];
  let until=-Infinity;
  const flush=()=>{for(const item of group)item.lanes=occupied.length;group=[];occupied=[];};
  for(const entry of entries) {
    if(entry.from>=until){flush();until=-Infinity;}
    const vacant=occupied.findIndex(end=>end<=entry.from);
    entry.lane=vacant>=0?vacant:occupied.length;
    occupied[entry.lane]=entry.layoutEnd;
    group.push(entry);
    until=Math.max(until,entry.layoutEnd);
  }
  flush();
  return entries;
}

import assert from "node:assert/strict";
import test from "node:test";
import { dayEntries, laneEntries, plotHours } from "../components/calendar-timeline";
import { schemas, type Entry } from "../lib/model";

function event(id:string,start:string,end:string):Entry<"event"> {
  return {
    id,kind:"event",data:schemas.event.parse({title:id,start,end}),
    workspace_id:"workspace",owner:"person",project_id:null,version:1,
    visibility:"shared",source:"manual",created_at:start,updated_at:start,
  };
}

test("an event crossing Hong Kong midnight is clipped into both local dates",()=>{
  const overnight=event("overnight","2026-12-04T23:00:00+08:00","2026-12-05T01:30:00+08:00");
  const midnight=event("until midnight","2026-12-04T23:30:00+08:00","2026-12-05T00:00:00+08:00");
  const rows=[overnight,midnight];
  const first="2026-12-04",second="2026-12-05";
  assert.deepEqual(dayEntries(rows,first),rows);
  assert.deepEqual(dayEntries(rows,second),[overnight]);
  const bounds=plotHours([first,second].map(day=>({day,rows:dayEntries(rows,day)})));
  assert.deepEqual(bounds,{first:0,last:24});
  assert.deepEqual(laneEntries(rows,first,0,24).map(({from,to})=>[from,to]),[[23,24],[23.5,24]]);
  assert.deepEqual(laneEntries([overnight],second,0,24).map(({from,to})=>[from,to]),[[0,1.5]]);
});

test("an hour grid gives concurrent events separate lanes and releases lanes after each group",()=>{
  const day="2026-12-04";
  const rows=[
    event("first",day+"T09:00:00+08:00",day+"T10:00:00+08:00"),
    event("overlap",day+"T09:30:00+08:00",day+"T11:00:00+08:00"),
    event("later",day+"T11:00:00+08:00",day+"T12:00:00+08:00"),
  ];
  assert.deepEqual(laneEntries(rows,day,8,21).map(({row,lane,lanes})=>[row.id,lane,lanes]),[
    ["first",0,2],["overlap",1,2],["later",0,1],
  ]);
});

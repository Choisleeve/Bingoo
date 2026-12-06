import test from "node:test";
import assert from "node:assert/strict";
import { at,holiday } from "../lib/holidays";
import { available,evaluate,hasCycle,office,type Interval } from "../lib/schedule";
import { schemas,type Entry } from "../lib/model";
const hour=(day:string,time:string)=>new Date(at(day,time)).toISOString();

test("Thursday evening handoff to Friday afternoon leaves five hours, one short",()=>{
  const rule={...office,city:"HK" as const};
  const start=at("2026-12-03","18:00"), end=at("2026-12-04","15:00");
  assert.equal(available(start,end,rule),5);
  const busy:Interval[]=[[at("2026-12-04","10:00"),at("2026-12-04","11:00")],[at("2026-12-04","10:30"),at("2026-12-04","12:30")]];
  assert.equal(available(start,end,rule,busy),3);
});
test("Make-up weekends and Hong Kong public holidays affect working time",()=>{
  assert.equal(holiday("2026-10-10","SZ").state,"working");
  assert.equal(holiday("2027-01-31","SZ").state,"working");
  assert.equal(holiday("2026-04-07","HK").state,"off");
  assert.equal(holiday("2026-04-03","HK","statutory").state,"regular");
  assert.equal(holiday("2028-01-03","HK").state,"unknown");
  assert.equal(available(at("2027-01-31"),at("2027-02-01"),{...office,city:"SZ"}),8);
  assert.equal(available(at("2027-01-31"),at("2027-02-01"),{...office,city:"HK"}),0);
});
test("Unknown holiday coverage is surfaced, explicit work overrides it",()=>{
  assert.equal(available(at("2028-01-03"),at("2028-01-04"),{...office,city:"HK"}),null);
  assert.equal(available(at("2028-01-03"),at("2028-01-04"),{...office,city:"HK",working:["2028-01-03"]}),8);
});
test("Detects dependency cycles",()=>{
  const a="fa36ade7-ce31-408e-ae73-9e7640a8504f",b="8ae7ca80-6234-46c8-9430-6ddc1fa621dc";
  const task=(title:string,dependencies:string[])=>schemas.task.parse({title,dependencies});
  assert.equal(hasCycle([{id:a,data:task("A",[b])},{id:b,data:task("B",[a])}]),true);
  assert.equal(hasCycle([{id:a,data:task("A",[b])},{id:b,data:task("B",[])}]),false);
});
test("Offline cross-city legs require direction-specific travel plus buffer",()=>{
  const day="2026-12-04";
  const row=(id:string,place:string,start:string,end:string,mode="offline")=>({id,owner:"person",kind:"event",project_id:null,visibility:"shared",
    data:schemas.event.parse({title:id,place,mode,start:hour(day,start),end:hour(day,end)})}) as Entry<"event">;
  const rows=[row("sz","SZ","09:00","10:00"),row("call","unknown","10:15","10:40","online"),row("hk","HK","11:00","12:00")];
  assert.deepEqual(evaluate(rows).map(risk=>[risk.id,risk.code]),[["hk","commute"]]);
});

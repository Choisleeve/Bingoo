import type { Query } from "./db";
import type { User } from "./auth";
import { at, DAY, dateKey } from "./holidays";
import { schemas } from "./model";
import { context, createSpace, insert, touch } from "./workspace";
import { office } from "./schedule";
export async function demo(q:Query,user:User,locale="zh-CN") {
  const words=locale==="en"?["Hong Kong–Shenzhen brand launch","Creative production","Hong Kong review","Campaign coordinator","Asset handoff","Campaign kick-off","Review brief","Venue check","Publish assets","Shenzhen creative review","Hong Kong venue walkthrough","Cross-border project sync","Personal appointment"]:
    locale==="zh-HK"?["港深聯合品牌推廣","創意製作","香港審核","項目統籌","物料交接","項目啟動會","審核簡報","場地確認","發佈物料","深圳創意初審","香港場地踏勘","雙城進度對齊","個人安排"]:
      ["港深联合品牌推广","创意制作","香港审核","项目统筹","物料交接","项目启动会","审核简报","场地确认","发布物料","深圳创意初审","香港场地踏勘","双城进度对齐","个人安排"];
  const id=await createSpace(q,user,words[0],true), c=await context(q,user,id,true);
  const add=(kind:Parameters<typeof insert>[2],data:unknown,project?:string)=>insert(q,c,kind,data,{source:"demo",project});
  const project=await add("project",schemas.project.parse({title:words[0],city:"both",priority:4,lead:user.id}));
  const producer=await add("person",schemas.person.parse({title:words[1],city:"SZ"}));
  const reviewer=await add("person",schemas.person.parse({title:words[2],city:"HK"}));
  await add("team",schemas.team.parse({title:words[3],city:"both",temporary:true,members:[producer.id,reviewer.id]}));
  for(const city of ["HK","SZ"]) await add("rule",schemas.rule.parse({title:city,...office,city,scope:"personal",target:city==="HK"?reviewer.id:producer.id}));
  const now=Date.now();
  const today=dateKey(now);
  const weekDay=new Date(today+"T00:00:00Z").getUTCDay();
  const monday=at(today)-((weekDay+6)%7)*DAY;
  const thursday=dateKey(monday+3*DAY+(weekDay===0||weekDay>=5?7*DAY:0));
  const friday=dateKey(at(thursday)+DAY);
  const when=(day:string,time:string)=>new Date(at(day,time)).toISOString();
  const first=await add("task",schemas.task.parse({title:words[1],city:"SZ",assignee:producer.id,status:"done",percent:100,milestone:true,confirmed:true,due:when(thursday,"16:00"),hours:4}),project.id);
  const next=await add("task",schemas.task.parse({title:words[2],city:"HK",assignee:reviewer.id,status:"pending",milestone:true,due:when(friday,"16:00"),hours:6,dependencies:[first.id]}),project.id);
  await add("handover",schemas.handover.parse({title:words[4],city:"HK",provider:producer.id,receiver:reviewer.id,before:first.id,after:next.id,expected:when(thursday,"18:00"),windowEnd:when(friday,"15:00"),hours:6}),project.id);
  for(const [index,time,end] of [[5,"09:30","10:30"],[6,"11:00","11:45"],[7,"14:00","15:00"],[8,"16:00","17:00"]] as const) {
    await add("event",schemas.event.parse({title:words[index],city:index%2?"SZ":"HK",place:index%2?"SZ":"HK",mode:index===7?"offline":"online",start:when(index===8?friday:today,time),end:when(index===8?friday:today,end),locked:index===5}),project.id);
  }
  const examples = [
    {index:9,day:dateKey(monday+DAY),start:"10:00",end:"11:00",city:"SZ",mode:"offline"},
    {index:10,day:dateKey(monday+2*DAY),start:"14:00",end:"15:30",city:"HK",mode:"offline"},
    {index:11,day:dateKey(monday+3*DAY),start:"11:00",end:"11:45",city:"both",mode:"online"},
    {index:12,day:dateKey(monday+5*DAY),start:"10:30",end:"11:30",city:"unknown",mode:"online"}
  ];
  for(const item of examples) {
    await insert(q,c,"event",schemas.event.parse({title:words[item.index],city:item.city,place:item.city,mode:item.mode,
      category:item.index===12?"life":"work",start:when(item.day,item.start),end:when(item.day,item.end)}),
      {source:"demo",project:item.index===12?null:project.id,visibility:item.index===12?"private":"shared"});
  }
  await touch(q,c);
  return id;
}

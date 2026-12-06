import type {User} from "./auth";
import type {Query} from "./db";
import {ofKind,schemas} from "./model";
import {at,dateKey,DAY} from "./holidays";
import {requireValue} from "./security";
import {office} from "./schedule";
import {audit,context,createSpace,insert,touch,update,type Context} from "./workspace";
import {novaDate,novaDays} from "./nova-days";

const title="Nova Studio · 港深品牌发布会";
const date=(day:number,time:string)=>`2026-12-${day}T${time}:00+08:00`;
export async function insightDemo(q:Query,user:User,guided?:{tuesday:string;reviewer:string;sender:string;timeline?:boolean}) {
  const originalDate=date;
  const when=(day:number,time:string)=>guided?new Date(at(dateKey(at(guided.tuesday)+(day-15)*DAY),time)).toISOString():originalDate(day,time);
  const shortDate=(day:number)=>guided?dateKey(at(guided.tuesday)+(day-15)*DAY).slice(5).replace("-","/"):"12/"+day;
  const id=await createSpace(q,user,title,true);
  const c=await context(q,user,id,true);
  const add=(kind:Parameters<typeof insert>[2],data:unknown,project?:string,visibility?:"busy"|"private",source="insightDemo")=>
    insert(q,c,kind,data,{source,project,visibility});
  const names=["Evelyn","Leo","Mia","Ryan","Chloe","Adrian","Nicole","Jason"] as const;
  const people=new Map<string,string>();
  for(const [index,name] of names.entries()){
    if(name==="Evelyn"){people.set(name,user.id);continue;}
    const city=index<4?"SZ":"HK";
    const person=await add("person",schemas.person.parse({title:name,city,user:name==="Adrian"?guided?.reviewer:name==="Leo"?guided?.sender:undefined}));
    people.set(name,person.id);
  }
  const person=(name:string)=>people.get(name)!;
  for(const [city,members] of [["SZ",names.slice(1,4)],["HK",names.slice(4)]] as const){
    await add("team",schemas.team.parse({title:city==="HK"?"香港审核与活动组":"深圳创意组",city,members:members.map(person)}));
    for(const name of members)await add("rule",schemas.rule.parse({...office,title:name+" · 工作时间",city,scope:"personal",target:person(name),hkToSz:120,szToHk:120,buffer:0}));
  }
  await add("rule",schemas.rule.parse({...office,title:"Evelyn · 跨城通勤",city:"unknown",scope:"personal",target:user.id,hkToSz:120,szToHk:120,buffer:0}));
  const projects=new Map<string,string>();
  for(const [code,name,priority,notes] of [
    ["A","香港新品发布会",5,"正式发布会 "+shortDate(18)+" 14:00，外部时间不可移动。"],
    ["B","跨境电商营销活动",4,"上线窗口 "+shortDate(17)+" 18:00。"],
    ["C",guided?.timeline?"年度客户品牌提案":"年度客户品牌方案",3,"正式客户汇报 "+shortDate(21)+" 11:00。"],
  ] as const){
    const row=await add("project",schemas.project.parse({title:name,notes,priority,lead:user.id,city:"both"}));
    projects.set(code,row.id);
  }
  const items=new Map<string,string>();
  if(guided?.timeline)for(const [code,name,owner,hours,day,time,dependency] of [
    ["A10","发布会验收标准","Leo",2,7,"16:00",null],
    ["A11","客户验收口径确认","Chloe",2,8,"16:00","A10"],
    ["A12","供应商与媒体需求清单","Nicole",3,9,"17:00","A11"],
    ["A13","第一版静态物料","Mia",4,11,"09:30","A12"],
    ["A14","阶段物料验收","Adrian",1.5,11,"15:00","A13"],
    ["A15","静态物料客户确认","Chloe",1,15,"15:00","A14"],
    ["B10","投放素材范围确认","Mia",2,7,"17:00",null],
    ["B11","电商投放规则核对","Jason",2,11,"16:30","B10"],
    ["C10","年度提案验收口径","Evelyn",2,8,"17:00",null],
    ["C11","客户访谈结论整理","Leo",3,14,"17:00","C10"],
  ] as const){
    const city=names.slice(1,4).some(who=>who===owner)?"SZ":"HK";
    const row=await add("task",schemas.task.parse({title:name,city,assignee:person(owner),hours,due:novaDate(day,time),
      dependencies:dependency?[items.get(dependency)!]:[]}),projects.get(code[0]));
    items.set(code,row.id);
  }
  const tasks=[
    ["A01","品牌视觉主方案","Mia",8,15,"12:00",[]],["A02","品牌宣传片","Ryan",12,16,"10:00",[]],
    ["A03","活动宣传物料","Mia",6,16,"10:00",["A01"]],["A04","内部质量审核","Leo",2,16,"13:00",["A02","A03"]],
    ["A05","香港品牌审核","Adrian",6,17,"17:00",["A04"]],["A06","客户最终确认","Chloe",1,17,"18:00",["A05"]],
    ["A07","印刷与场地物料准备","Nicole",3,18,"12:00",["A06"]],["A08","新闻稿与媒体素材","Jason",3,18,"12:00",["A06"]],
    ["A09","香港现场彩排","Evelyn",1,18,"13:00",["A07","A08"]],
    ["B01","电商广告视觉","Mia",4,16,"18:00",[]],["B02","短视频广告制作","Ryan",6,17,"10:00",[]],
    ["B03","广告品牌审核","Adrian",2,17,"12:00",["B01","B02"]],["B04","客户确认及上线准备","Chloe",1,17,"18:00",["B03"]],
    ["C01","品牌策略整理","Leo",4,17,"18:00",[]],["C02","客户需求核对","Chloe",2,17,"12:00",[]],
    ["C03","提案视觉制作","Mia",4,18,"18:00",["C01","C02"]],["C04","内部提案审核","Leo",2,21,"10:00",["C03"]],
  ] as const;
  for(const [code,name,owner,hours,day,time,dependencies] of tasks){
    const city=names.slice(1,4).some(who=>who===owner)?"SZ":"HK";
    const opening=({A01:"A15",A02:"A11",B01:"B11",C01:"C11"} as Record<string,string>)[code];
    const prerequisites=guided?.timeline&&code==="A04"?["A03"]:guided?.timeline&&code==="A06"?[...dependencies,"A02"]:dependencies;
    const row=await add("task",schemas.task.parse({title:name,city,assignee:person(owner),hours:guided&&code==="A05"?4:hours,due:when(day,time),
      ...(guided&&!guided.timeline&&code==="A04"?{status:"done",confirmed:true}:{}),
      dependencies:[...prerequisites,...(opening&&items.has(opening)?[opening]:[])].map(dependency=>items.get(dependency)!)}),projects.get(code[0]));
    items.set(code,row.id);
  }
  for(const [name,owner,city,project,day,start,end,locked,privacy] of [
    ["深圳客户会议","Evelyn","SZ","A",17,"09:00","11:00",true,undefined],
    ["跨城通勤预留","Evelyn","both","A",17,"11:00","13:00",true,undefined],
    ["香港客户会议","Evelyn","HK","A",17,"13:00","14:00",true,undefined],
    ["私人安排","Evelyn","HK","",17,"18:00","20:00",true,"private"],
    ["固定内部会议",guided?.timeline?"Chloe":"Adrian","HK","A",17,"09:00","10:00",true,undefined],
    ["项目 B 审核预留","Adrian","HK","B",17,"10:00",guided?.timeline?"11:00":"12:00",true,undefined],
    ["私人忙碌占位","Adrian","HK","",17,guided?.timeline?"17:00":"15:00",guided?.timeline?"18:00":"16:00",true,"busy"],
    ["外部工作安排","Adrian","HK","A",18,"09:00","12:00",true,undefined],
    ["客户需求核对","Chloe","HK","C",17,"10:00","12:00",true,undefined],
    ["固定客户会议","Chloe","HK","A",17,"14:00","15:00",true,undefined],
    ["香港现场彩排","Evelyn","HK","A",18,"13:00","14:00",true,undefined],
    ["正式发布会","Evelyn","HK","A",18,"14:00","16:00",true,undefined],
    ["电商上线窗口","Chloe","HK","B",17,"18:00","19:00",true,undefined],
    ["正式客户汇报","Evelyn","HK","C",21,"11:00","12:00",true,undefined],
  ] as const)await add("event",schemas.event.parse({title:name,assignee:person(owner),city,place:city,
    mode:city==="both"?"online":"offline",start:when(day,start),end:when(day,end),locked,hard:locked,
    ...(guided?.timeline&&name==="正式发布会"?{prerequisites:["场地走位","媒体素材确认","现场物料验收"].map(label=>({label,required:true,done:false}))}:{})}),projects.get(project),privacy);
  if(guided?.timeline){
    for(const [day,schedule] of Object.entries(novaDays))for(const [label,owner,city,project,start,end,mode,locked] of schedule.agenda){
      await add("event",schemas.event.parse({title:label,assignee:person(owner),city:city==="life"?"unknown":city,place:city==="life"?"unknown":city,
        category:city==="life"?"life":"work",start:novaDate(Number(day),start),end:novaDate(Number(day),end),mode:mode??"offline",locked:locked??false,
        ...(label==="香港客户需求会"?{prerequisites:["客户材料","会议室与远程链接"].map(label=>({label,required:true,done:false}))}:{})}),
        project?projects.get(project):undefined,city==="life"&&label!=="午休"?"private":undefined,mode==="hybrid"?"guidedCommute":undefined);
    }
    const protocol={senderTeam:null,receiverTeam:null,deliverable:"静态物料源文件与版本号",versionNotes:"按品牌规范登记版本号",confirmHours:1,
      senderFlow:"上传源文件",receiverFlow:"先确认收件，再进行审核",batchCriteria:"按版本独立验收",timeoutAction:"联系交付负责人",escalate:null};
    await add("handover",schemas.handover.parse({title:"第一版静态物料跨城交付",city:"HK",provider:person("Leo"),receiver:person("Adrian"),
      before:items.get("A13"),after:items.get("A14"),expected:novaDate(11,"10:00"),windowEnd:novaDate(11,"16:00"),hours:1.5,
      criteria:"按品牌规范验收并登记版本号",protocol}),projects.get("A"));
  }
  await add("handover",schemas.handover.parse({title:"宣传物料交付与香港品牌审核",city:"HK",provider:person("Leo"),receiver:person("Adrian"),
    before:items.get("A04"),after:items.get("A05"),expected:guided?when(17,guided.timeline?"15:00":"13:00"):when(16,"13:00"),windowEnd:when(17,"17:00"),hours:guided?4:6,allowBatch:true,
    criteria:"须独立验收且共用品牌规范锁定，才可分批。印刷文件需在 "+shortDate(17)+" 17:00 前完成客户确认。"}),projects.get("A"));
  for(const [name,outcome] of [
    ["分批审核失败","品牌规范没有锁定，分批审核导致额外返工 2 小时。"],
    ["独立批次审核成功","先确定品牌规范与版本编号，静态海报和视频可以独立审核。"],
    ["过度集中关键人员","紧急任务集中给创意总监，其他客户项目发生延误。"],
    ["阶段性客户确认","客户允许先确认印刷素材，前提是品牌规范一致而且验收范围明确。"],
  ]){
    const project=projects.get("A")!;
    await add("memory",schemas.memory.parse({title:name,outcome,notes:"虚构演示历史",scope:"project",target:project}),project);
  }
  await touch(q,c);
  return id;
}

export async function advanceInsightDemo(q:Query,c:Context,actor:User,version:number) {
  requireValue(c.space.demo&&c.space.owner===actor.id,"forbidden",403);
  const handover=requireValue(ofKind(c.rows,"handover").find(row=>row.source==="insightDemo"&&row.version===version),"stale",409);
  const tasks=ofKind(c.rows,"task").filter(row=>row.source==="insightDemo"&&row.project_id===handover.project_id);
  const video=requireValue(tasks.find(row=>row.data.title==="品牌宣传片"),"missingRecord",404);
  const visuals=requireValue(tasks.find(row=>row.data.title==="活动宣传物料"),"missingRecord",404);
  const review=requireValue(tasks.find(row=>row.id===handover.data.before),"missingRecord",404);
  const changes=[
    {row:video,data:schemas.task.parse({...video.data,due:date(17,"11:00")})},
    {row:visuals,data:schemas.task.parse({...visuals.data,due:date(16,"17:00")})},
    {row:review,data:schemas.task.parse({...review.data,due:date(17,"14:00")})},
    {row:handover,data:schemas.handover.parse({...handover.data,expected:date(17,"14:00")})},
  ];
  for(const {row,data} of changes){
    const next=await update(q,c,row,data,"insightDemoDelay");
    await audit(q,c,"updated",next,row);
  }
  await touch(q,c);
}

import {at} from "./holidays";

export const novaStart="2026-12-06";
export const novaEnd="2026-12-20";
export const novaGuideDay="2026-12-16";
export const novaDay=(day:number)=>"2026-12-"+String(day).padStart(2,"0");
export const novaDate=(day:number,time:string)=>new Date(at(novaDay(day),time)).toISOString();
export const novaPhases=["morning","daytime","evening"] as const;
export type NovaPhase=(typeof novaPhases)[number];
type Agenda=[title:string,owner:string,city:"HK"|"SZ"|"both"|"life",project:"A"|"B"|"C"|null,start:string,end:string,mode?:"offline"|"online"|"hybrid",locked?:boolean];
type Day={city:"SZ"|"HK"|"remote"|"rest";goal:string;action:string;topic?:"launch"|"meeting"|"handover";agenda:Agenda[]};
export const novaDays:Record<number,Day>={
  6:{city:"rest",goal:"留出休息时间，下周一再开始项目。",action:"把下周一要确认的事项先放进日历。",agenda:[
    ["周日散步","Evelyn","life",null,"09:30","10:30"],["家庭午餐","Evelyn","life",null,"12:00","14:00"],["下周个人安排","Evelyn","life",null,"17:00","17:30"],
  ]},
  7:{city:"SZ",goal:"明确三个项目的交付标准和分工。",action:"把发布会目标交给助手拆解，确认验收标准。",topic:"launch",agenda:[
    ["深圳项目启动","Evelyn","SZ","A","09:15","10:15","offline",true],["发布会目标讨论","Leo","SZ","A","10:30","11:15"],["电商素材分工","Mia","SZ","B","11:15","11:45"],["午休","Evelyn","life",null,"12:00","13:00"],["提案验收标准","Evelyn","SZ","C","14:00","15:00"],["发布会场地资料核查","Nicole","HK","A","15:15","16:00"],
  ]},
  8:{city:"HK",goal:"赴港确认客户验收口径和决策人。",action:"出发前检查会议资料、确认场地和远程备选。",topic:"meeting",agenda:[
    ["深圳往香港","Evelyn","both","A","07:30","09:30","hybrid",true],["香港客户需求会","Evelyn","HK","A","10:00","11:00","offline",true],["客户验收口径核对","Chloe","HK","A","11:15","11:45"],["午休","Evelyn","life",null,"12:00","13:00"],["电商上架要求","Jason","HK","B","14:00","14:45"],["同步提案约束","Evelyn","both","C","15:30","16:00","online"],
  ]},
  9:{city:"HK",goal:"把香港供应商、场地与媒体沟通集中在同一天。",action:"比较集中同城安排，给各场线下会议留出移动时间。",topic:"meeting",agenda:[
    ["印刷供应商沟通","Evelyn","HK","A","09:30","10:15"],["供应商交付范围确认","Nicole","HK","A","10:30","11:10"],["媒体需求和拍摄安排","Evelyn","HK","A","11:15","12:00"],["午休","Evelyn","life",null,"12:00","13:00"],["场地走位确认","Evelyn","HK","A","14:00","14:45"],["营销素材预检","Jason","HK","B","15:30","16:15"],
  ]},
  10:{city:"remote",goal:"找到港深都方便的时间，约定异步交付。",action:"查看共同空档，并确认交付后的接收窗口。",topic:"handover",agenda:[
    ["港深团队进度同步","Evelyn","both","A","09:30","10:00","online"],["深圳团队在线素材核对","Leo","both","A","10:15","11:00","online"],["香港接收窗口确认","Adrian","both","A","11:15","11:45","online"],["午休","Evelyn","life",null,"12:00","13:00"],["营销上线节奏复核","Evelyn","both","B","14:00","14:45","online"],["提案结构异步反馈","Chloe","both","C","15:00","15:30","online"],
  ]},
  11:{city:"SZ",goal:"完成阶段交付，保留晚间个人时间。",action:"先安排审核窗口，晚间个人安排保持锁定。",topic:"handover",agenda:[
    ["发布会第一版素材交付","Leo","SZ","A","09:30","10:00"],["视觉初稿审核","Adrian","HK","A","10:15","11:30"],["电商投放校验","Mia","SZ","B","11:15","11:45"],["午休","Evelyn","life",null,"12:00","13:00"],["跨城成果对齐","Evelyn","both","A","15:00","15:45","online"],["晚间私人安排","Evelyn","life",null,"18:30","20:30","offline",true],
  ]},
  12:{city:"rest",goal:"保留运动、休息和聚会时间。",action:"个人安排按自己的可见范围保存。",agenda:[
    ["周末运动","Evelyn","life",null,"09:30","10:30"],["午后休息","Evelyn","life",null,"14:00","15:30"],["朋友聚餐","Evelyn","life",null,"18:00","20:00"],
  ]},
  13:{city:"rest",goal:"周末休息，按需看协同周报。",action:"用周报安排下一周的通勤和交接。",agenda:[
    ["家庭活动","Evelyn","life",null,"10:00","12:00"],["自愿查看协同周报","Evelyn","life",null,"16:00","16:20"],["个人下周规划","Evelyn","life",null,"16:30","17:00"],
  ]},
  14:{city:"SZ",goal:"同时推进三个项目，确定共享审核人的安排。",action:"打开跨项目联合排期，确认哪些任务争用同一位审核人。",topic:"launch",agenda:[
    ["三项目优先级核对","Evelyn","SZ","A","09:30","10:15"],["发布会品牌视觉校稿","Mia","SZ","A","10:30","11:45"],["午休","Evelyn","life",null,"12:00","13:00"],["跨项目审核资源核对","Adrian","both","B","13:00","13:30","online"],["年度品牌提案结构讨论","Evelyn","SZ","C","14:00","15:00"],["供应商排期确认","Nicole","HK","A","15:15","16:00"],
  ]},
  15:{city:"HK",goal:"在香港确认物料验收和交接协议。",action:"核对版本编号、接收人和审核截止时间。",topic:"handover",agenda:[
    ["深圳往香港","Evelyn","both","A","07:30","09:30","hybrid",true],["香港客户阶段确认","Evelyn","HK","A","10:00","11:00","offline",true],["静态物料验收","Adrian","HK","A","11:15","12:00"],["午休","Evelyn","life",null,"12:00","13:00"],["交接协议复核","Evelyn","HK","A","14:00","14:45"],["电商上线条件对齐","Chloe","HK","B","15:00","15:40"],
  ]},
  16:{city:"remote",goal:"处理宣传片延期，保住香港审核时间。",action:"打开风险事项，比较调整交付与审核窗口的方案。",topic:"handover",agenda:[
    ["宣传片进度确认","Ryan","both","A","09:00","09:30","online"],["深圳创意同步","Leo","both","A","10:00","10:30","online"],["审核预案讨论","Evelyn","both","A","11:00","11:40","online"],["午休","Evelyn","life",null,"12:00","13:00"],["电商素材送审","Mia","SZ","B","14:00","14:45"],["年度提案视觉评审","Evelyn","both","C","15:30","16:15","online"],
  ]},
  17:{city:"HK",goal:"保住审核工时，并确认供应商截稿前可交付。",action:"和审核人确认变更时段后，再提交联合审批。",topic:"handover",agenda:[
    ["供应商截稿确认","Nicole","HK","A","16:00","16:30","offline",true],
  ]},
  18:{city:"HK",goal:"逐项确认发布会前置事项，再完成现场交付。",action:"检查彩排、媒体素材与物料验收，按实际情况更新进度。",topic:"launch",agenda:[
    ["现场物料签收","Nicole","HK","A","09:30","10:15","offline",true],["媒体签到与分工","Jason","HK","A","10:30","11:15"],["午休","Evelyn","life",null,"12:00","13:00"],["发布会交付核对","Evelyn","HK","A","16:15","16:45"],
  ]},
  19:{city:"rest",goal:"休息，按需记录项目执行经验。",action:"用已有验收记录整理经验，待确认事项可留到下周。",agenda:[
    ["周末休息","Evelyn","life",null,"09:00","11:00"],["下午散步","Evelyn","life",null,"14:00","15:00"],["自愿整理发布会记录","Evelyn","life",null,"17:00","17:30"],
  ]},
  20:{city:"rest",goal:"看周报，并把年度品牌提案准备留给下周。",action:"挑选已经验证的经验，看看能否用在品牌提案。",agenda:[
    ["家庭早餐","Evelyn","life",null,"09:30","10:30"],["自愿查看双城周报","Evelyn","life",null,"15:30","16:00"],["年度品牌提案下周准备","Evelyn","life","C","16:30","17:00"],
  ]},
};

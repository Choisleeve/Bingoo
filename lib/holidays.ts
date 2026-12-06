export const HOUR = 3_600_000;
export const DAY = 24*HOUR;
export const dateKey = (stamp:number) => new Date(stamp+8*HOUR).toISOString().slice(0,10);
export const at = (day:string,time = "00:00") => Date.parse(day+"T"+time+":00+08:00");
const range = (a:string,b:string) => {
  const days:string[]=[];
  for(let time=at(a);time<=at(b);time+=DAY) days.push(dateKey(time));
  return days;
};
const dates = (year:number, items:string) => new Set(items.split(" ").flatMap(value=>{
  const [first,last]=value.split("/");
  return last ? range(year+"-"+first,year+"-"+last) : [year+"-"+first];
}));
const cn = {
  2026:{off:dates(2026,"01-01/01-03 02-15/02-23 04-04/04-06 05-01/05-05 06-19/06-21 09-25/09-27 10-01/10-07"), working:dates(2026,"01-04 02-14 02-28 05-09 09-20 10-10"),source:"https://www.beijing.gov.cn/cs/gncs/zcwj/202603/t20260327_4568275.html"},
  2027:{off:dates(2027,"01-01/01-03 02-05/02-13 04-03/04-05 05-01/05-05 06-09 09-15 10-01/10-07"),working:dates(2027,"01-31 02-14 05-08 09-26 10-09"),source:"https://www.forestry.gov.cn/lyj/1/szxx/20261105/695102.html"}
};
const hk = {
  2026:{off:dates(2026,"01-01 02-17/02-19 04-03/04-04 04-06/04-07 05-01 05-25 06-19 07-01 09-26 10-01 10-19 12-25/12-26"),stat:dates(2026,"01-01 02-17/02-19 04-05/04-06 05-01 05-24 06-19 07-01 09-26 10-01 10-18 12-26"),source:"https://www.gov.hk/tc/about/abouthk/holiday/2026.htm"},
  2027:{off:dates(2027,"01-01 02-06 02-08/02-09 03-26/03-27 03-29 04-05 05-01 05-13 06-09 07-01 09-16 10-01 10-08 12-25 12-27"),stat:dates(2027,"01-01 02-06 02-08/02-09 03-29 04-05 05-01 05-13 06-09 07-01 09-16 10-01 10-08 12-27"),source:"https://www.gov.hk/tc/about/abouthk/holiday/2027.htm"}
};
export function holiday(day:string, city:string, mode="official", winter="12-25", weekdays=[1,2,3,4,5]) {
  const year=Number(day.slice(0,4));
  if (mode==="none") return {state:"regular" as const,source:null};
  if ((city!=="HK" && city!=="SZ") || (year!==2026 && year!==2027)) return {state:"unknown" as const,source:null};
  if (city==="SZ") {
    const {off,working,source}=cn[year];
    return {state:working.has(day) ? "working" as const : off.has(day) ? "off" as const : "regular" as const,source};
  }
  if (mode==="statutory") {
    const statutory=new Set([...hk[year].stat,year+"-"+winter]);
    const substitute=new Set<string>();
    for (const original of [...statutory].sort()) {
      if (weekdays.includes(new Date(at(original)+8*HOUR).getUTCDay())) continue;
      for (let cursor=at(original)+DAY;cursor<=at(original)+21*DAY;cursor+=DAY) {
        const key=dateKey(cursor);
        if (!weekdays.includes(new Date(cursor+8*HOUR).getUTCDay()) || statutory.has(key) || substitute.has(key)) continue;
        substitute.add(key);
        break;
      }
    }
    return {state:statutory.has(day)||substitute.has(day)?"off" as const:"regular" as const,source:"https://www.labour.gov.hk/eng/news/latest_holidays"+year+".htm"};
  }
  return {state:hk[year].off.has(day)?"off" as const:"regular" as const,source:hk[year].source};
}

const namedHolidays = {
  SZ: {
    2026: "01-01/01-03:newYear 02-15/02-23:lunarNewYear 04-04/04-06:qingming 05-01/05-05:labourDay 06-19/06-21:dragonBoat 09-25/09-27:midAutumn 10-01/10-07:nationalDay",
    2027: "01-01/01-03:newYear 02-05/02-13:lunarNewYear 04-03/04-05:qingming 05-01/05-05:labourDay 06-09:dragonBoat 09-15:midAutumn 10-01/10-07:nationalDay",
  },
  HK: {
    2026: "01-01:newYear 02-17/02-19:lunarNewYear 04-03/04-04:easter 04-06:qingming 04-07:easter 05-01:labourDay 05-25:buddha 06-19:dragonBoat 07-01:hkEstablishment 09-26:midAutumn 10-01:nationalDay 10-19:chungYeung 12-25/12-26:christmas",
    2027: "01-01:newYear 02-06:lunarNewYear 02-08/02-09:lunarNewYear 03-26/03-27:easter 03-29:easter 04-05:qingming 05-01:labourDay 05-13:buddha 06-09:dragonBoat 07-01:hkEstablishment 09-16:midAutumn 10-01:nationalDay 10-08:chungYeung 12-25:christmas 12-27:christmas",
  },
};
export function holidayName(day:string,city:string) {
  const year=Number(day.slice(0,4));
  if ((city!=="SZ"&&city!=="HK")||(year!==2026&&year!==2027)) return undefined;
  const date=day.slice(5);
  for (const entry of namedHolidays[city][year].split(" ")) {
    const [period,key]=entry.split(":");
    const [first,last=first]=period.split("/");
    if(date>=first&&date<=last)return "holidayName_"+key;
  }
}

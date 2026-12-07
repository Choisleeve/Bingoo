import webpush from "web-push";
import { z } from "zod";
import { transaction, type Query } from "./db";
import { assignedUser, ofKind, type Entry } from "./model";
import { at, dateKey, DAY, HOUR } from "./holidays";
import type { User } from "./auth";
import { context, insert, risksFor, touch, type Context } from "./workspace";
import { requireValue } from "./security";

const pushHosts = new Set(["fcm.googleapis.com","updates.push.services.mozilla.com","web.push.apple.com"]);
export const subscriptionSchema=z.object({endpoint:z.url().max(2500).refine(value=>{
  const url=new URL(value);
  return url.protocol==="https:"&&!url.username&&!url.password&&!url.port&&(pushHosts.has(url.hostname)||url.hostname.endsWith(".push.apple.com")||url.hostname.endsWith(".notify.windows.com"));
}),keys:z.object({p256dh:z.string().regex(/^[\w-]{87}$/),auth:z.string().regex(/^[\w-]{22}$/)}),expirationTime:z.number().nullable().optional()}).strict();
export const vapid=()=>process.env.VAPID_PUBLIC_KEY&&process.env.VAPID_PRIVATE_KEY&&process.env.VAPID_SUBJECT?process.env.VAPID_PUBLIC_KEY:null;
export async function subscribe(q:Query,user:User,input:unknown) {
  requireValue(vapid(),"pushUnavailable",503);
  const item=subscriptionSchema.parse(input);
  await q("INSERT INTO subscriptions VALUES($1,$2,$3) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,body=excluded.body",
    [item.endpoint,user.id,JSON.stringify(item)]);
}
function nextOccurrence(date:number,repeat:string,now:number) {
  const interval=repeat==="weekly"?7*DAY:repeat==="daily"?DAY:0;
  return interval ? date+Math.max(0,Math.floor((now-date)/interval))*interval : date;
}
export async function followup(q:Query,c:Context,owner:string,category:string,target:Entry,dedupe:string) {
  const recipient=c.members.find(member=>member.id===owner);
  if(!recipient) return false;
  if(target.visibility==="private"&&target.owner!==owner) return false;
  const project=ofKind(c.rows,"project").find(item=>item.id===target.project_id);
  if(project?.data.restricted&&recipient.role!=="admin"&&project.data.lead!==owner&&!project.data.members.includes(owner)) return false;
  const {rows:[settings]}=await q<{follow:string|null}>("SELECT settings->>'follow' AS follow FROM users WHERE id=$1",[owner]);
  if(settings?.follow==="false"&&category!=="reminder") return false;
  const result=await q("INSERT INTO followups VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING dedupe",[c.space.id,[owner,category,target.id,dedupe].join("/")]);
  if(!result.rows.length) return false;
  let noticeTarget=target.id;
  if(["dueSoon","overdue","staleProgress","handoverUnconfirmed","planExecutionFollowup"].includes(category)) {
    const active=ofKind(c.rows,"followup").find(item=>item.owner===owner&&item.data.target===target.id&&["open","acknowledged"].includes(String(item.data.status)));
    if(active) return false;
    const request=await insert(q,c,"followup",{target:target.id,category,status:"open",responses:[]},{owner,project:target.project_id,source:"followup"});
    noticeTarget=request.id;
  }
  await insert(q,c,"notification",{category,target:noticeTarget,read:false},{owner,project:target.project_id,visibility:"private",source:"followup"});
  return true;
}
export async function generateFollowups(q:Query,c:Context,now=c.clock??Date.now()) {
  let count=0;
  const day=dateKey(now);
  const people=ofKind(c.rows,"person");
  const members=new Set(c.members.map(member=>member.id));
  const own=(id:string|null, fallback:string)=>{
    const assigned=assignedUser(id,people);
    return assigned&&members.has(assigned)?assigned:fallback;
  };
  for(const task of ofKind(c.rows,"task")) {
    if(task.data.status==="done") continue;
    const due=task.data.due?Date.parse(task.data.due):Infinity;
    const last=Date.parse(task.updated_at);
    if(!(due<=now+24*HOUR||last<now-3*DAY)) continue;
    const category=due<now?"overdue":due<=now+24*HOUR?"dueSoon":"staleProgress";
    if(await followup(q,c,own(task.data.assignee,task.owner),category,task,day)) count++;
  }
  for(const row of ofKind(c.rows,"handover")) {
    if(row.data.state==="submitted"&&await followup(q,c,own(row.data.receiver,row.owner),"handoverUnconfirmed",row,day)) count++;
  }
  for(const event of ofKind(c.rows,"event")) {
    if(event.data.reminder===null) continue;
    const reminder=Date.parse(event.data.start)-event.data.reminder*60_000;
    const due=nextOccurrence(reminder,event.data.repeat,now);
    if(due<=now&&due>now-DAY&&await followup(q,c,own(event.data.assignee,event.owner),"reminder",event,String(due))) count++;
  }
  for(const risk of await risksFor(q,c)) {
    if(!["hours","commute","overlap","capacity","ruleConflict","dependency"].includes(risk.code)&&
      !(risk.code==="delay"&&c.rows.some(row=>row.id===risk.id&&row.kind==="handover"))) continue;
    const row=c.rows.find(item=>item.id===risk.id);
    if(row&&await followup(q,c,row.visibility==="private"?row.owner:c.space.owner,"risk",row,risk.code+"/"+day)) count++;
  }
  if(count) await touch(q,c);
  return count;
}
type Delivery = {workspace_id:string;notice:string;endpoint:string;attempts:number;body:webpush.PushSubscription;settings:User["settings"];target:string;isGuest?:boolean};
function inQuietHours(settings:User["settings"],now:number) {
  if(!settings.quietStart||!settings.quietEnd||settings.quietStart===settings.quietEnd) return false;
  const day=dateKey(now),start=at(day,settings.quietStart),end=at(day,settings.quietEnd);
  return start<end ? now>=start&&now<end : now>=start||now<end;
}
async function deliver() {
  const publicKey=vapid();
  if(!publicKey) return 0;
  const pending=await transaction(async q=>{
    await q(`INSERT INTO deliveries(workspace_id,notice,endpoint)
      SELECT r.workspace_id,r.id,s.endpoint FROM records r JOIN subscriptions s ON s.user_id=r.owner
      WHERE r.kind='notification' AND r.created_at>now()-interval '24 hours' AND r.data->>'read'='false' ON CONFLICT DO NOTHING`);
    const {rows}=await q<Delivery>(`SELECT d.*,s.body,u.settings,r.data->>'target' AS target
      FROM deliveries d JOIN subscriptions s ON s.endpoint=d.endpoint JOIN users u ON u.id=s.user_id
      JOIN records r ON r.workspace_id=d.workspace_id AND r.id=d.notice AND r.owner=s.user_id
      JOIN memberships m ON m.workspace_id=r.workspace_id AND m.user_id=r.owner
      WHERE d.status='pending' AND d.retry_at<=now() AND r.created_at>now()-interval '24 hours' AND r.data->>'read'='false'
      ORDER BY d.retry_at LIMIT 30 FOR UPDATE OF d SKIP LOCKED`);
    for(const item of rows) await q("UPDATE deliveries SET retry_at=now()+interval '5 minutes' WHERE workspace_id=$1 AND notice=$2 AND endpoint=$3",
      [item.workspace_id,item.notice,item.endpoint]);
    return rows;
  });
  await Promise.all(pending.map(async item=>{
    let status="sent";
    let expired=false;
    const quiet=inQuietHours(item.settings,Date.now());
    if(item.settings.push===false||quiet) status=quiet?"pending":"skipped";
    else try {
      await webpush.sendNotification(item.body,JSON.stringify({locale:item.settings.locale,url:"/inbox?notice="+item.notice+"&workspace="+item.workspace_id}),
        {TTL:3600,timeout:7000,vapidDetails:{subject:process.env.VAPID_SUBJECT!,publicKey,privateKey:process.env.VAPID_PRIVATE_KEY!}});
    } catch(error) {
      const code=(error as {statusCode?:number}).statusCode;
      expired=code===404||code===410;
      status=expired||item.attempts>=4?"failed":"pending";
    }
    await transaction(async q=>{
      if(expired) await q("DELETE FROM subscriptions WHERE endpoint=$1",[item.endpoint]);
      else await q("UPDATE deliveries SET status=$1, attempts=attempts+$2, retry_at=now()+interval '15 minutes' WHERE workspace_id=$3 AND notice=$4 AND endpoint=$5",
        [status,quiet?0:1,item.workspace_id,item.notice,item.endpoint]);
    });
  }));
  return pending.length;
}
export async function runFollowups() {
  const list=await transaction(async q=>(await q<{id:string;owner:string}>(`SELECT w.id,w.owner FROM workspaces w
    WHERE NOT EXISTS (SELECT 1 FROM guided_visits g WHERE w.owner IN (g.owner,g.sender,g.reviewer))`)).rows);
  let notices=0;
  for(const row of list) {
    notices+=await transaction(async q=>{
      const c=await context(q,{id:row.owner,email:null,name:"",settings:{}},row.id,true);
      return generateFollowups(q,c);
    });
  }
  return {notices,pushAttempts:await deliver()};
}

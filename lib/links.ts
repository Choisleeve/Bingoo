import type { Query } from "./db";
import type { User } from "./auth";
import { feedbackFollowups } from "./collaboration";
import { generateFollowups } from "./notifications";
import { context, get, manager, recordProgress, touch, update, type Context } from "./workspace";
import { hash, requireValue, token } from "./security";
import { progress, type Entry, type Space } from "./model";

type Link={hash:string;workspace_id:string;kind:"invite"|"guest";target:string|null;email:string|null;role:Space["role"]|null;expires_at:string;revoked:boolean};
async function resolveLink(q:Query,secret:string,kind:Link["kind"],lock=false) {
  const {rows:[row]}=await q<Link>("SELECT * FROM links WHERE hash=$1 AND kind=$2 AND NOT revoked AND expires_at>now()"+(lock?" FOR UPDATE":""),[hash(secret),kind]);
  return requireValue(row,"linkExpired",404);
}
export async function issueLink(q:Query,c:Context,input:{kind:Link["kind"];target?:string|null;email?:string;role?:"lead"|"member";days:number}) {
  if(input.kind==="guest") {
    const task=get(c,requireValue(input.target),"task") as Entry<"task">;
    const project=task.project_id?get(c,task.project_id,"project") as Entry<"project">:null;
    requireValue(![task.data.sharing?.mode,project?.data.sharing?.mode].some(mode=>mode==="team"||mode==="status"),"forbidden",403);
    manager(c,task.project_id);
  } else {
    requireValue(c.space.role==="admin"&&!c.space.personal,"forbidden",403);
    requireValue(input.email,"invalid");
    if(input.target) {
      const person=get(c,input.target,"person") as Entry<"person">;
      requireValue(!person.data.user&&(!person.data.email||person.data.email===input.email),"forbidden",403);
    }
  }
  const secret=token();
  await q("INSERT INTO links(hash,workspace_id,kind,target,email,role,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7)",
    [hash(secret),c.space.id,input.kind,input.target??null,input.email??null,input.role??null,new Date(Date.now()+input.days*86400000)]);
  return {token:secret,id:hash(secret)};
}
export async function invite(q:Query,user:User,secret:string) {
  const link=await resolveLink(q,secret,"invite");
  requireValue(user.email&&user.email===link.email,"inviteIdentity",403);
  await q("SELECT id FROM workspaces WHERE id=$1 FOR UPDATE",[link.workspace_id]);
  await resolveLink(q,secret,"invite",true);
  await q("INSERT INTO memberships VALUES($1,$2,$3) ON CONFLICT DO NOTHING",[link.workspace_id,user.id,link.role??"member"]);
  if(link.target) {
    const c=await context(q,user,link.workspace_id);
    const person=get(c,link.target,"person") as Entry<"person">;
    requireValue(!person.data.user||person.data.user===user.id,"forbidden",403);
    await update(q,c,person,{...person.data,user:user.id},"invite");
    await touch(q,c);
  }
  await q("UPDATE links SET revoked=true WHERE hash=$1",[link.hash]);
  return link.workspace_id;
}
export async function listLinks(q:Query,c:Context) {
  if(c.space.role==="member") return [];
  return (await q<Link>("SELECT hash,kind,target,email,expires_at,revoked FROM links WHERE workspace_id=$1 ORDER BY expires_at DESC",[c.space.id])).rows
    .filter(link=>link.kind==="invite"?c.space.role==="admin":c.rows.some(row=>row.id===link.target&&canRevoke(c,row)));
}
function canRevoke(c:Context,row:Entry) {
  try {manager(c,row.project_id);return true;} catch {return false;}
}
export async function revoke(q:Query,c:Context,id:string) {
  requireValue((await listLinks(q,c)).some(link=>link.hash===id),"forbidden",403);
  await q("UPDATE links SET revoked=true WHERE workspace_id=$1 AND hash=$2",[c.space.id,id]);
}
export async function guestTask(q:Query,secret:string) {
  const link=await resolveLink(q,secret,"guest");
  const {rows:[task]}=await q<{title:string;city:string}>(`SELECT data->>'title' AS title,data->>'city' AS city FROM records WHERE workspace_id=$1 AND id=$2 AND kind='task' AND COALESCE(data->'sharing'->>'mode','full') NOT IN ('team','status')
       AND NOT EXISTS (SELECT 1 FROM records p WHERE p.workspace_id=$1 AND p.id=records.project_id AND p.data->'sharing'->>'mode' IN ('team','status'))`,[link.workspace_id,link.target]);
  return requireValue(task,"linkExpired",404);
}
export async function guestSubmit(q:Query,secret:string,requestId:string,input:unknown) {
  const data=progress.parse(input);
  if(process.env.DATABASE_URL) await q("SELECT pg_advisory_xact_lock(81126703)");
  const link=await resolveLink(q,secret,"guest");
  const payload=hash(JSON.stringify(data));
  const {rows:[space]}=await q<{owner:string}>("SELECT owner FROM workspaces WHERE id=$1 FOR UPDATE",[link.workspace_id]);
  await resolveLink(q,secret,"guest",true);
  const {rows:[previous]}=await q<{payload:string;result:{ok:boolean}}>("SELECT payload,result FROM guest_updates WHERE hash=$1 AND request_id=$2",[link.hash,requestId]);
  if(previous) {requireValue(previous.payload===payload,"duplicate",409); return previous.result;}
  const c=await context(q,{id:space.owner,name:"",email:null,settings:{}},link.workspace_id);
  const task=get(c,requireValue(link.target),"task") as Entry<"task">;
  const project=task.project_id?get(c,task.project_id,"project") as Entry<"project">:null;
  requireValue(![task.data.sharing?.mode,project?.data.sharing?.mode].some(mode=>mode==="team"||mode==="status"),"forbidden",403);
  await recordProgress(q,c,task,data,"guest");
  await feedbackFollowups(q,c,task.id,data.note||data.blocker);
  await generateFollowups(q,c);
  const result={ok:true};
  await q("INSERT INTO guest_updates VALUES($1,$2,$3,$4)",[link.hash,requestId,payload,JSON.stringify(result)]);
  return result;
}

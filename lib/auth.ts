import type {CityWork} from "./city-work";
import { transaction, type Query } from "./db";
import { hash, Problem, token } from "./security";
export const SESSION = "cb_session";
export const SESSION_TTL = 60*60*24*14;
export type Settings = {locale?:string; theme?:string; quietStart?:string; quietEnd?:string; push?:boolean; follow?:boolean; privateAvailability?:boolean; cityWork?:CityWork; cityWorkRev?:number};
export type User = {id:string; email:string|null; name:string; settings:Settings; zhihu?:boolean;emailVerified?:boolean};
export async function createUser(q: Query, name: string, email?: string, password?: string) {
  const {rows:[user]} = await q<User>(
    "INSERT INTO users(name,email,password) VALUES($1,$2,$3) RETURNING id,name,email,settings",
    [name,email?.trim().toLowerCase() ?? null,password ?? null]);
  const {rows:[space]} = await q<{id:string}>(
    "INSERT INTO workspaces(owner,name,personal) VALUES($1,$2,true) RETURNING id",[user.id,name]);
  await q("INSERT INTO memberships VALUES($1,$2,'admin')",[space.id,user.id]);
  return user;
}
const guidedPrefix="demo_";
export async function openSession(q: Query,user: User,guided=false) {
  const secret = (guided?guidedPrefix:"")+token();
  const ttl=guided?8*3600:SESSION_TTL;
  await q("INSERT INTO sessions VALUES($1,$2,$3)",[hash(secret),user.id,new Date(Date.now()+ttl*1000)]);
  return secret;
}
export async function userForSession(secret?: string,guided=false) {
  if (!secret||secret.startsWith(guidedPrefix)!==guided) return null;
  return transaction(async q => {
    const {rows:[user]} = await q<User>(
      `SELECT u.id,u.name,u.email,u.settings,u.email_verified_at IS NOT NULL AS "emailVerified", EXISTS(SELECT 1 FROM external_identities i WHERE i.user_id=u.id AND i.provider='zhihu') AS zhihu
       FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=$1 AND s.expires_at>now()`,[hash(secret)]);
    return user ?? null;
  });
}
export function signedIn(user: User | null) {
  if (!user) throw new Problem("signInRequired",401);
  return user;
}
export const cookieOptions = {httpOnly:true,sameSite:"lax" as const,path:"/",secure:process.env.APP_ORIGIN?.startsWith("https:") ?? Boolean(process.env.VERCEL)};

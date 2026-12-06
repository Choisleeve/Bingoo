import { NextRequest,NextResponse } from "next/server";
import { parse, isLosslessNumber } from "lossless-json";
import { z } from "zod";
import { createUser, openSession, SESSION, SESSION_TTL, cookieOptions, type User } from "./auth";
import { transaction } from "./db";
import { emailRequired } from "./email";
import { hash, requireValue, safeEqual, token } from "./security";

const COOKIE="__Host-cb_zhihu_state";
const cookiesOptions={...cookieOptions,secure:true,maxAge:600};
const base="https://openapi.zhihu.com";
function config() {
  const appId=process.env.ZHIHU_OAUTH_APP_ID, appKey=process.env.ZHIHU_OAUTH_APP_KEY, redirect=process.env.ZHIHU_OAUTH_REDIRECT_URI;
  if(process.env.ZHIHU_OAUTH_STATE_VERIFIED!=="true"||!appId||!appKey||!redirect) return null;
  let url:URL;
  try {url=new URL(redirect);} catch {return null;}
  if(url.protocol!=="https:"||url.pathname!=="/api/oauth/callback"||url.username||url.password||url.origin!==process.env.APP_ORIGIN) return null;
  return {appId,appKey,redirect,origin:url.origin};
}
export const oauthReady=()=>Boolean(config());
const decode=z.object({state:z.string(),session:z.string(),mode:z.enum(["login","bind"])});
export async function oauth(req:NextRequest,route:string,user:User|null) {
  const settings=config();
  const origin=settings?.origin||process.env.APP_ORIGIN||req.nextUrl.origin;
  const home=(error?:string)=>new URL((user?"/profile":"/")+(error?"?oauth="+error:""),origin);
  const response=(url:URL)=> {
    const out=NextResponse.redirect(url);
    out.headers.set("Cache-Control","private, no-store");
    return out;
  };
  if(!settings||req.method!=="GET"||(user?.email&&emailRequired()&&!user.emailVerified)) return response(home("oauthUnavailable"));
  const cookie=req.cookies.get(SESSION)?.value??"";
  if(route==="oauth/start") {
    const mode=req.nextUrl.searchParams.get("mode")==="bind" ? "bind" : "login";
    if((mode==="bind")!==Boolean(user)) return response(home("oauthFailed"));
    const state=token();
    const start=new URL(base+"/authorize");
    start.search=new URLSearchParams({app_id:settings.appId,redirect_uri:settings.redirect,response_type:"code",state}).toString();
    const res=response(start);
    res.cookies.set(COOKIE,JSON.stringify({state,session:hash(cookie),mode}),cookiesOptions);
    return res;
  }
  if(route!=="oauth/callback") return response(home("oauthFailed"));
  const finish=(error?:string)=> {
    const res=response(home(error));
    res.cookies.set(COOKIE,"",{...cookiesOptions,maxAge:0});
    return res;
  };
  try {
    const state=decode.parse(JSON.parse(req.cookies.get(COOKIE)?.value??"null"));
    const providerState=req.nextUrl.searchParams.get("state")??"";
    const code=req.nextUrl.searchParams.get("authorization_code")??req.nextUrl.searchParams.get("code");
    requireValue(safeEqual(providerState,state.state)&&safeEqual(hash(cookie),state.session)&&Boolean(user)===(state.mode==="bind"),"oauthFailed");
    requireValue(code&&code.length<2048&&!req.nextUrl.searchParams.has("error"),"oauthFailed");
    const tokenReply=await fetch(base+"/access_token",{method:"POST",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12_000),
      body:new URLSearchParams({app_id:settings.appId,app_key:settings.appKey,grant_type:"authorization_code",redirect_uri:settings.redirect,code:code!})});
    const auth=await tokenReply.json();
    requireValue(tokenReply.ok&&(auth.code===undefined||auth.code===20000||auth.code===0)&&typeof auth.access_token==="string"&&auth.access_token.length>0,"oauthFailed");
    const profile=await fetch(base+"/user",{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12_000),headers:{Authorization:"Bearer "+auth.access_token}});
    const decoded=parse(await profile.text()) as {code?:unknown;data?:{uid?:unknown;fullname?:unknown};uid?:unknown;fullname?:unknown};
    const uid=decoded?.uid??decoded?.data?.uid;
    const subject=isLosslessNumber(uid)?uid.value:typeof uid==="string"?uid:"";
    requireValue(profile.ok&&[undefined,"20000","0"].includes(decoded?.code===undefined?undefined:String(decoded.code))&&/^[1-9]\d{0,19}$/.test(subject),"oauthFailed");
    const session=await transaction(async q=>{
      await q("SELECT pg_advisory_xact_lock(81126702)");
      const {rows:[record]}=await q<User>("SELECT u.id,u.name,u.email,u.settings FROM users u JOIN external_identities i ON i.user_id=u.id WHERE i.provider='zhihu' AND i.subject=$1",[subject]);
      if(user) {
        requireValue(!record||record.id===user.id,"oauthFailed");
        const linked=await q("SELECT 1 FROM external_identities WHERE provider='zhihu' AND user_id=$1 AND subject<>$2",[user.id,subject]);
        requireValue(!linked.rows.length,"oauthFailed");
        if(!record) await q("INSERT INTO external_identities VALUES('zhihu',$1,$2)",[subject,user.id]);
        return null;
      }
      if(record) return openSession(q,record);
      const name=decoded.fullname??decoded.data?.fullname;
      const account=await createUser(q,typeof name==="string"&&name.trim()?name.trim().slice(0,160):"知乎用户");
      await q("INSERT INTO external_identities VALUES('zhihu',$1,$2)",[subject,account.id]);
      return openSession(q,account);
    });
    const res=finish();
    if(session) res.cookies.set(SESSION,session,{...cookieOptions,maxAge:SESSION_TTL});
    return res;
  } catch { return finish("oauthFailed"); }
}

import { transaction } from "./db";
import type { User } from "./auth";
import { hash, Problem, requireValue, token } from "./security";

export function emailRequired() {
  if(process.env.COBOARDER_REQUIRE_EMAIL==="0")return false;
  if(process.env.RAILWAY_ENVIRONMENT_NAME==="test"&&process.env.COBOARDER_TEST_SKIP_EMAIL_VERIFICATION==="1")return false;
  return process.env.APP_ORIGIN?.startsWith("https://")===true||process.env.COBOARDER_REQUIRE_EMAIL==="1";
}
export async function sendVerification(user:User,session:string,locale="zh-CN") {
  const apiKey=process.env.RESEND_API_KEY, from=process.env.EMAIL_FROM, origin=process.env.APP_ORIGIN;
  requireValue(apiKey&&from&&origin?.startsWith("https://")&&user.email,"emailUnavailable",503);
  if(user.emailVerified)return;
  const secret=token(),digest=hash(secret),sessionHash=hash(session);
  await transaction(q=>q("INSERT INTO email_verifications VALUES($1,$2,$3,now()+interval '30 minutes')",[digest,user.id,sessionHash]));
  const link=new URL("/",origin);
  link.hash="verify="+secret;
  const message=locale==="en"?["Verify your Bingoo email","Open this link in the browser where you signed in. It expires in 30 minutes."]:
    locale==="zh-HK"?["驗證 Bingoo 電郵","請在已登入的瀏覽器開啟連結，連結將於 30 分鐘後失效。"]:
      ["验证 Bingoo 邮箱","请在已登录的浏览器打开链接，链接将在 30 分钟后失效。"];
  try {
    const response=await fetch("https://api.resend.com/emails",{method:"POST",redirect:"error",signal:AbortSignal.timeout(12000),
      headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json"},
      body:JSON.stringify({from,to:[user.email],subject:message[0],text:message[1]+"\n\n"+link.href})});
    if(!response.ok||!(await response.json()).id) throw new Error("delivery");
  } catch {
    await transaction(q=>q("DELETE FROM email_verifications WHERE hash=$1",[digest]));
    throw new Problem("emailUnavailable",503);
  }
}
export async function confirmEmail(user:User,session:string,secret:string) {
  await transaction(async q=>{
    const verification=await q(
      "DELETE FROM email_verifications WHERE hash=$1 AND user_id=$2 AND session_hash=$3 AND expires_at>now() RETURNING user_id",
      [hash(secret),user.id,hash(session)]);
    requireValue(verification.rows.length>0,"linkExpired",404);
    await q("UPDATE users SET email_verified_at=COALESCE(email_verified_at,now()) WHERE id=$1",[user.id]);
    await q("DELETE FROM email_verifications WHERE user_id=$1",[user.id]);
  });
}

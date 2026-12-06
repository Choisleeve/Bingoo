import { randomBytes } from "node:crypto";
import { mkdir,readFile,writeFile } from "node:fs/promises";
const host=process.env.APP_ORIGIN??"http://127.0.0.1:4317";
if(process.env.COBOARDER_ENABLE_DEMO_SEED!=="1") throw new Error("Set COBOARDER_ENABLE_DEMO_SEED=1 for an authorized deployment.");
const id=randomBytes(5).toString("hex");
const localFixture=[
 {name:"Bingoo 演示协调负责人",email:`coborder-lead-${id}@example.test`,password:randomBytes(20).toString("base64url"),cookie:""},
 {name:"Bingoo 演示香港协作者",email:`coborder-hk-${id}@example.test`,password:randomBytes(20).toString("base64url"),cookie:""}
];
const publicRelease=new URL(host).protocol==="https:";
const accountFile=process.env.COBOARDER_DEMO_ACCOUNTS_FILE;
if(publicRelease&&!accountFile)throw new Error("HTTPS demo seeding requires two already verified accounts in COBOARDER_DEMO_ACCOUNTS_FILE.");
const users=accountFile?(JSON.parse(await readFile(accountFile,"utf8")).accounts??[]).map(account=>({...account,cookie:""})):localFixture;
if(users.length!==2||!users.every(user=>typeof user.email==="string"&&typeof user.password==="string")||
  users[0].email.toLowerCase()===users[1].email.toLowerCase())throw new Error("Provide two distinct demo accounts.");
async function act(user,path,data) {
 const request=await fetch(host+"/api/"+path,{headers:{cookie:user.cookie,...(data?{origin:host,"Content-Type":"application/json"}:{})},...(data?{method:"POST",body:JSON.stringify(data)}:{})});
 const state=await request.json();
 if(!request.ok) throw new Error(path+" "+request.status+" "+state.error);
 const cookie=request.headers.get("set-cookie");
 if(cookie)user.cookie=cookie.split(";")[0];
 return state;
}
const [lead, collaborator]=users;
for(const user of users) {
 const logged=await act(user,accountFile?"login":"register",accountFile?{email:user.email,password:user.password}:{name:user.name,email:user.email,password:user.password});
 user.name=logged.user.name;
 if(publicRelease) {
   const session=await act(user,"session");
   if(!session.user?.emailVerified)throw new Error("Complete verification in both mailboxes before demo seeding.");
 }
}
const existing=process.env.COBOARDER_DEMO_WORKSPACE_ID;
const space=existing?{id:existing}:await act(lead,"spaces",{demo:true,locale:"zh-CN"});
const workspace="workspace/"+space.id;
const state=await act(lead,workspace);
if(!state.space.demo)throw new Error("Demo seeding expects a fictional workspace.");
const collaboratorId=(await act(collaborator,"session")).user.id;
const reviewer=state.rows.find(row=>row.kind==="person"&&row.data.city==="HK");
if(!state.members.some(member=>member.id===collaboratorId)) {
 const invitation=await act(lead,workspace+"/link",{kind:"invite",role:"member",email:collaborator.email,target:reviewer.id,days:2});
 await act(collaborator,"invite",{token:invitation.token});
}
const confirmed=await act(collaborator,workspace);
if(!confirmed.rows.some(row=>row.id===reviewer.id&&row.data.user===collaboratorId))throw new Error("The second account did not claim the fictional reviewer.");
if(accountFile) {
 console.log("Demo workspace verified: "+space.id);
 process.exit(0);
}
await mkdir(".coborder",{recursive:true});
const file=".coborder/demo-"+id+".json";
await writeFile(file,JSON.stringify({origin:host,workspace:space.id,accounts:users.map(({name,email,password})=>({name,email,password}))},null,2)+"\n",{mode:0o600,flag:"wx"});
console.log("Demo login details saved in "+file);

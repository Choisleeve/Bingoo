import { calendarPlanSchema, type CalendarMove } from "./agent-contract";
import { verifyCalendarMoves } from "./agent-location";
import type { Query } from "./db";
import { ofKind, type Entry } from "./model";
import { requireValue } from "./security";
import { audit, canSee, get, insert, touch, update, workspaceNow, type Context } from "./workspace";

export const isCalendarPlan=(row:Entry):row is Entry<"proposal">=>row.kind==="proposal"&&(row.data as Record<string,unknown>).planKind==="calendarBatch";

export async function createCalendarDraft(q:Query,c:Context,moves:CalendarMove[],existing?:Entry<"proposal">) {
  const state=await verifyCalendarMoves(q,c,moves);
  if(existing)requireValue(isCalendarPlan(existing)&&existing.owner===c.user.id&&existing.data.status==="draft","invalid");
  const data=calendarPlanSchema.parse({planKind:"calendarBatch",target:moves[0].id,expectedVersion:moves[0].version,
    moves,requiredUsers:state.reviewers,approvals:[],status:"draft",origin:"ai"});
  const row=existing?await update(q,c,existing,data,"agent",null,"private"):
    await insert(q,c,"proposal",data,{source:"agent",visibility:"private"});
  await touch(q,c);
  return row;
}

export async function decideCalendarPlan(q:Query,c:Context,id:string,version:number,action:"submit"|"approve"|"reject"|"apply"|"revert"){
  const plan=get(c,id,"proposal") as Entry<"proposal">;
  const data=calendarPlanSchema.parse(plan.data);
  requireValue(plan.version===version,"stale",409);
  const owner=plan.owner===c.user.id;
  const canReview=data.requiredUsers.includes(c.user.id);
  const authorMember=requireValue(c.members.find(member=>member.id===plan.owner),"forbidden",403);
  const author:Context=owner?c:{...c,user:{...c.user,id:plan.owner},space:{...c.space,role:authorMember.role}};
  if(action==="submit"){
    requireValue(owner&&data.status==="draft","forbidden",403);
    const checked=await verifyCalendarMoves(q,c,data.moves);
    for (const member of c.members.filter(member=>checked.reviewers.includes(member.id))){
      const viewer={...c,user:{...c.user,id:member.id},space:{...c.space,role:member.role}};
      requireValue(checked.rows.every(row=>canSee(viewer,row)),"reviewerAccess",409);
    }
    await update(q,c,plan,{...data,status:checked.reviewers.length?"awaiting":"ready",requiredUsers:checked.reviewers},"agent",null,"shared");
    for(const reviewer of checked.reviewers){
      await insert(q,c,"notification",{category:"decision",target:id,read:false},{owner:reviewer,source:"agent",visibility:"private"});
    }
  }else if(action==="approve"){
    requireValue(canReview&&data.status==="awaiting"&&!data.approvals.some(item=>item.user===c.user.id),"forbidden",403);
    const events=ofKind(c.rows,"event");
    requireValue(data.moves.every(move=>events.some(row=>row.id===move.id&&row.version===move.version)),"planStale",409);
    const approvals=[...data.approvals,{user:c.user.id,at:new Date(workspaceNow(c)).toISOString()}];
    await update(q,c,plan,{...data,approvals,status:approvals.length===data.requiredUsers.length?"ready":"awaiting"},"member");
  }else if(action==="reject"){
    requireValue((owner||canReview)&&["awaiting","ready"].includes(data.status),"forbidden",403);
    await update(q,c,plan,{...data,status:"rejected"},"member");
  }else{
    requireValue(owner&&((action==="apply"&&data.status==="ready")||(action==="revert"&&data.status==="applied")),"approvalRequired",409);
    const moves=action==="apply"?data.moves:data.moves.map(move=>({
      ...move,version:data.appliedVersions?.[move.id]??0,before:move.start,beforeEnd:move.end,
      start:new Date(move.before).toISOString(),end:new Date(move.beforeEnd).toISOString(),
    }));
    const checked=await verifyCalendarMoves(q,author,moves);
    const reviewers=checked.reviewers;
    requireValue(reviewers.length===data.requiredUsers.length&&reviewers.every(id=>data.requiredUsers.includes(id)),"planStale",409);
    const versions:Record<string,number>={};
    for(const [index,row] of checked.rows.entries()){
      const move=moves[index];
      const next=await update(q,c,row,{...row.data,start:move.start,end:move.end},"agent");
      versions[row.id]=next.version;
      await audit(q,c,action==="apply"?"calendarPlanApplied":"calendarPlanReverted",next,row);
    }
    await update(q,c,plan,{...data,status:action==="apply"?"applied":"reverted",appliedVersions:versions},"member");
  }
  await touch(q,c);
}

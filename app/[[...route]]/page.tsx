import { notFound } from "next/navigation";
import { Bingoo,GuestApp,GuidedBingoo } from "@/components/app";
import { guidedEnabled } from "@/lib/guided-experience";
import { guestServiceOrigin } from "@/lib/guest-service";
export default async function Page({params,searchParams}:{params:Promise<{route?:string[]}>;searchParams:Promise<{notice?:string;workspace?:string;oauth?:string;section?:string;target?:string;explore?:string}>}) {
  const {route=[]}=await params;
  const query=await searchParams;
  const oauthError=["oauthFailed","oauthUnavailable"].includes(query.oauth??"")?query.oauth:undefined;
  const guestAvailable=guidedEnabled()||Boolean(guestServiceOrigin());
  const guestHref=guestAvailable?"/guest-login":undefined;
  if(!route.length)return <Bingoo page="calendar" oauthError={oauthError} guestHref={guestHref}/>;
  const [page,token]=route;
  if(page==="guest-login"&&route.length===1){
    if(guestAvailable)return <GuidedBingoo page="calendar" free guestEntrance/>;
  }
  if(page==="experience"&&guestAvailable&&route.length<=2) {
    if(!token||["explore","projects","plans","inbox","profile"].includes(token)){
      const destination=token==="projects"||token==="plans"||token==="inbox"||token==="profile"?token:"calendar";
      return <GuidedBingoo page={destination} free={token==="explore"||query.explore==="1"} section={query.section} target={query.target} resumeExisting={Boolean(query.workspace)}/>;
    }
  }
  if(route.length===2&&/^[\w-]{43}$/.test(token)){
    if(page==="guest")return <GuestApp token={token}/>;
    if(page==="invite")return <Bingoo page="calendar" invite={token}/>;
  }
  if(route.length===1&&(page==="plans"||page==="inbox"||page==="projects"||page==="profile"))return <Bingoo page={page} notice={query.notice} section={query.section} target={query.target} oauthError={oauthError} guestHref={guestHref}/>;
  notFound();
}

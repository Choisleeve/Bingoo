import { api } from "./client";

export function withPushDeadline<T>(operation:Promise<T>,timeout=20_000):Promise<T> {
  let timer:ReturnType<typeof setTimeout>;
  const deadline=new Promise<never>((_,reject)=>{
    timer=setTimeout(()=>reject(new Error("pushUnavailable")),timeout);
  });
  return Promise.race([operation,deadline]).finally(()=>clearTimeout(timer));
}

function supported() {
  return "serviceWorker" in navigator&&"PushManager" in window&&"Notification" in window;
}

export async function hasPushSubscription() {
  if(!supported())return false;
  const registration=await navigator.serviceWorker.getRegistration();
  return Boolean(await registration?.pushManager?.getSubscription());
}

export async function setPushSubscription(enabled:boolean,publicKey:string|null) {
  if(!supported())throw new Error("pushUnavailable");
  if(!enabled) {
    const registration=await navigator.serviceWorker.getRegistration();
    const subscription=await registration?.pushManager?.getSubscription();
    if(subscription) {
      await api("push/remove",{endpoint:subscription.endpoint});
      await subscription.unsubscribe();
    }
    return;
  }
  if(!publicKey)throw new Error("pushUnavailable");
  // Request permission before awaiting other work so Safari preserves the button's user activation.
  if(await Notification.requestPermission()!=="granted")throw new Error("pushDenied");
  const key=Uint8Array.from(atob(publicKey.replace(/-/g,"+").replace(/_/g,"/")),char=>char.charCodeAt(0));
  const subscription=await withPushDeadline((async()=>{
    await navigator.serviceWorker.register("/sw.js");
    const {pushManager}=await navigator.serviceWorker.ready;
    return await pushManager.getSubscription()??await pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
  })()).catch(error=>{
    throw new Error(error instanceof DOMException&&error.name==="NotAllowedError"?"pushDenied":"pushUnavailable");
  });
  const data=subscription.toJSON();
  await api("push",{endpoint:subscription.endpoint,keys:data.keys,expirationTime:data.expirationTime??null});
  await api("settings",{push:true});
}

const CACHE="coborder-static-v5";
const STATIC=["/icon-192.png?v=bingoo","/icon-512.png?v=bingoo","/icon-maskable.png?v=bingoo","/bingoo-logo.webp","/liu-kanshan-assistant.png","/offline.html"];
const STATIC_PATHS=new Set(STATIC.map(path=>path.split("?")[0]));
self.addEventListener("install",event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(STATIC)).then(()=>self.skipWaiting())));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith("coborder-")&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=="GET"||url.origin!==self.location.origin) return;
 if(event.request.mode==="navigate") event.respondWith(fetch(event.request).catch(()=>caches.match("/offline.html")));
 else if(STATIC_PATHS.has(url.pathname)||url.pathname.startsWith("/_next/static/")) {
  event.respondWith(caches.open(CACHE).then(async cache=>{
    const cached=await cache.match(event.request);
    if(cached) return cached;
    const response=await fetch(event.request);
    if(response.ok) await cache.put(event.request,response.clone());
    return response;
  }));
 }
});
self.addEventListener("push",event=>{
 let payload={};
 try {payload=event.data?.json()??{};} catch {}
 const text={en:"You have a Bingoo update.", "zh-HK":"Bingoo 有新動態。","zh-CN":"Bingoo 有新动态。"};
 const url=typeof payload.url==="string"&&/^\/inbox\?notice=[\da-f-]{36}&workspace=[\da-f-]{36}$/.test(payload.url)?payload.url:"/inbox";
 event.waitUntil(self.registration.showNotification("Bingoo",{body:text[payload.locale]??text["zh-CN"],icon:"/icon-192.png?v=bingoo",badge:"/icon-192.png?v=bingoo",data:{url}}));
});
self.addEventListener("notificationclick",event=>{
 event.notification.close();
 const url=new URL(event.notification.data?.url??"/inbox",self.location.origin);
 event.waitUntil(self.clients.matchAll({type:"window",includeUncontrolled:true}).then(async windows=>{
  const app=windows.find(client=>new URL(client.url).origin===url.origin);
  if(app){await app.navigate(url.href);return app.focus();}
  return self.clients.openWindow(url.href);
 }));
});

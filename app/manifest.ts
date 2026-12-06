import type {MetadataRoute} from "next";
export default function manifest():MetadataRoute.Manifest {
 return {id:"/",name:"Bingoo",short_name:"Bingoo",description:"港深跨城协同日历",lang:"zh-CN",start_url:"/",scope:"/",display:"standalone",background_color:"#f7f8fa",theme_color:"#f7f8fa",
 icons:[{src:"/icon-192.png?v=bingoo",sizes:"192x192",type:"image/png",purpose:"any"},{src:"/icon-512.png?v=bingoo",sizes:"512x512",type:"image/png",purpose:"any"},{src:"/icon-maskable.png?v=bingoo",sizes:"512x512",type:"image/png",purpose:"maskable"}]};
}

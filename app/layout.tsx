import type { Metadata, Viewport } from "next";
import { ToastProvider } from "@/components/toast";
import "./globals.css";
import "./workspace.css";
import "./approved-ui.css";
import "./phone-ui.css";
import "./feedback.css";
import "./motion.css";
import "./sandbox-preview.css";
import "./forms.css";
import "./detail-ui.css";
import "./dual-city.css";
import "./agent.css";
import "./guide.css";
export const metadata:Metadata={title:"Bingoo",description:"港深跨城协同日历 · Hong Kong–Shenzhen collaboration calendar",manifest:"/manifest.webmanifest",appleWebApp:{capable:true,title:"Bingoo",statusBarStyle:"default"},icons:{icon:"/icon-192.png?v=bingoo",apple:"/icon-192.png?v=bingoo"}};
export const viewport:Viewport={width:"device-width",initialScale:1,viewportFit:"cover",themeColor:"#f7f8fa"};
export default function RootLayout({children}:{children:React.ReactNode}){
  return <html lang="zh-CN" suppressHydrationWarning><body><ToastProvider>{children}</ToastProvider></body></html>;
}

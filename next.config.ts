import type { NextConfig } from "next";
const config: NextConfig = {
  devIndicators:false,
  output:process.env.COBOARDER_STANDALONE==="1"?"standalone":undefined,
  serverExternalPackages: ["@electric-sql/pglite", "pg", "web-push"],
  outputFileTracingIncludes: {"/*": ["./supabase/migrations/*.sql"]},
  async headers() {
    return [{source: "/:path*", headers: [
      {key:"Referrer-Policy",value:"no-referrer"},
      {key:"X-Content-Type-Options",value:"nosniff"},
      {key:"X-Frame-Options",value:"DENY"}
    ]}];
  }
};
export default config;

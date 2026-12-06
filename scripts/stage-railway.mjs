import { cp, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const staging=resolve(".coborder");
await mkdir(staging,{recursive:true});
const root=await mkdtemp(join(staging,"railway-release-"));
const web=join(root,"web"),cron=join(root,"cron");
for(const base of [web,cron]) await mkdir(join(base,"scripts"),{recursive:true});
const source=["app","components","lib","locales","public","supabase","Dockerfile",".dockerignore",
  "package.json","package-lock.json","next.config.ts","tsconfig.json","postcss.config.mjs","railway.json","scripts/cron.mjs"];
await Promise.all(source.map(file=>cp(resolve(file),join(web,file),{recursive:true})));
await cp(resolve("scripts/cron.mjs"),join(cron,"scripts/cron.mjs"));
await cp(resolve("railway-cron.json"),join(cron,"railway.json"));
await writeFile(join(cron,"Dockerfile"),"FROM node:22-bookworm-slim\nWORKDIR /app\nCOPY --chown=node:node scripts/cron.mjs ./scripts/cron.mjs\nUSER node\nCMD [\"node\", \"scripts/cron.mjs\"]\n");
console.log(JSON.stringify({web,cron}));

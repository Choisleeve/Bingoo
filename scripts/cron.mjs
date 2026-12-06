const origin=process.env.APP_ORIGIN?.replace(/\/$/,"");
const secret=process.env.CRON_SECRET;
if(!origin||!secret) {console.error("APP_ORIGIN and CRON_SECRET are required.");process.exit(2);}
try {
  const response=await fetch(origin+"/api/cron",{headers:{Authorization:"Bearer "+secret},redirect:"error",signal:AbortSignal.timeout(59_000)});
  if(!response.ok) throw new Error("HTTP "+response.status);
  console.log(await response.json());
} catch(error) {console.error(error.message);process.exit(1);}

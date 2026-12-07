type Environment = { APP_ORIGIN: string; CRON_SECRET: string };

const worker = {
  async scheduled(_controller: unknown, env: Environment) {
    const origin = new URL(env.APP_ORIGIN);
    if (origin.protocol !== "https:" || origin.username || origin.password || origin.search || origin.hash
      || origin.pathname !== "/" || !env.CRON_SECRET) throw new Error("Invalid scheduler configuration");

    const response = await fetch(origin.origin + "/api/cron", {
      headers: { Authorization: "Bearer " + env.CRON_SECRET },
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(59_000)
    });
    if (!response.ok) throw new Error("Bingoo scheduler HTTP " + response.status);
    const result = await response.json() as {
      notices?: number; pushAttempts?: number;
      agent?: { briefs?: number; progressed?: number; failures?: number };
    };
    const counts = [result.notices, result.pushAttempts, result.agent?.briefs, result.agent?.progressed, result.agent?.failures];
    if (!counts.every(value => Number.isSafeInteger(value) && value! >= 0))
      throw new Error("Invalid scheduler response");
    if (result.agent!.failures! > 0) throw new Error("Bingoo scheduler reported " + result.agent!.failures + " failed jobs");
    console.log(JSON.stringify({
      notices: result.notices, pushAttempts: result.pushAttempts, briefs: result.agent!.briefs,
      progressed: result.agent!.progressed, failures: result.agent!.failures
    }));
  }
};

export default worker;

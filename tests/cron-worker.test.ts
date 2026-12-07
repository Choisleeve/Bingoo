import assert from "node:assert/strict";
import test from "node:test";
import worker from "../deployment/cloudflare-cron/worker";

test("external scheduler authenticates only to the configured HTTPS service and reports failures", async t => {
  const env = {APP_ORIGIN:"https://bingoo.example", CRON_SECRET:"test-only"};
  const reply = {notices:0,pushAttempts:0,agent:{briefs:1,progressed:0,failures:0}};
  const call = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, env.APP_ORIGIN + "/api/cron");
    assert.equal(new Headers(init.headers).get("authorization"), "Bearer test-only");
    assert.equal(init.redirect, "manual");
    return Response.json(reply);
  });
  t.mock.method(console,"log",()=>{});
  await worker.scheduled(null,env);
  reply.agent.failures=1;
  await assert.rejects(worker.scheduled(null,env),/failed jobs/);
  call.mock.mockImplementation(async()=>new Response(null,{status:503}));
  await assert.rejects(worker.scheduled(null,env),/HTTP 503/);
  call.mock.mockImplementation(async()=>new Response(null,{status:302,headers:{Location:"https://other.example"}}));
  await assert.rejects(worker.scheduled(null,env),/HTTP 302/);
  const count=call.mock.callCount();
  await assert.rejects(worker.scheduled(null,{...env,APP_ORIGIN:"http://insecure.example"}),/configuration/);
  assert.equal(call.mock.callCount(),count);
});

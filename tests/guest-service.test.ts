import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { guestRequest } from "../lib/guest-service";

test("the guest service receives only a demo cookie and can only set that cookie", async t => {
  const site = "https://product.example", demo = "https://demo.example";
  const session = "demo_" + "a".repeat(43);
  const request = new NextRequest(site + "/api/session", {headers: {
    cookie: "cb_session=regular; cb_experience=" + session,
    authorization: "Bearer private", origin: site
  }});
  const fetch = t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    assert.equal(url, demo + "/api/session");
    const headers = new Headers(options.headers);
    assert.equal(headers.get("cookie"), "cb_experience=" + session);
    assert.equal(headers.get("authorization"), null);
    assert.equal(headers.get("origin"), demo);
    assert.equal(headers.get("x-bingoo-experience"), "1");
    const response = Response.json({user: null});
    response.headers.append("Set-Cookie", "cb_session=other; Path=/");
    response.headers.append("Set-Cookie", "cb_experience=; Max-Age=0; Path=/; HttpOnly; Secure");
    return response;
  });
  const reply = await guestRequest(request, demo, ["session"]);
  assert.deepEqual(await reply.json(), {user: null});
  assert.match(reply.headers.get("cache-control")!, /no-store/);
  assert.deepEqual(reply.headers.getSetCookie(), ["cb_experience=; Max-Age=0; Path=/; HttpOnly; Secure"]);
  for (const path of [["cron"], ["oauth", "start"], ["login"], ["workspace", "..", "session"]])
    await assert.rejects(guestRequest(request, demo, path), /missingRecord/);
  assert.equal(fetch.mock.callCount(), 1);
});

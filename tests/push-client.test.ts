import assert from "node:assert/strict";
import test from "node:test";
import { withPushDeadline } from "../components/push-client";

test("push timeout releases the UI while preserving subscription errors before deadline",async()=>{
  assert.equal(await withPushDeadline(Promise.resolve("registered"),100),"registered");
  await assert.rejects(withPushDeadline(Promise.reject(new Error("browser rejected")),100),/browser rejected/);
  await assert.rejects(withPushDeadline(new Promise(()=>{}),5),/pushUnavailable/);
});

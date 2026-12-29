import test from "node:test";
import assert from "node:assert/strict";
import { submitRegister } from "../src/api/registerRetry.js";
const busy = { response: { status: 503, data: { error: { code: "REGISTER_BUSY" } } } };
test("register retries only confirmed pre-transaction refusals", async () => {
  let attempts = 0;
  const result = await submitRegister(
    async () => {
      if (++attempts < 3) throw busy;
      return "saved";
    },
    () => true,
    async () => {},
  );
  assert.equal(result, "saved");
  assert.equal(attempts, 3);
  for (const error of [
    new Error("timeout"),
    { response: { status: 409 } },
    { response: { status: 503 } },
  ]) {
    attempts = 0;
    await assert.rejects(
      submitRegister(
        async () => {
          attempts++;
          throw error;
        },
        () => true,
        async () => {},
      ),
      (e) => e === error,
    );
    assert.equal(attempts, 1);
  }
});
test("account change or retry exhaustion ends a busy register submission", async () => {
  for (const cancel of [true, false]) {
    let active = true,
      count = 0;
    await assert.rejects(
      submitRegister(
        async () => {
          count++;
          throw busy;
        },
        () => active,
        async () => {
          active = !cancel;
        },
      ),
      (e) => e === busy,
    );
    assert.equal(count, cancel ? 1 : 6);
  }
});

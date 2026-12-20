import { test, expect } from "@jest/globals";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import vm from "node:vm";
import { sendMail, alertsEnabled } from "../services/mail.js";
const config = {
  MAIL_SECRET: "a".repeat(64),
  MAIL_RELAY_URL: "https://script.google.com/macros/s/test/exec",
};
const script = readFileSync(new URL("../mail/Code.gs", import.meta.url), "utf8");
test("signed relay rejects modifications, deduplicates and reserves recovery quota", async () => {
  const messages = [],
    cache = new Map();
  let quota = 11;
  const handler = vm.runInNewContext(script + "\ndoPost", {
    ContentService: {
      MimeType: { JSON: "json" },
      createTextOutput: (s) => ({ setMimeType: () => JSON.parse(s) }),
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => config.MAIL_SECRET }) },
    Utilities: {
      Charset: { UTF_8: "utf8" },
      computeHmacSha256Signature: (data, key) => createHmac("sha256", key).update(data).digest(),
      base64EncodeWebSafe: (b) => b.toString("base64url"),
    },
    CacheService: {
      getScriptCache: () => ({ get: (k) => cache.get(k), put: (k, v) => cache.set(k, v) }),
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    MailApp: { getRemainingDailyQuota: () => quota, sendEmail: (m) => messages.push(m) },
  });
  const call = (contents) => handler({ postData: { contents } });
  const send = async (_, options) => {
    expect(call(options.body.replace("owner", "other")).status).toBe(403);
    return { ok: true, json: () => call(options.body) };
  };
  const to = "owner@example.edu";
  const issue = (kind, id, token) => sendMail(config, send, { kind, id, to, token });
  await issue("notice", "n");
  await issue("notice", "n");
  expect(messages).toHaveLength(1);
  quota = 10;
  expect((await issue("reminder", "r")).status).toBe(429);
  await issue("reset", undefined, "b".repeat(64));
  expect(messages[1].body).toContain("/reset-password#" + "b".repeat(64));
  expect(alertsEnabled({ ...config, MAIL_TEST_TO: to })).toBe(false);
  expect(
    (await sendMail({ ...config, MAIL_TEST_TO: to }, send, { to: "another@example.edu" })).status,
  ).toBe(403);
});

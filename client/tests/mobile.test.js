import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { saveExam } from "../src/mobile.js";
test("offline exam updates omit personal fields", () => {
  const data = new Map();
  const storage = { getItem: (key) => data.get(key), setItem: (k, v) => data.set(k, v) };
  const exam = {
    code: "EC",
    date: "2027-01-12",
    start: "10:00",
    end: "12:00",
    room: "Hall",
    total: 85,
    name: "Student",
    seat: 42,
  };
  saveExam(exam, storage);
  saveExam({ ...exam, room: "Lab" }, storage);
  assert.deepEqual(JSON.parse(data.get("campus.exams")), [
    { code: "EC", date: "2027-01-12", start: "10:00", end: "12:00", room: "Lab" },
  ]);
});
test("offline navigation falls back without intercepting API requests", async () => {
  const handlers = {};
  const origin = "https://example.org";
  runInNewContext(readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"), {
    URL,
    self: { location: { origin }, addEventListener: (name, fn) => (handlers[name] = fn) },
    fetch: async () => {
      throw Error("offline");
    },
    caches: { match: (key) => key },
  });
  const check = (url, mode = "navigate", method = "GET") => {
    let response;
    handlers.fetch({ request: { url, mode, method }, respondWith: (value) => (response = value) });
    return response;
  };
  assert.equal(await check(origin + "/exams"), "/offline.html");
  assert.equal(check(origin + "/api/profile"), undefined);
  assert.equal(check("https://backend.example.org/api/profile"), undefined);
  assert.equal(check(origin + "/exams", "cors", "POST"), undefined);
});

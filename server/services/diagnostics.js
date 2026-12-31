import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { connection } from "../config/tenant.js";
import { fail, ok } from "../utils/http.js";

const counters = new WeakMap();
export function measurements() {
  const db = connection();
  if (!counters.has(db)) counters.set(db, { completed: 0, slow: 0, errors: 0 });
  return counters.get(db);
}
export function observe(req, res, next) {
  const stats = measurements();
  const started = performance.now();
  res.once("finish", () => {
    stats.completed++;
    if (res.statusCode >= 500) stats.errors++;
    if (performance.now() - started >= 1000) stats.slow++;
  });
  next();
}
export function identify(req, res, next) {
  req.requestId = randomUUID();
  res.set("X-Request-ID", req.requestId);
  next();
}
export function logRequest(tokens, req, res) {
  return JSON.stringify({
    requestId: req.requestId,
    method: req.method,
    status: res.statusCode,
    durationMs: Number(tokens["response-time"](req, res)),
  });
}
export function probes(app) {
  let ping;
  app.get("/live", (req, res) => ok(res.set("Cache-Control", "no-store"), { live: true }));
  app.get(["/health", "/ready"], async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (mongoose.connection.readyState !== 1) fail(503, "Database unavailable.");
    try {
      ping ??= mongoose.connection.db.command({ ping: 1 }, { timeoutMS: 2000 }).finally(() => {
        ping = undefined;
      });
      if ((await ping).ok !== 1) throw Error();
    } catch {
      fail(503, "Database unavailable.");
    }
    ok(res, { ready: true });
  });
}
export function backupState(timestamp) {
  if (!timestamp) return "Unknown";
  const age = Date.now() - Date.parse(timestamp);
  if (!Number.isFinite(age) || age < -300000) return "Invalid timestamp";
  return age > 36 * 3600000 ? "Older than 36 hours" : "Within 36 hours";
}

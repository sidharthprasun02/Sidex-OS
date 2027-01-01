import { AsyncLocalStorage } from "node:async_hooks";
import mongoose from "mongoose";
import { fail } from "../utils/http.js";

const scope = new AsyncLocalStorage();
export const current = () => scope.getStore();
export const connection = () => current()?.db || mongoose.connection;
export const control = (name) => mongoose.connection.db.collection("platform_" + name);
export const databaseName = (id) => "sidex_" + id;
export const modules = ["careers", "campus", "support", "lessons"];
export const enabled = (name) => !current()?.tenant.disabled.includes(name);
export const capabilities = (permissions) =>
  Object.fromEntries(Object.entries(permissions).filter(([name]) => enabled(name)));
const templates = new Map();
// Resolve model methods at call time. Documents, populate, aggregation and sessions
// all stay on the selected connection, including after an asynchronous boundary.
export function tenantModel(name, schema, collection) {
  const original = mongoose.model(name, schema, collection);
  templates.set(name, original);
  const selected = () => {
    if (current()) return connection().model(name);
    if (mongoose.connection.name?.startsWith("sidex_control_"))
      fail(503, "Institution context required.");
    return original;
  };
  return new Proxy(original, {
    get(target, key) {
      const model = selected();
      const value = Reflect.get(model, key);
      return typeof value === "function" &&
        typeof key === "string" &&
        !["prototype", "schema", "base"].includes(key)
        ? value.bind(model)
        : value;
    },
    construct(_, args) {
      return Reflect.construct(selected(), args);
    },
  });
}
const connections = new WeakMap();
export async function tenantConnection(id) {
  if (!/^[a-f0-9]{24}$/.test(id)) fail(400, "Invalid institution.");
  const root = mongoose.connection;
  if (root.name === databaseName(id)) fail(503, "Separate platform database required.");
  let cache = connections.get(root.db);
  if (!cache) {
    cache = new Map();
    connections.set(root.db, cache);
  }
  if (!cache.has(id)) {
    const promise = (async () => {
      const db = root.useDb(databaseName(id), { useCache: true, noListener: true });
      db.config = { ...db.config, autoIndex: true, autoCreate: true };
      for (const [name, model] of templates)
        if (!db.models[name]) db.model(name, model.schema, model.collection.name);
      await Promise.all([...templates.keys()].map((name) => db.model(name).init()));
      return db;
    })();
    cache.set(id, promise);
    promise.catch(() => cache.delete(id));
  }
  return cache.get(id);
}
export async function within(tenant, fn) {
  const db = await tenantConnection(tenant._id);
  return scope.run({ db, tenant }, fn);
}
export function state(t, day = new Date().toISOString().slice(0, 10)) {
  if (t.status === "suspended" || day < t.start) return "suspended";
  if (t.status === "read-only") return "read-only";
  if (t.trial && day <= t.trial) return "trial";
  if (day <= t.expiry) return "active";
  return Date.parse(day) <= Date.parse(t.expiry) + t.grace * 86400000 ? "grace" : "read-only";
}
export async function seats(role, count = 1) {
  const ctx = current();
  if (!ctx || !["student", "faculty"].includes(role)) return;
  const limit = ctx.tenant[role + "Limit"];
  if ((await ctx.db.model("User").countDocuments({ role })) + count > limit)
    fail(409, "Institution " + role + " licence limit reached.");
}
// Share only overlapping measurements, never reuse a completed quota check.
const measuring = new WeakMap();
export function storage(db) {
  if (!measuring.has(db)) {
    const pending = Promise.resolve()
      .then(() => db.stats())
      .then((stats) => {
        const { dataSize, indexSize, collections } = stats;
        if (![dataSize, indexSize, collections].every((v) => Number.isSafeInteger(v) && v >= 0))
          throw Error();
        return {
          dataBytes: dataSize,
          indexBytes: indexSize,
          collections,
          bytes: dataSize + indexSize,
        };
      })
      .catch(() =>
        fail(503, "Storage usage unavailable. Check database permissions and quota support."),
      )
      .finally(() => measuring.delete(db));
    measuring.set(db, pending);
  }
  return measuring.get(db);
}
export function tenantCollectionCount() {
  return new Set([...templates.values()].map((m) => m.collection.name)).size;
}
export async function usage(t) {
  const db = await tenantConnection(t._id);
  const stats = await storage(db.db);
  const totals = await db.model("User").aggregate([{ $group: { _id: "$role", n: { $sum: 1 } } }]);
  return {
    ...stats,
    storageWarning: stats.bytes >= t.storageMB * 1048576 * 0.8,
    accounts: totals.reduce((n, r) => n + r.n, 0),
    students: totals.find((r) => r._id === "student")?.n || 0,
    faculty: totals.find((r) => r._id === "faculty")?.n || 0,
  };
}
export const portal = (t) => "https://" + t.domain;
export function originOf(req) {
  return req.get("origin") || "https://" + req.hostname.toLowerCase();
}
// Share only an in-flight directory lookup. Do not cache completed authorisations.
const resolving = new WeakMap();
export async function resolveTenant(origin) {
  let host;
  try {
    const url = new URL(origin);
    if (url.protocol !== "https:" || url.origin !== origin || url.port) return null;
    host = url.hostname;
  } catch {
    return null;
  }
  const db = mongoose.connection.db;
  let pending = resolving.get(db);
  if (!pending) {
    pending = new Map();
    resolving.set(db, pending);
  }
  if (!pending.has(host)) {
    pending.set(
      host,
      control("institutions")
        .findOne({ $or: [{ domain: host }, { verified: host }] })
        .finally(() => pending.delete(host)),
    );
  }
  const t = await pending.get(host);
  return t ? { ...t, disabled: [...t.disabled] } : null;
}
// CORS and isolation use the same directory snapshot within one request.
const directory = new WeakMap();
export function requestTenant(req) {
  if (!directory.has(req)) directory.set(req, resolveTenant(originOf(req)));
  return directory.get(req);
}
export const isRegisterPost = (req) => req.method === "POST" && req.path === "/attendance";
export async function requireStorage(tenant) {
  const usage = await storage((await tenantConnection(tenant._id)).db);
  if (usage.bytes >= tenant.storageMB * 1048576) fail(409, "Storage limit reached.");
}
export function isolate(config) {
  return async (req, res, next) => {
    const origin = originOf(req);
    if (origin === config.PLATFORM_ORIGIN) fail(403, "Use the platform portal.");
    const tenant = await requestTenant(req);
    if (!tenant || state(tenant) === "suspended") fail(403, "Institution unavailable.");
    const area = req.path.split("/")[1]?.toLowerCase();
    if (tenant.disabled.includes(area)) fail(403, "Module unavailable.");
    if (
      !["GET", "HEAD"].includes(req.method) &&
      area !== "auth" &&
      req.path !== "/platform-support"
    ) {
      if (state(tenant) === "read-only") fail(403, "Subscription is read-only.");
      // The register route enforces quota alongside the academic read
      // after authentication and before any scheduled or register mutation.
      if (req.method !== "DELETE" && !isRegisterPost(req)) await requireStorage(tenant);
    }
    res.vary("Origin");
    return within(tenant, () => next());
  };
}

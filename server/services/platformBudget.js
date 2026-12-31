import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { control, databaseName, storage, tenantCollectionCount } from "../config/tenant.js";
import { fail } from "../utils/http.js";

export function validateBudget(config) {
  const limits = [
    config.PLATFORM_DATABASE_LIMIT,
    config.PLATFORM_COLLECTION_LIMIT,
    config.PLATFORM_STORAGE_LIMIT_MB,
  ];
  if (limits.every((v) => v === undefined)) return false;
  if (!limits.every((v) => Number.isSafeInteger(v) && v > 0))
    throw Error("Set all three platform resource limits.");
  return true;
}

// Serialise allocation checks across API processes. A crashed request leaves only
// a short-lived lease. It never grants permission to change an institution.
export async function allocate(config, tenant, commit, replace = false) {
  if (!validateBudget(config)) return commit();
  const root = mongoose.connection.db;
  const locks = control("capacity");
  const owner = randomUUID(),
    _id = "provision";
  try {
    await locks.updateOne(
      { _id, expires: { $lte: new Date() } },
      { $set: { owner, expires: new Date(Date.now() + 120000) } },
      { upsert: true },
    );
  } catch (e) {
    if (e.code === 11000) fail(409, "Another capacity check is running. Retry shortly.");
    throw e;
  }
  try {
    const existing = await control("institutions")
      .find({}, { projection: { storageMB: 1 } })
      .toArray();
    const base = await storage(root);
    let bytes = base.bytes,
      collections = base.collections;
    if (1 + existing.length + (replace ? 0 : 1) > config.PLATFORM_DATABASE_LIMIT)
      fail(409, "Managed database budget exhausted.");
    for (const item of existing) {
      const stats = await storage(root.client.db(databaseName(item._id)));
      collections += Math.max(stats.collections, tenantCollectionCount());
      const reserved = replace && item._id === tenant._id ? tenant.storageMB : item.storageMB;
      if (!Number.isSafeInteger(reserved) || reserved < 1)
        fail(503, "Institution allocation unavailable.");
      bytes += Math.max(stats.bytes, reserved * 1048576);
    }
    if (!replace) {
      collections += tenantCollectionCount();
      bytes += tenant.storageMB * 1048576;
    }
    if (collections > config.PLATFORM_COLLECTION_LIMIT)
      fail(409, "Managed collection budget exhausted.");
    if (bytes > config.PLATFORM_STORAGE_LIMIT_MB * 1048576)
      fail(409, "Managed storage budget exhausted.");
    if (!(await locks.findOne({ _id, owner, expires: { $gt: new Date() } })))
      fail(409, "Capacity check expired.");
    return await commit();
  } finally {
    await locks.deleteOne({ _id, owner });
  }
}

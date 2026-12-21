import { restoreInstitution, verifySource } from "./archive.js";
import { registration, institution } from "../routes/platform.js";
import { databaseName } from "../config/tenant.js";
export async function migrate({
  source,
  platform,
  file,
  key,
  config,
  definition,
  id,
  mode = "dry-run",
}) {
  if (
    !["dry-run", "apply", "rollback"].includes(mode) ||
    !/^sidex_control_[a-z0-9_]+$/.test(platform.databaseName) ||
    !/^[a-f0-9]{24}$/.test(id) ||
    source.databaseName === platform.databaseName ||
    source.databaseName === databaseName(id)
  )
    throw Error("Invalid migration settings");
  const org = institution(config, registration.parse(definition), id);
  const catalog = platform.collection("platform_institutions");
  const previous = await catalog.findOne({ $or: [{ _id: id }, { domain: org.domain }] });
  if (previous && (!previous.migration || previous._id !== id || previous.domain !== org.domain))
    throw Error("Institution or domain already exists");
  if (mode === "rollback") {
    if (!previous) throw Error("Missing migration");
    if (!previous.rolledBack || previous.status !== "suspended") {
      await catalog.updateOne(
        { _id: id },
        { $set: { status: "suspended", rolledBack: true }, $inc: { revision: 1 } },
      );
      await platform
        .collection("platform_events")
        .insertOne({
          actor: "Migration operator",
          action: "Suspended import for rollback",
          institution: id,
          createdAt: new Date(),
        });
    }
    return { mode, retained: true };
  }
  if (previous) return { mode, alreadyRegistered: true, counts: previous.migration };
  const counts = await verifySource(source, file, key);
  if (!(await source.collection("erp_users").findOne({ role: "super_admin", active: true })))
    throw Error("No active campus administrator");
  for (const [from, field, to] of [
    ["erp_enrollment", "student", "erp_users"],
    ["erp_course", "program", "erp_program"],
    ["erp_mark", "course", "erp_course"],
    ["erp_attendance", "course", "erp_course"],
  ]) {
    if (!counts[from]) continue;
    const broken = await source
      .collection(from)
      .aggregate([
        { $lookup: { from: to, localField: field, foreignField: "_id", as: "joined" } },
        { $match: { "joined.0": { $exists: false } } },
        { $limit: 1 },
      ])
      .hasNext();
    if (broken) throw Error("Unresolved campus reference");
  }
  const target = platform.client.db(databaseName(id));
  if (await target.listCollections({}, { nameOnly: true }).hasNext())
    throw Error("Target occupied. Review staging before retrying.");
  if (mode === "dry-run") return { mode, counts };
  const restored = await restoreInstitution(target, file, key);
  if (JSON.stringify(counts) !== JSON.stringify(restored.counts))
    throw Error("Restored counts differ");
  await verifySource(source, file, key);
  await catalog.insertOne({ ...org, status: "suspended", migration: counts });
  await platform.collection("platform_events").insertOne({
    actor: "Migration operator",
    action: "Imported suspended institution",
    institution: id,
    createdAt: new Date(),
  });
  return { mode, counts, restored: restored.counts, status: "suspended" };
}

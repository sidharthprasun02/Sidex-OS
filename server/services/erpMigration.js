import { Enrollment, numberFor } from "../models/Academic.js";
import { mutate } from "./registrar.js";
import { fail } from "../utils/http.js";
// Call only inside the intended institution context. Report opaque row IDs only.
export async function reviewNumbers({ apply = false } = {}) {
  async function scan(session) {
    const students = new Map(),
      numbers = new Map(),
      review = [],
      updates = [];
    for await (const row of Enrollment.find().select("student erpNumber").lean().cursor()) {
      const key = String(row.student),
        id = String(row._id);
      if (!row.student) {
        review.push({ id, reason: "Missing student" });
        continue;
      }
      const number = row.erpNumber ?? numberFor(row.student);
      if (students.has(key))
        review.push({ id, other: students.get(key), reason: "Duplicate student" });
      if (numbers.has(number))
        review.push({ id, other: numbers.get(number), reason: "Duplicate number" });
      if (!/^SID-([A-F0-9]{6}-){3}[A-F0-9]{6}$/.test(number))
        review.push({ id, reason: "Unknown format" });
      students.set(key, id);
      numbers.set(number, id);
      if (row.erpNumber === undefined)
        updates.push({
          updateOne: {
            filter: { _id: row._id, student: row.student, erpNumber: { $exists: false } },
            update: { $set: { erpNumber: number } },
          },
        });
    }
    if (apply && review.length) fail(409, "Resolve identity conflicts before migration.");
    if (apply && updates.length) {
      const result = await Enrollment.collection.bulkWrite(updates, { session });
      if (result.modifiedCount !== updates.length) fail(409, "Roster changed. Review again.");
    }
    return { review, missing: updates.length, saved: apply ? updates.length : 0 };
  }
  return apply ? mutate(scan) : scan();
}

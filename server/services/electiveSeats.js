import { Registration, Elective } from "../models/Registry.js";
import { Course } from "../models/Academic.js";
import { fail } from "../utils/http.js";

export const seatFilter = (ids) => ({
  status: { $in: ["Submitted", "Approved"] },
  $or: [
    { allocatedElective: { $in: ids } },
    { allocatedElective: null, "snapshot.elective._id": { $in: ids } },
  ],
});
export async function equivalent(row, source, dest) {
  if (!row.elective) return null;
  if (!row.term) fail(409, "Verify the elective term before transfer.");
  const term = row.term;
  const original = await Elective.findOne({
    _id: row.elective,
    program: source.program,
    semester: source.semester,
    term,
    batch: source.batch,
    sections: source.section,
  });
  const registration = await Registration.findOne({
    student: row.student,
    term,
    semester: source.semester,
    ...seatFilter([row.elective]),
    status: "Approved",
  });
  if (!original || !registration) fail(409, "An approved elective registration is required.");
  const offered = await Elective.findOne({
    program: dest.program,
    semester: dest.semester,
    term,
    batch: dest.batch,
    sections: dest.section,
    code: original.code,
  });
  if (!offered) fail(409, "No matching elective in the destination term and section.");
  const from = await Course.findOne({
    ...source,
    elective: original._id,
    electiveTerm: term,
    code: original.code,
  }).lean();
  const to = await Course.findOne({
    ...dest,
    elective: offered._id,
    electiveTerm: term,
    code: original.code,
  }).lean();
  if (!from || !to || from.credits !== to.credits)
    fail(409, "Elective teaching groups and credits must match.");
  const occupied = await Registration.countDocuments(seatFilter([offered._id]));
  if (occupied >= offered.capacity) fail(409, "Destination elective is full.");
  return { registration, from, to, available: offered.capacity - occupied };
}

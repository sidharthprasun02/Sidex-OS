import { Enrollment, StudentIdentity } from "../models/Academic.js";
import { Event } from "../models/Institution.js";
import { eventStarted } from "./institution.js";
import { today } from "./operations.js";
import { fail } from "../utils/http.js";

export async function identityFor(user, requireValid = false) {
  const e = await Enrollment.findOne({ student: user._id })
    .populate("department program", "name")
    .populate("term", "start end")
    .lean();
  if (!e) fail(404, "No current enrollment.");
  const saved = await StudentIdentity.findOne({ student: user._id }).lean();
  const current = String(saved?.enrollment) === String(e._id) ? saved : null;
  const date = today();
  const start = current?.start || e.term?.start || date,
    end = current?.end || e.term?.end || date;
  const status = saved?.revoked
    ? "Revoked"
    : date < start
      ? "Not yet valid"
      : date > end
        ? "Expired"
        : "Valid";
  if (requireValid && status !== "Valid") fail(409, "ID unavailable. Contact the college office.");
  return {
    name: user.name,
    roll: e.rollNumber,
    erpNumber: e.erpNumber,
    department: e.department?.name,
    program: e.program?.name,
    batch: e.batch,
    semester: e.semester,
    section: e.section,
    photo: current?.photo,
    start,
    end,
    status,
    temporary: !current && !e.term,
  };
}

export async function availableEvent(id, student) {
  const event = await Event.findById(id);
  if (!event || event.status !== "Scheduled" || eventStarted(event))
    fail(409, "Registration closed.");
  if (event.attendees.some((a) => a.equals(student))) fail(409, "Already registered.");
  if (event.attendees.length >= event.capacity) fail(409, "Event full.");
  return event;
}

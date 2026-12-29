import { Attendance, RegisterClock } from "../models/Teaching.js";
import { Lecture } from "../models/Lecture.js";

export const registerKey = (r) => [r.course, r.date, r.period].join("|");
// No inference from a room or a time alone. Legacy rows still establish a started register.
export async function overdueKeys(rows, now = Date.now()) {
  const ended = rows.filter(
    (r) => r.period && Date.parse(r.date + "T" + r.end + ":00+05:30") <= now,
  );
  const missing = new Set(ended.map(registerKey));
  for (let i = 0; i < ended.length; i += 150) {
    const clauses = ended
      .slice(i, i + 150)
      .map(({ course, date, period }) => ({ course, date, period }));
    for (const model of [RegisterClock, Attendance]) {
      if (!missing.size) break;
      const seen = await model.aggregate([
        { $match: { $or: clauses } },
        { $group: { _id: { course: "$course", date: "$date", period: "$period" } } },
      ]);
      for (const record of seen) missing.delete(registerKey(record._id));
    }
  }
  return missing;
}
export async function unmarkedFor(user, start, end) {
  const entries = await Lecture.find({
    date: { $gte: start, $lte: end },
    period: { $exists: true },
    ...(user.role === "hod" ? { department: user.department } : { instructor: user._id }),
  })
    .select("course date period code section end start")
    .sort({ date: -1, start: -1 })
    .lean();
  const keys = await overdueKeys(entries);
  return entries.filter((r) => keys.has(registerKey(r))).slice(0, 100);
}

import { Course } from "../models/Academic.js";
import { Attendance, Mark, Slot } from "../models/Teaching.js";
import { User } from "../models/User.js";
// Only run against the freshly created disposable demo database.
export async function seedTeaching() {
  const student = await User.findOne({ email: "student@campus.test" });
  const courses = await Course.find().sort({ code: 1 });
  for (const [i, c] of courses.entries()) {
    const fields = { student: student.id, course: c.id, updatedBy: c.faculty };
    await Mark.create({ ...fields, internal: i ? 23 : 26, external: i ? 47 : 60 });
    for (let d = 1; d <= 4; d++) {
      const date = new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
      await Attendance.create({
        ...fields,
        date,
        period: 1,
        status: d <= i + 1 ? "Absent" : "Present",
      });
    }
    await Slot.create({
      course: c.id,
      updatedBy: c.faculty,
      day: i + 1,
      start: "09:00",
      end: "10:00",
      room: "Lab " + (i + 1),
    });
  }
}

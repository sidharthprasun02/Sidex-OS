import { User } from "../models/User.js";
import {
  initAcademic,
  numberFor,
  Department,
  Program,
  Course,
  Enrollment,
  profileModel,
} from "../models/Academic.js";
export async function seedCatalog() {
  await initAcademic();
  const upsert = (Model, filter, fields) =>
    Model.findOneAndUpdate(
      filter,
      { $setOnInsert: fields },
      { upsert: true, returnDocument: "after", runValidators: true },
    );
  const cs = await upsert(Department, { code: "CSE" }, { name: "Computer Science" });
  const math = await upsert(Department, { code: "MAT" }, { name: "Mathematics" });
  const program = await upsert(
    Program,
    { code: "BTECH-CS" },
    { name: "B.Tech Computer Science", department: cs._id, semesters: 8 },
  );
  await upsert(
    Program,
    { code: "BSC-MAT" },
    { name: "B.Sc Mathematics", department: math._id, semesters: 6 },
  );
  const people = {};
  for (const user of await User.find({ email: /@campus\.test$/ })) {
    if (user.email !== user.role + "@campus.test") continue;
    if (["student", "hod", "faculty"].includes(user.role) && !user.department) {
      user.department = cs._id;
      await user.save();
    }
    await upsert(
      profileModel(user.role),
      { user: user._id },
      user.role === "student"
        ? { guardian: "" }
        : { designation: user.role === "faculty" ? "Assistant Professor" : user.role },
    );
    people[user.role] = user;
  }
  const cohort = {
    program: program._id,
    department: cs._id,
    semester: 1,
    section: "A",
    batch: 2026,
  };
  for (const [code, name, credits] of [
    ["CS101", "Programming fundamentals", 4],
    ["CS102", "Digital systems", 3],
  ]) {
    await upsert(
      Course,
      { program: program._id, code, semester: 1, section: "A", batch: 2026 },
      { ...cohort, name, credits, faculty: people.faculty._id },
    );
  }
  await upsert(
    Enrollment,
    { student: people.student._id },
    { ...cohort, batch: 2026, rollNumber: "CS26001", erpNumber: numberFor(people.student._id) },
  );
}

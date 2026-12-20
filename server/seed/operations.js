import { Course } from "../models/Academic.js";
import { User } from "../models/User.js";
import { Assignment, Invoice, Notice, Submission, Family } from "../models/Operations.js";
// Only called from the disposable replica set demo.
import { Facility } from "../models/Campus.js";
import { Company, Opening } from "../models/Careers.js";
export async function seedOperations() {
  await Facility.insertMany([
    {
      kind: "Library",
      code: "CS-01",
      name: "Programming fundamentals",
      details: "A. Rao · Shelf C2 · Second edition",
      capacity: 4,
    },
    {
      kind: "Hostel",
      code: "N-204",
      name: "North Hall · Room 204",
      details: "Second floor · Twin sharing",
      capacity: 2,
    },
    {
      kind: "Transport",
      code: "BUS-04",
      name: "Central Station to Campus",
      details: "Central Station 07:30 · City Park 07:45 · Campus 08:10 IST",
      capacity: 32,
    },
  ]);
  const course = await Course.findOne({ code: "CS101" });
  const student = await User.findOne({ email: "student@campus.test" });
  const accountant = await User.findOne({ email: "accountant@campus.test" });
  const parent = await User.findOne({ email: "parent@campus.test" });
  await Family.create({
    parent: parent._id,
    student: student._id,
    createdBy: (await User.findOne({ role: "super_admin" }))._id,
  });
  const due = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const company = await Company.create({
    name: "Sample Labs",
    sector: "Software",
    email: "careers@sample.test",
  });
  await Opening.insertMany([
    {
      company: company._id,
      kind: "Internship",
      title: "Engineering intern",
      location: "Remote",
      description: "Eight weeks of supervised web development. Include a short project summary.",
      compensation: "₹15,000 / month",
      semester: 1,
      deadline: due,
    },
    {
      company: company._id,
      kind: "Placement",
      title: "Graduate engineer",
      location: "Pune",
      description: "Full-time graduate role with a technical interview.",
      compensation: "₹6,00,000 / year",
      semester: 6,
      deadline: due,
    },
  ]);
  const fields = { course: course.id, author: course.faculty };
  const lessons = [
    "Variables",
    "Operators",
    "Conditions",
    "Lists",
    "Loop bounds",
    "Functions",
    "Recursion",
  ];
  for (const [i, title] of lessons.entries()) {
    const createdAt = new Date(Date.now() - (9 - i) * 86400000);
    const assignment = await Assignment.create({
      ...fields,
      title,
      body: "Submit a working example with a short explanation.",
      maximum: 10,
      createdAt,
      due: new Date(createdAt.getTime() + 86400000).toISOString().slice(0, 10),
    });
    if (i < 6)
      await Submission.create({
        assignment: assignment._id,
        student: student.id,
        body: "Example solution for " + title,
        createdAt: new Date(createdAt.getTime() + 3600000),
        score: [5, 6, 7, 7, 8, 9][i],
        reviewer: course.faculty,
        feedback: "Example reviewed assignment.",
      });
  }
  const task = await Assignment.create({
    ...fields,
    title: "Iteration",
    maximum: 10,
    due,
    body: "Describe a use case for a loop.",
  });
  await Submission.create({
    assignment: task.id,
    student: student.id,
    body: "A loop can sum a list of marks to calculate the class average.",
  });
  await Assignment.create({
    ...fields,
    title: "Testing functions",
    maximum: 20,
    due,
    body: "Write two boundary tests for a percentage calculator.",
  });
  await Notice.create({
    ...fields,
    title: "Lab preparation",
    body: "Bring your test cases to the next programming lab.",
  });
  await Invoice.create({
    title: "Semester 1",
    student: student.id,
    due,
    amount: 1250000,
    lines: [
      { label: "Tuition", amount: 1000000 },
      { label: "Laboratory", amount: 250000 },
    ],
    paid: 500000,
    payments: [{ reference: "DEMO-001", amount: 500000, receivedBy: accountant.id }],
  });
}

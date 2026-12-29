import { Company, Opening, Application, Resume } from "../models/Careers.js";
import { User } from "../models/User.js";
import { Enrollment } from "../models/Academic.js";
import { today } from "./operations.js";
import { fail } from "../utils/http.js";

const office = {
  Applied: ["Shortlisted", "Rejected"],
  Shortlisted: ["Interview", "Rejected"],
  Interview: ["Interview", "Offered", "Rejected"],
  Accepted: ["Joined"],
  Joined: ["Completed"],
};
const candidate = {
  Applied: ["Withdrawn"],
  Shortlisted: ["Withdrawn"],
  Interview: ["Withdrawn"],
  Offered: ["Accepted", "Declined"],
};
function next(status, student) {
  return (student ? candidate : office)[status] || [];
}
const conflict = (message) => fail(409, message);
async function current(Model, id, version, scope = {}) {
  const value = await Model.findOne({ _id: id, ...scope });
  if (!value) fail(404, "Record unavailable.");
  if (value.__v !== version) conflict("This record has changed. Reload before continuing.");
  return value;
}
export async function directory(user, q) {
  const { view, filter, kind, page, size, sort, order } = q;
  const student = user.role === "student";
  if (student && view === "companies") fail(403, "Company contacts are private.");
  const pattern = new RegExp(q.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  const Model = { companies: Company, openings: Opening, applications: Application }[view];
  const where = {};
  const date = today();
  if (view === "companies") {
    where.archived = filter === "Archived";
    if (q.q) where.$or = [{ name: pattern }, { sector: pattern }, { email: pattern }];
  } else {
    const openings = kind ? { kind } : {};
    if (q.q) {
      const companies = await Company.distinct("_id", { name: pattern });
      openings.$or = [{ title: pattern }, { location: pattern }, { company: { $in: companies } }];
    }
    if (view === "openings") {
      Object.assign(where, openings);
      if (filter === "Open") Object.assign(where, { closed: false, deadline: { $gte: date } });
      if (filter === "Closed")
        where.$and = [{ $or: [{ closed: true }, { deadline: { $lt: date } }] }];
    } else {
      if (student) where.student = user._id;
      if (filter) where.status = filter;
      if (q.q || kind) {
        const ids = await Opening.distinct("_id", openings);
        if (!student && q.q) {
          const people = await User.distinct("_id", {
            role: "student",
            $or: [{ name: pattern }, { email: pattern }],
          });
          where.$or = [
            { opening: { $in: ids } },
            { student: { $in: people } },
            { rollNumber: pattern },
          ];
          if (kind) where.opening = { $in: await Opening.distinct("_id", { kind }) };
        } else where.opening = { $in: ids };
      }
    }
  }
  const direction = order === "asc" ? 1 : -1;
  const cursor = Model.find(where)
    .sort({ [sort]: direction, _id: direction })
    .skip((page - 1) * size)
    .limit(size);
  const company = { path: "company", select: "name sector" };
  if (view === "openings") cursor.populate(company);
  if (view === "applications") {
    cursor.populate({ path: "opening", populate: company });
    if (!student) cursor.populate("student", "name email");
  }
  const [items, total] = await Promise.all([cursor.lean(), Model.countDocuments(where)]);
  if (view === "applications")
    for (const row of items) {
      row.next = next(row.status, student);
      for (const event of row.history) {
        delete event.actor;
        delete event.recordedBy;
      }
      const latest = row.history.at(-1);
      row.canRecord =
        !student &&
        row.status === "Interview" &&
        !latest.attendance &&
        Date.parse(latest.date + "T" + latest.start + ":00+05:30") <= Date.now();
    }
  if (view === "openings") {
    const ids = items.map((r) => r._id);
    const match = { opening: { $in: ids } };
    if (student) match.student = user._id;
    const stats = await Application.aggregate([
      { $match: match },
      { $group: { _id: "$opening", count: { $sum: 1 }, stage: { $first: "$status" } } },
    ]);
    const enrollment = student ? await Enrollment.findOne({ student: user._id }) : null;
    for (const r of items) {
      const stat = stats.find((s) => String(s._id) === String(r._id));
      r.open = !r.closed && r.deadline >= date;
      if (student) {
        r.stage = stat?.stage;
        r.eligible = !!enrollment && enrollment.semester >= r.semester;
      } else r.count = stat?.count || 0;
    }
  }
  const extra = {};
  if (student && view === "openings")
    extra.resume = (await Resume.findOne({ student: user._id }))?.url || "";
  if (!student && view === "applications") {
    const [summary] = await Application.aggregate([
      { $match: where },
      {
        $group: {
          _id: null,
          applications: { $sum: 1 },
          Present: { $sum: { $cond: [{ $in: ["Present", "$history.attendance"] }, 1, 0] } },
          Absent: { $sum: { $cond: [{ $in: ["Absent", "$history.attendance"] }, 1, 0] } },
          ...Object.fromEntries(
            ["Interview", "Offered", "Accepted", "Joined", "Completed"].map((stage) => [
              stage,
              { $sum: { $cond: [{ $in: [stage, "$history.status"] }, 1, 0] } },
            ]),
          ),
        },
      },
      { $project: { _id: 0 } },
    ]);
    extra.summary = summary || { applications: 0 };
  }
  return { items, total, page, size, today: date, ...extra };
}

export async function change(user, id, action, input) {
  const { version, ...fields } = input;
  if (action === "register") return Company.create(fields);
  if (["post", "archive", "edit"].includes(action)) {
    const company = await current(Company, id, version);
    if (action === "edit") {
      company.set(fields);
      return company.save();
    }
    if (action === "archive") {
      if (await Opening.exists({ company: id, closed: false, deadline: { $gte: today() } }))
        conflict("Close open positions first.");
      company.archived = !company.archived;
      return company.save();
    }
    if (company.archived) conflict("Restore the company first.");
    if (fields.deadline < today()) fail(400, "The deadline cannot be in the past.");
    return Opening.create({ ...fields, company: id });
  }
  if (["close", "extend", "apply"].includes(action)) {
    const opening = await current(Opening, id, version);
    if (action === "close") {
      if (opening.closed) conflict("Position already closed.");
      opening.closed = true;
      return opening.save();
    }
    if (action === "extend") {
      if (fields.deadline <= opening.deadline || fields.deadline < today())
        fail(400, "Choose a later deadline.");
      if (!(await Company.exists({ _id: opening.company, archived: false })))
        conflict("Restore the company first.");
      opening.deadline = fields.deadline;
      opening.closed = false;
      return opening.save();
    }
    if (opening.closed || opening.deadline < today()) conflict("Applications are closed.");
    const enrollment = await Enrollment.findOne({ student: user._id });
    if (!enrollment || enrollment.semester < opening.semester)
      fail(403, "Enrollment does not meet the minimum semester.");
    const key = { student: user._id, opening: id };
    if (await Application.exists(key)) conflict("Only one application is allowed per opening.");
    return Application.create({
      ...key,
      ...fields,
      rollNumber: enrollment.rollNumber,
      semester: enrollment.semester,
      history: [{ actor: user._id, status: "Applied", note: "Application received" }],
    });
  }
  const student = action === "respond";
  const row = await current(Application, id, version, student ? { student: user._id } : {});
  if (!next(row.status, student).includes(fields.status))
    conflict("That status change is not available.");
  const previous = row.history.at(-1);
  if (fields.status === "Interview") {
    if (!fields.start) fail(400, "Select an interview time in IST.");
    if (!fields.date || Date.parse(fields.date + "T" + fields.start + ":00+05:30") <= Date.now())
      fail(400, "Select a future interview time.");
    const others = await Application.find({
      student: row.student,
      status: "Interview",
      _id: { $ne: id },
    })
      .select("history")
      .lean();
    if (
      others.some(
        (a) => a.history.at(-1).date === fields.date && a.history.at(-1).start === fields.start,
      )
    )
      conflict("This student already has an interview at that time.");
  }
  if (
    ["Joined", "Completed"].includes(fields.status) &&
    (!fields.date ||
      fields.date > today() ||
      (fields.status === "Completed" && fields.date < previous.date))
  )
    fail(400, "Choose a valid start or completion date.");
  row.history.push({ ...fields, actor: user._id });
  row.status = fields.status;
  return row.save();
}

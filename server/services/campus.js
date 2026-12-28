import { Booking, Facility, Allocation } from "../models/Campus.js";
import { Invoice } from "../models/Operations.js";
import { User } from "../models/User.js";
import { fail } from "../utils/http.js";
import { today } from "./operations.js";

const conflict = (message) => fail(409, message);
export const overlaps = (start, end) => ({
  start: { $lt: end },
  end: { $gt: start },
  $or: [
    { status: { $in: ["Reserved", "Maintenance"] } },
    { status: "Hold", expires: { $gt: new Date() } },
  ],
});
const open = { $in: ["Pending", "Active"] };
const queueOrder = { createdAt: 1, _id: 1 };
export function assessment(row, day = today()) {
  const lateDays =
    row.due && ["Active", "Closed"].includes(row.status)
      ? Math.max(0, (Date.parse(row.closed || day) - Date.parse(row.due)) / 86400000)
      : 0;
  return { lateDays, fine: lateDays * (row.dailyFine || 0) };
}
export async function readyBooks(student) {
  const rows = await Allocation.find({ student, kind: "Library", status: "Pending" })
    .select("facility snapshot.name status createdAt")
    .lean();
  if (rows.length) await libraryRows(rows, false);
  return rows.filter((r) => r.ready);
}
async function libraryRows(items, inventory) {
  const ids = items.map((r) => (inventory ? r._id : r.facility));
  const queue = await Allocation.find({ facility: { $in: ids }, status: "Pending" })
    .sort(queueOrder)
    .select("facility")
    .lean();
  const positions = new Map(),
    counts = new Map();
  for (const q of queue) {
    const key = String(q.facility),
      position = (counts.get(key) || 0) + 1;
    counts.set(key, position);
    positions.set(String(q._id), position);
  }
  const titles = inventory
    ? items
    : await Facility.find({ _id: { $in: ids } })
        .select("used capacity")
        .lean();
  const stock = new Map(titles.map((t) => [String(t._id), t.capacity - t.used]));
  for (const r of items) {
    const key = String(inventory ? r._id : r.facility);
    r.waiting = counts.get(key) || 0;
    r.free = stock.get(key) || 0;
    if (!inventory) {
      Object.assign(r, assessment(r));
      if (r.status === "Pending") {
        r.position = positions.get(String(r._id));
        r.ready = r.position <= r.free;
      }
    }
  }
}
export async function libraryReport() {
  const [stock] = await Facility.aggregate([
    { $match: { kind: "Library", archived: false } },
    {
      $group: {
        _id: null,
        titles: { $sum: 1 },
        copies: { $sum: "$capacity" },
        issued: { $sum: "$used" },
      },
    },
  ]);
  const day = today();
  const summary = {
    titles: stock?.titles || 0,
    copies: stock?.copies || 0,
    issued: stock?.issued || 0,
    waiting: 0,
    returned: 0,
    overdue: 0,
    estimated: 0,
  };
  const groups = await Allocation.aggregate([
    { $match: { kind: "Library", status: { $in: ["Pending", "Closed", "Active"] } } },
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);
  for (const g of groups) {
    if (g._id === "Pending") summary.waiting = g.count;
    if (g._id === "Closed") summary.returned = g.count;
  }
  for await (const loan of Allocation.find({ kind: "Library", status: "Active", due: { $lt: day } })
    .select("status due dailyFine")
    .lean()
    .cursor()) {
    summary.overdue++;
    summary.estimated += assessment(loan, day).fine;
  }
  return { day, summary };
}
async function load(Model, id, version, where = {}) {
  const doc = await Model.findOne({ _id: id, ...where });
  if (!doc) fail(404, "Record unavailable.");
  if (doc.__v !== version) conflict("This record changed. Refresh and try again.");
  return doc;
}
export async function catalog(user, q) {
  const { kind, view, filter, page, size, sort, order } = q;
  const student = user.role === "student";
  const where = { kind };
  const pattern = new RegExp(q.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  const search = [{ name: pattern }, { code: pattern }, { details: pattern }];
  const inventory = view === "catalog";
  const Model = inventory ? Facility : Allocation;
  if (inventory) {
    if (student || filter !== "Archived") where.archived = false;
    else where.archived = true;
    if (filter === "Available" || filter === "On shelf")
      where.$expr = { $lt: ["$used", "$capacity"] };
    if (filter === "Full" || filter === "All loaned") where.$expr = { $eq: ["$used", "$capacity"] };
    if (kind === "Hostel" && where.$expr && !q.report) {
      const day = today();
      const tomorrow = new Date(Date.parse(day) + 86400000).toISOString().slice(0, 10);
      const blocked = await Booking.aggregate([
        { $match: overlaps(day, tomorrow) },
        { $group: { _id: "$facility", units: { $addToSet: "$unit" } } },
        {
          $lookup: {
            from: Facility.collection.name,
            localField: "_id",
            foreignField: "_id",
            as: "room",
          },
        },
        { $unwind: "$room" },
        {
          $lookup: {
            from: Allocation.collection.name,
            localField: "_id",
            foreignField: "facility",
            pipeline: [{ $match: { status: "Active" } }],
            as: "active",
          },
        },
        {
          $match: {
            $expr: {
              $gte: [{ $size: { $setUnion: ["$units", "$active.unit"] } }, "$room.capacity"],
            },
          },
        },
        { $project: { _id: 1 } },
      ]);
      const ids = blocked.map((b) => b._id);
      if (filter === "Available") where._id = { $nin: ids };
      else where.$expr = { $or: [where.$expr, { $in: ["$_id", ids] }] };
    }
    if (q.q && kind === "Library") {
      const fields = q.field
        ? [q.field]
        : [
            "name",
            "code",
            "details",
            "author",
            "publisher",
            "edition",
            "isbn",
            "subject",
            "branch",
            "rack",
          ];
      const words = q.match ? q.q.trim().split(/\s+/) : [q.q];
      if (words.length > 8) fail(400, "Use up to eight terms.");
      where[q.match === "Any" ? "$or" : "$and"] = words.map((word) => ({
        $or: fields.map((field) => ({
          [field]: { $regex: word.replace(/[^a-zA-Z0-9 ]/g, "\\$&"), $options: "i" },
        })),
      }));
    } else if (q.q) where.$or = [...search, { stops: pattern }];
  } else {
    if (student) where.student = user._id;
    if (filter === "Overdue") {
      where.status = "Active";
      where.due = { $lt: today() };
    } else if (filter === "Transfers") {
      where.status = "Pending";
      where.previous = { $exists: true };
    } else if (filter) where.status = filter;
    if (q.q) {
      where.$or = [
        { "snapshot.code": pattern },
        { "snapshot.name": pattern },
        { "snapshot.details": pattern },
        { pickup: pattern },
        { fromCode: pattern },
      ];
      if (!student)
        where.$or.push({
          student: {
            $in: await User.distinct("_id", {
              role: "student",
              $or: [{ name: pattern }, { email: pattern }],
            }),
          },
        });
    }
  }
  if (q.report) {
    const facilities = await Facility.find(where)
      .sort({ [sort]: order === "desc" ? -1 : 1, _id: 1 })
      .select("name code capacity used archived")
      .lean();
    const pending = await Allocation.aggregate([
      { $match: { kind, status: "Pending" } },
      {
        $group: {
          _id: "$facility",
          pending: { $sum: 1 },
          transfers: { $sum: { $cond: ["$previous", 1, 0] } },
        },
      },
    ]);
    const counts = new Map(pending.map((x) => [String(x._id), x]));
    return {
      day: today(),
      items: facilities.map((f) => {
        const queues = counts.get(String(f._id));
        return { ...f, pending: queues?.pending || 0, transfers: queues?.transfers || 0 };
      }),
    };
  }
  const cursor = Model.find(where)
    .sort({ [sort]: order === "desc" ? -1 : 1, _id: 1 })
    .skip((page - 1) * size)
    .limit(size);
  if (!inventory) {
    if (!student) cursor.populate("student", "name email");
  }
  const [items, total] = await Promise.all([cursor.lean(), Model.countDocuments(where)]);
  if (!student && kind !== "Library") {
    const ids = items.map((r) => (inventory ? r._id : r.facility));
    const facilities = inventory
      ? items
      : await Facility.find({ _id: { $in: ids } })
          .select("capacity")
          .lean();
    const used = await Allocation.find({ facility: { $in: ids }, status: "Active" })
      .select("facility unit")
      .lean();
    const availability = new Map(
      facilities.map((f) => [
        String(f._id),
        new Set(Array.from({ length: f.capacity }, (_, i) => i + 1)),
      ]),
    );
    for (const allocation of used)
      availability.get(String(allocation.facility))?.delete(allocation.unit);
    for (const r of items)
      if (inventory || r.status === "Pending")
        r.availableUnits = [...(availability.get(String(inventory ? r._id : r.facility)) || [])];
  }
  if (kind === "Hostel" && inventory) {
    const busy = await Booking.find({
      facility: { $in: items.map((r) => r._id) },
      ...overlaps(today(), new Date(Date.parse(today()) + 86400000).toISOString().slice(0, 10)),
    })
      .select("facility unit")
      .lean();
    const current = await Allocation.find({
      facility: { $in: items.map((r) => r._id) },
      status: "Active",
    })
      .select("facility unit")
      .lean();
    for (const row of items) {
      const units = new Set(
        [...busy, ...current].filter((b) => b.facility.equals(row._id)).map((b) => b.unit),
      );
      row.used = units.size;
      if (row.availableUnits) row.availableUnits = row.availableUnits.filter((n) => !units.has(n));
    }
  }
  if (kind === "Library") await libraryRows(items, inventory);
  if (!inventory)
    for (const row of items) {
      row.facility = row.snapshot;
      delete row.snapshot;
    }
  if (inventory && student) {
    const mine = await Allocation.find({ student: user._id, kind, status: open })
      .select("facility status")
      .lean();
    for (const item of items)
      item.mine = mine.find((r) => String(r.facility) === String(item._id))?.status;
    if (kind !== "Library") {
      const current = mine.find((r) => r.status === "Active");
      for (const item of items) {
        item.pending = mine.some((r) => r.status === "Pending");
        if (current && !item.mine) item.previous = current._id;
      }
    }
  }
  return { items, total, page, size, today: today() };
}

export async function manage(actor, action, id, input) {
  const { version, ...fields } = input;
  function validateStops(kind) {
    if (!fields.stops) return;
    if (kind !== "Transport") fail(400, "Only transport routes have pickup stops.");
    if (fields.stops.some((s, i) => i && s.slice(0, 5) <= fields.stops[i - 1].slice(0, 5)))
      fail(400, "List pickup times in increasing order.");
  }
  if (action === "create") {
    validateStops(fields.kind);
    if (fields.kind !== "Library" && fields.dailyFine !== undefined)
      fail(400, "Fine rates apply only to books.");
    return Facility.create(fields);
  }
  if (["edit", "archive"].includes(action)) {
    const item = await load(Facility, id, version);
    validateStops(item.kind);
    if (item.kind !== "Library" && fields.dailyFine !== undefined)
      fail(400, "Fine rates apply only to books.");
    if (
      item.kind === "Hostel" &&
      (await Booking.exists({ facility: id, ...overlaps(today(), "9999-12-31") }))
    )
      conflict("Resolve bed reservations first.");
    if (item.used || (await Allocation.exists({ facility: id, status: "Pending" })))
      conflict("Finish open requests and allocations first.");
    if (action === "archive") item.archived = !item.archived;
    else item.set(fields);
    return item.save();
  }
  let item, entry;
  if (["request", "assign", "transfer"].includes(action)) {
    item = await load(Facility, id, version);
    if (
      item.archived ||
      (item.used >= item.capacity && !(action === "request" && item.kind === "Library"))
    )
      conflict("No units available.");
    const student =
      action !== "assign"
        ? actor
        : await User.findOne({ email: input.email, role: "student", active: true });
    if (!student) fail(400, "Choose an active student account.");
    const existing = { kind: item.kind, student: student._id, status: open };
    if (item.stops?.length ? !item.stops.includes(input.pickup) : input.pickup !== undefined)
      fail(400, "Select a valid pickup stop for this route.");
    let previous;
    if (action === "transfer") {
      if (item.kind === "Library") fail(400, "Books cannot be transferred.");
      previous = await Allocation.findOne({
        _id: input.previous,
        student: actor._id,
        kind: item.kind,
        status: "Active",
      });
      if (!previous) fail(404, "Current allocation unavailable.");
      if (previous.facility.equals(item._id) || previous.due < today())
        conflict("Choose a different destination with a valid current allocation.");
      existing.status = "Pending";
    }
    if (item.kind === "Library") existing.facility = id;
    if (await Allocation.exists(existing))
      conflict("An open request or allocation already exists for this student.");
    entry = new Allocation({
      facility: id,
      kind: item.kind,
      student: student._id,
      pickup: input.pickup,
      previous: previous?._id,
      fromCode: previous?.snapshot.code,
      snapshot: { name: item.name, code: item.code, details: item.details },
    });
    if (action !== "assign") return entry.save();
  } else {
    entry = await load(Allocation, id, version, action === "cancel" ? { student: actor._id } : {});
    item = await Facility.findById(entry.facility);
    if (!item) fail(404, "Resource unavailable.");
    if (action === "fine") {
      const amount = assessment(entry).fine * 100;
      if (
        item.kind !== "Library" ||
        entry.status !== "Closed" ||
        entry.fineInvoice ||
        !amount ||
        amount > 1000000000
      )
        conflict("No unposted return fine.");
      const invoice = await Invoice.create({
        student: entry.student,
        amount,
        title: "Library fine · " + item.code + " · " + entry.id,
        lines: [{ label: "Overdue return", amount }],
        due: today(),
      });
      entry.fineInvoice = invoice._id;
      return entry.save();
    }
    const active = ["close", "renew"].includes(action);
    if (entry.status !== (active ? "Active" : "Pending"))
      conflict("This action is no longer available.");
    if (["cancel", "decline"].includes(action)) {
      entry.status = action === "decline" ? "Declined" : "Cancelled";
      entry.decision = input.decision;
      entry.closed = today();
      return entry.save();
    }
    if (action === "close") {
      if (
        item.kind !== "Library" &&
        (await Allocation.exists({ previous: entry._id, status: "Pending" }))
      )
        conflict("Cancel or decline the pending transfer before closing.");
      entry.status = "Closed";
      entry.closed = today();
      item.used--;
      await item.save();
      return entry.save();
    }
    if (action === "renew") {
      if (item.kind === "Library") {
        if (entry.due < today()) conflict("Return the overdue book before borrowing again.");
        if (
          (await Allocation.countDocuments({ facility: item._id, status: "Pending" })) >
          item.capacity - item.used
        )
          conflict("Another reader is waiting for this copy.");
      }
      if (input.due <= entry.due || input.due < today()) fail(400, "Choose a later date.");
      if (
        item.kind === "Hostel" &&
        (await Booking.exists({
          $and: [
            overlaps(today(), input.due),
            { $or: [{ student: entry.student }, { facility: item._id, unit: entry.unit }] },
          ],
        }))
      )
        conflict("Extension overlaps another booking.");
      entry.due = input.due;
      return entry.save();
    }
    if (!(await User.exists({ _id: entry.student, role: "student", active: true })))
      conflict("Student account inactive.");
  }
  if (input.due < today()) fail(400, "Choose today or a later date.");
  if (item.archived || item.used >= item.capacity) conflict("No units available.");
  if (item.kind === "Library") {
    const free = item.capacity - item.used;
    const next = await Allocation.find({ facility: item._id, status: "Pending" })
      .sort(queueOrder)
      .limit(free)
      .select("_id")
      .lean();
    if (action === "approve" ? !next.some((r) => entry._id.equals(r._id)) : next.length >= free)
      conflict("Available copies are reserved for earlier requests.");
    entry.dailyFine = item.dailyFine || 0;
  }
  const taken = new Set(
    await Allocation.distinct("unit", { facility: item._id, status: "Active" }),
  );
  if (item.kind === "Hostel") {
    if (input.due <= today()) fail(400, "Checkout must be after check-in.");
    const range = overlaps(today(), input.due);
    if (await Booking.exists({ ...range, student: entry.student }))
      conflict("Student has another reservation.");
    for (const n of await Booking.distinct("unit", { facility: item._id, ...range })) taken.add(n);
  }
  if (
    input.unit !== undefined &&
    (item.kind === "Library" || input.unit > item.capacity || taken.has(input.unit))
  )
    conflict("Selected unit unavailable.");
  let unit = input.unit ?? 1;
  while (taken.has(unit)) unit++;
  if (unit > item.capacity) conflict("All units are assigned.");
  if (entry.previous) {
    const old = await Allocation.findOne({
      _id: entry.previous,
      student: entry.student,
      kind: item.kind,
      status: "Active",
      due: { $gte: today() },
    });
    if (!old) conflict("Original allocation is no longer valid. Decline this transfer.");
    const source = await Facility.findById(old.facility);
    if (!source || source.used < 1 || source._id.equals(item._id))
      conflict("Check the source allocation.");
    old.status = "Closed";
    old.closed = today();
    old.decision = "Transferred to " + item.code;
    source.used--;
    await source.save();
    await old.save();
  }
  entry.set({ unit, due: input.due, issued: today(), status: "Active" });
  item.used++;
  await item.save();
  return entry.save();
}

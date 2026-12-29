import { noticesFor, today } from "../services/operations.js";
import { Notice } from "../models/Operations.js";
import { alertsEnabled } from "../services/mail.js";
import { Router } from "express";
import { z } from "zod";
import { Family, Subscription, Invoice } from "../models/Operations.js";
import { Enrollment } from "../models/Academic.js";
import { User } from "../models/User.js";
import { mutate } from "../services/registrar.js";
import { transcript } from "../services/teaching.js";
import { id } from "../config/academicValidation.js";
import { authorize, checkPermission } from "../middleware/auth.js";
import { ok, fail, validate } from "../utils/http.js";
const email = z.email().max(254).toLowerCase();
const query = z.strictObject({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  size: z.coerce.number().int().min(1).max(50).default(20),
  q: z.string().trim().max(80).default(""),
  filter: z.enum(["Active", "Inactive"]).optional(),
  order: z.enum(["asc", "desc"]).default("desc"),
  sort: z.literal("createdAt").default("createdAt"),
});
export function family(config) {
  const router = Router();
  const permit = (a) => checkPermission("family", a);
  router.post(
    "/family",
    permit("link"),
    validate(z.strictObject({ parent: email, student: email })),
    async (req, res) => {
      ok(
        res,
        await mutate(async () => {
          const parent = await User.findOne({
            email: req.body.parent,
            role: "parent",
            active: true,
          });
          const student = await User.findOne({
            email: req.body.student,
            role: "student",
            active: true,
          });
          if (!parent || !student) fail(400, "Choose active parent and student accounts.");
          const link = await Family.create({
            parent: parent._id,
            student: student._id,
            createdBy: req.user._id,
          });
          return { id: link.id };
        }),
        201,
      );
    },
  );
  router.delete("/family/:id", permit("revoke"), validate(z.strictObject({})), async (req, res) => {
    if (!id.safeParse(req.params.id).success) fail(400, "Invalid link.");
    ok(
      res,
      await mutate(async () => {
        const row = await Family.findByIdAndDelete(req.params.id);
        if (!row) fail(404, "Link unavailable.");
        return { id: row.id };
      }),
    );
  });
  router.get("/family", permit("read"), async (req, res) => {
    const parsed = query.safeParse(req.query);
    if (!parsed.success) fail(400, "Invalid link search.");
    const { page, size, q, order, filter } = parsed.data;
    const parent = req.user.role === "parent";
    const where = parent ? { parent: req.user._id } : {};
    if (q) {
      const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      const ids = await User.distinct(
        "_id",
        parent ? { name: re } : { $or: [{ name: re }, { email: re }] },
      );
      where.$or = [{ student: { $in: ids } }, ...(!parent ? [{ parent: { $in: ids } }] : [])];
    }
    if (filter || parent) {
      const inactive = await User.distinct("_id", {
        active: false,
        role: { $in: ["student", "parent"] },
      });
      const disabled = [{ parent: { $in: inactive } }, { student: { $in: inactive } }];
      if (!parent && filter === "Inactive") where.$and = [{ $or: disabled }];
      else where.$nor = disabled;
    }
    const direction = order === "asc" ? 1 : -1;
    const cursor = Family.find(where)
      .sort({ createdAt: direction, _id: direction })
      .skip((page - 1) * size)
      .limit(size)
      .populate("student", parent ? "name" : "name email active");
    if (!parent) cursor.populate("parent", "name email active");
    const [items, total] = await Promise.all([cursor.lean(), Family.countDocuments(where)]);
    ok(res, { items, total, page, size });
  });
  router.get("/family/:id", authorize("parent"), permit("read"), async (req, res) => {
    if (!id.safeParse(req.params.id).success) fail(400, "Invalid link.");
    const link = await Family.findOne({ _id: req.params.id, parent: req.user._id });
    const user = link && (await User.findOne({ _id: link.student, active: true, role: "student" }));
    if (!user) fail(404, "Link unavailable.");
    const params = {
      page: 1,
      size: Number.MAX_SAFE_INTEGER,
      sort: "semester",
      order: "desc",
      q: "",
    };
    const [enrollment, marks, attendance, fees] = await Promise.all([
      Enrollment.findOne({ student: user._id })
        .select("program semester section batch rollNumber")
        .populate("program", "name")
        .lean(),
      transcript(user, "marks", params),
      transcript(user, "attendance", params),
      Invoice.aggregate([
        { $match: { student: user._id } },
        {
          $group: {
            _id: null,
            billed: { $sum: "$amount" },
            paid: { $sum: "$paid" },
            aid: { $sum: "$aid" },
          },
        },
      ]),
    ]);
    const { billed = 0, paid = 0, aid = 0 } = fees[0] || {};
    ok(res, {
      meetings: await Notice.find({
        ...(await noticesFor(req.user)),
        role: "parent",
        meetingDate: { $gte: today() },
      })
        .sort({ meetingDate: 1 })
        .limit(5)
        .select("title meetingDate body")
        .lean(),
      name: user.name,
      enrollment,
      grades: marks.items.filter((m) => m.total !== null),
      attendance: attendance.items,
      minimum: attendance.policy.attendanceMinimum,
      fees: { billed, paid, aid, balance: billed - paid - aid },
    });
  });
  const configured = alertsEnabled(config);
  router.get("/notifications/failures", authorize("super_admin"), async (req, res) => {
    const counts = {};
    for (const kind of ["notice", "digest"]) {
      const where = {
        [kind + "Failed"]: { $ne: null },
        ...(kind === "notice" ? { notices: { $ne: false } } : { digest: true }),
      };
      counts[kind] = {
        total: await Subscription.countDocuments(where),
        items: await Subscription.find(where)
          .select(kind + "Code " + kind + "Attempts " + kind + "Failed")
          .sort({ [kind + "Failed"]: 1 })
          .limit(20)
          .lean(),
      };
    }
    ok(res, counts);
  });
  router.post(
    "/notifications/retry",
    authorize("super_admin"),
    validate(
      z.strictObject({
        subscription: id,
        kind: z.enum(["notice", "digest"]),
        failedAt: z.iso.datetime(),
      }),
    ),
    async (req, res) => {
      if (!configured) fail(409, "Email delivery is not configured.");
      const { subscription, kind, failedAt } = req.body;
      ok(
        res,
        await mutate(async () => {
          const row = await Subscription.updateOne(
            {
              _id: subscription,
              [kind + "Failed"]: new Date(failedAt),
              ...(kind === "notice" ? { notices: { $ne: false } } : { digest: true }),
            },
            {
              $unset: {
                [kind + "Failed"]: 1,
                [kind + "Attempts"]: 1,
                [kind + "Code"]: 1,
                [kind === "notice" ? "retryAfter" : "digestRetry"]: 1,
              },
            },
          );
          if (!row.modifiedCount) fail(409, "This delivery changed. Refresh the queue.");
          return { id: subscription };
        }),
      );
    },
  );

  router.get("/notifications", checkPermission("notices", "read"), async (req, res) => {
    const sub = await Subscription.findOne({ user: req.user._id });
    ok(res, { configured, enabled: !!sub && sub.notices !== false, digest: !!sub?.digest });
  });
  router.post(
    "/notifications",
    checkPermission("notices", "read"),
    validate(z.strictObject({ enabled: z.boolean(), digest: z.boolean().optional() })),
    async (req, res) => {
      if ((req.body.enabled || req.body.digest) && !configured)
        fail(409, "Email delivery is not configured.");
      if (req.body.digest && req.user.role === "parent")
        fail(403, "Reminders are unavailable for this account.");
      ok(
        res,
        await mutate(async () => {
          const user = req.user._id;
          const sub = await Subscription.findOne({ user });
          const digest = req.body.digest ?? !!sub?.digest;
          if (req.body.enabled || digest) {
            const now = new Date();
            const record = sub || new Subscription({ user, since: now, checked: now });
            if (!record.notices && req.body.enabled) record.checked = now;
            for (const kind of ["notice", "digest"]) {
              if (
                kind === "notice" ? record.notices !== req.body.enabled : record.digest !== digest
              ) {
                for (const suffix of ["Failed", "Attempts", "Code", "Lease"])
                  record[kind + suffix] = undefined;
                record[kind === "notice" ? "retryAfter" : "digestRetry"] = undefined;
              }
            }
            record.notices = req.body.enabled;
            record.digest = digest;
            await record.save();
          } else await Subscription.deleteOne({ user });
          return { id: String(user), enabled: req.body.enabled, digest };
        }),
      );
    },
  );
  return router;
}

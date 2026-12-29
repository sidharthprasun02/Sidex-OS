import { issueOffer, reviewOptions, visibleOffer } from "../services/admissionOffers.js";
import { registration } from "./registration.js";
import { Router } from "express";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { DocumentRequest, Admission, Certificate, Scheme } from "../models/Registry.js";
import { Allocation } from "../models/Campus.js";
import { User } from "../models/User.js";
import { Program } from "../models/Academic.js";
import { mutate } from "../services/registrar.js";
import { today } from "../services/operations.js";
import { id } from "../config/academicValidation.js";
import { checkPermission } from "../middleware/auth.js";
import { validate, ok, fail } from "../utils/http.js";
const line = (min, max) => z.string().trim().min(min).max(max);
const body = (fields) => validate(z.strictObject(fields));
const permit = (action) => checkPermission("registry", action);
const digest = (code) => createHash("sha256").update(code).digest("hex");
const signature = (config, prefix, key) =>
  createHmac("sha256", config.JWT_SECRET)
    .update("campus-document-v1/" + prefix + "/" + key)
    .digest("base64url");
const code = (config, prefix, key) => prefix + "." + key + "." + signature(config, prefix, key);
const email = z.email().max(254).toLowerCase();
export function publicRegistry(router, config, limit) {
  router.get("/public/programs", limit(120), async (req, res) =>
    ok(res, await Program.find().select("code name").sort({ name: 1 }).lean()),
  );
  router.post(
    "/public/apply",
    limit(8),
    body({ name: line(2, 100), email, program: id, statement: line(10, 800) }),
    async (req, res) => {
      const program = await Program.findById(req.body.program);
      if (!program) fail(400, "Select an available program.");
      const tracking = randomBytes(24).toString("base64url");
      await Admission.create({ ...req.body, subject: program.name, digest: digest(tracking) });
      ok(res, { tracking }, 201);
    },
  );
  router.post(
    "/public/track",
    limit(60),
    body({ email, tracking: z.string().regex(/^[\w-]{32}$/) }),
    async (req, res) => {
      const row = await Admission.findOne({
        email: req.body.email,
        digest: digest(req.body.tracking),
      })
        .select("subject status reply createdAt name offer -_id")
        .lean();
      if (!row) fail(404, "Check the email and tracking code.");
      const { name, offer, ...data } = row;
      ok(res, offer ? { ...data, name, offer: visibleOffer(row) } : data);
    },
  );
  router.post(
    "/public/offer",
    limit(20),
    body({ email, tracking: z.string().regex(/^[\w-]{32}$/), reference: id, accept: z.boolean() }),
    async (req, res) => {
      const { email, tracking, reference, accept } = req.body;
      const state = accept ? "Accepted" : "Released";
      const row = await Admission.findOneAndUpdate(
        {
          email,
          digest: digest(tracking),
          status: "Offered",
          "offer._id": reference,
          "offer.state": "Reserved",
          "offer.expires": { $gt: new Date() },
          "conversion.student": null,
        },
        { $set: { "offer.state": state, "offer.responded": new Date() }, $inc: { __v: 1 } },
        { returnDocument: "after" },
      )
        .select("offer")
        .lean();
      if (!row) fail(409, "Offer unavailable. Check the application status again.");
      ok(res, { offer: visibleOffer(row) });
    },
  );
  router.post(
    "/public/verify",
    limit(120),
    body({ code: z.string().regex(/^[ca]\.[a-f0-9]{24}\.[\w-]{43}$/) }),
    async (req, res) => {
      const [prefix, key, sig] = req.body.code.split(".");
      if (!timingSafeEqual(Buffer.from(sig), Buffer.from(signature(config, prefix, key))))
        fail(404, "Document unavailable.");
      if (prefix === "c") {
        const row = await Certificate.findById(key)
          .select("name subject issued status revoked -_id")
          .lean();
        if (!row) fail(404, "Document unavailable.");
        ok(res, row);
        return;
      }
      const row = await Allocation.findById(key).populate("student", "name active");
      if (!row?.issued) fail(404, "Pass unavailable.");
      const valid = row.student?.active && row.status === "Active" && row.due >= today();
      ok(res, {
        subject: row.kind + " · " + row.snapshot.code,
        name:
          row.student?.name
            ?.split(/\s+/)
            .map((x) => x[0])
            .join(".") || "—",
        issued: row.issued,
        due: row.due,
        status: valid ? "Valid" : "Inactive",
      });
    },
  );
}
const query = z.strictObject({
  view: z.enum(["admissions", "certificates", "schemes"]),
  round: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{1,32}$/)
    .optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  size: z.coerce.number().int().min(1).max(50).default(10),
  sort: z.enum(["createdAt", "name", "subject", "deadline", "amount"]).default("createdAt"),
  order: z.enum(["asc", "desc"]).default("desc"),
  filter: z
    .enum([
      "",
      "Submitted",
      "Reviewing",
      "Offered",
      "Declined",
      "Valid",
      "Revoked",
      "Open",
      "Closed",
    ])
    .optional(),
  q: z.string().trim().max(80).default(""),
});
export function registry(config) {
  const router = Router();
  router.use(permit("read"));
  router.use(registration);
  router.get(
    "/",
    (req, res, next) => {
      const result = query.safeParse(req.query);
      if (!result.success) fail(400, "Invalid filter.");
      req.options = result.data;
      return permit(
        { admissions: "review", certificates: "documents", schemes: "read" }[result.data.view],
      )(req, res, next);
    },
    async (req, res) => {
      const { view, page, size, q, filter, sort, order } = req.options;
      const Model = { admissions: Admission, certificates: Certificate, schemes: Scheme }[view];
      const student = req.user.role === "student";
      const where = {};
      if (Model === Certificate && student) where.student = req.user._id;
      if (Model === Scheme) {
        if (filter === "Open") Object.assign(where, { closed: false, deadline: { $gte: today() } });
        if (filter === "Closed") where.$or = [{ closed: true }, { deadline: { $lt: today() } }];
      } else if (filter) where.status = filter;
      if (q) {
        const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
        const fields =
          Model === Admission
            ? ["name", "subject", "email"]
            : Model === Scheme
              ? ["subject", "description"]
              : ["name", "subject"];
        where.$and = [{ $or: fields.map((k) => ({ [k]: regex })) }];
      }
      if (req.options.round) {
        if (Model !== Admission) fail(400, "Merit rounds only apply to admissions.");
        const [result] = await Admission.aggregate([
          {
            $match: { "merit.round": req.options.round, status: { $in: ["Reviewing", "Offered"] } },
          },
          {
            $project: {
              _id: 1,
              program: 1,
              name: 1,
              subject: 1,
              email: 1,
              status: 1,
              createdAt: 1,
              __v: 1,
              merit: 1,
              statement: 1,
              reply: 1,
              walkIn: 1,
              offer: 1,
              "conversion.student": 1,
              requiresAcceptance: 1,
            },
          },
          {
            $setWindowFields: {
              partitionBy: "$program",
              sortBy: { "merit.score": -1 },
              output: { rank: { $rank: {} } },
            },
          },
          { $match: where },
          {
            $facet: {
              items: [
                { $sort: { subject: 1, program: 1, rank: 1, _id: 1 } },
                { $skip: (page - 1) * size },
                { $limit: size },
              ],
              total: [{ $count: "n" }],
            },
          },
        ]);
        return ok(res, { items: result.items, total: result.total[0]?.n || 0, page, size });
      }
      const items = await Model.find(where)
        .sort({ [sort]: order === "asc" ? 1 : -1, _id: 1 })
        .skip((page - 1) * size)
        .limit(size)
        .lean();
      for (const row of items) {
        if (Model === Certificate) row.code = code(config, "c", row._id);
        if (Model === Scheme) row.status = row.closed || row.deadline < today() ? "Closed" : "Open";
      }
      ok(res, { items, total: await Model.countDocuments(where), page, size });
    },
  );
  router.get("/admissions/:id/options", permit("review"), async (req, res) => {
    if (!id.safeParse(req.params.id).success) fail(400, "Invalid application.");
    ok(res, await reviewOptions(req.params.id));
  });
  router.post(
    "/admissions/:id/offer",
    permit("review"),
    body({
      intake: id,
      through: z.iso.date(),
      version: z.number().int().nonnegative(),
      terms: line(10, 800),
      review: line(8, 300),
    }),
    async (req, res) => {
      if (!id.safeParse(req.params.id).success) fail(400, "Invalid application.");
      ok(res, await issueOffer(req.user, req.params.id, req.body));
    },
  );
  router.post("/pass", permit("documents"), body({ allocation: id }), async (req, res) => {
    const row = await Allocation.findOne({
      _id: req.body.allocation,
      status: "Active",
      due: { $gte: today() },
      ...(req.user.role === "student" ? { student: req.user._id } : {}),
    });
    if (!row) fail(404, "No active allocation.");
    ok(res, { code: code(config, "a", row.id) });
  });
  router.patch(
    "/admissions/:id/merit",
    permit("review"),
    body({
      version: z.number().int().nonnegative(),
      round: line(1, 32)
        .toUpperCase()
        .regex(/^[A-Z0-9_-]+$/),
      score: z.number().min(0).max(100).multipleOf(0.01),
      reference: line(8, 160),
    }),
    async (req, res) => {
      if (!id.safeParse(req.params.id).success) fail(400, "Invalid application.");
      const { version, ...input } = req.body;
      const merit = { ...input, reviewer: req.user._id };
      ok(
        res,
        await mutate(async () => {
          const result = await Admission.updateOne(
            {
              _id: req.params.id,
              status: "Reviewing",
              __v: version,
              "walkIn.operator": { $ne: req.user._id },
            },
            {
              $set: { merit },
              $push: { assessments: { ...merit, at: new Date() } },
              $inc: { __v: 1 },
            },
            { runValidators: true },
          );
          if (result.modifiedCount !== 1)
            fail(409, "Assessment changed or unavailable. Reload the list.");
          return { id: req.params.id };
        }),
      );
    },
  );
  router.patch(
    "/admissions/:id/review",
    permit("review"),
    body({
      version: z.number().int().nonnegative(),
      status: z.enum(["Reviewing", "Offered", "Declined"]),
      reply: line(5, 400),
    }),
    async (req, res) => {
      if (!id.safeParse(req.params.id).success) fail(400, "Invalid application.");
      const { status, version, reply } = req.body;
      ok(
        res,
        await mutate(async () => {
          const row = await Admission.findOneAndUpdate(
            {
              _id: req.params.id,
              "walkIn.operator": { $ne: req.user._id },
              __v: version,
              status: status === "Reviewing" ? "Submitted" : "Reviewing",
            },
            {
              $set: {
                reply,
                status,
                reviewer: req.user._id,
                ...(status === "Offered" ? { requiresAcceptance: true } : {}),
              },
              $inc: { __v: 1 },
            },
            { returnDocument: "after" },
          );
          if (!row) fail(409, "Application changed. Reload the list.");
          return { id: row.id };
        }),
      );
    },
  );
  router.post(
    "/certificates",
    permit("issue"),
    body({ email, subject: line(3, 100), description: line(5, 500) }),
    async (req, res) => {
      ok(
        res,
        await mutate(async () => {
          const user = await User.findOne({ email: req.body.email, role: "student", active: true });
          if (!user) fail(404, "Active student unavailable.");
          const row = await Certificate.create({
            student: user._id,
            name: user.name,
            issuer: req.user._id,
            subject: req.body.subject,
            description: req.body.description,
            issued: today(),
          });
          return { id: row.id };
        }),
        201,
      );
    },
  );
  router.post(
    "/schemes",
    permit("fund"),
    body({
      subject: line(3, 90),
      description: line(10, 500),
      deadline: z.iso.date().refine((d) => d >= today(), "Deadline has passed."),
      amount: z.number().int().positive().max(1000000000),
    }),
    async (req, res) => {
      ok(res, await mutate(() => Scheme.create({ ...req.body, issuer: req.user._id })), 201);
    },
  );
  for (const type of ["certificates", "schemes"]) {
    const cert = type === "certificates";
    router.patch(
      "/" + type + "/:id/close",
      permit(cert ? "issue" : "fund"),
      body({}),
      async (req, res) => {
        if (!id.safeParse(req.params.id).success) fail(400, "Invalid record.");
        ok(
          res,
          await mutate(async () => {
            const row = cert
              ? await Certificate.findOneAndUpdate(
                  { _id: req.params.id, status: "Valid" },
                  { $set: { status: "Revoked", revoked: today() } },
                )
              : await Scheme.findOneAndUpdate(
                  { _id: req.params.id, closed: false },
                  { $set: { closed: true } },
                );
            if (!row) fail(409, "Record already closed.");
            if (cert && (await DocumentRequest.exists({ certificate: row._id })))
              fail(409, "Revoke from Document requests with a reason.");
            return { id: row.id };
          }),
        );
      },
    );
  }
  const transitions = {
    Submitted: ["Reviewing"],
    Reviewing: ["Correction requested", "Approved", "Rejected"],
    "Correction requested": ["Submitted"],
    Approved: ["Issued"],
    Issued: ["Collected", "Revoked"],
    Collected: ["Revoked"],
  };
  const subjects = [
    "Bonafide",
    "Character",
    "Migration",
    "Transfer",
    "Provisional degree",
    "Transcript",
    "Fee structure",
    "No dues",
    "Duplicate ID",
  ];
  router.get("/requests", permit("documents"), async (req, res) => {
    const student = req.user.role === "student";
    const query = DocumentRequest.find(student ? { student: req.user._id } : {})
      .sort({ updatedAt: -1 })
      .limit(100);
    if (!student) query.populate("student", "name");
    const records = await query.lean();
    ok(res, {
      subjects,
      items: records.map((r) => ({
        id: r._id,
        name: r.student?.name,
        status: r.status,
        subject: r.subject,
        history: r.history.map(({ status, note, at }) => ({ status, note, at })),
        version: r.__v,
        actions: (transitions[r.status] || []).filter((v) => student === (v === "Submitted")),
      })),
    });
  });
  router.post(
    "/requests",
    permit("documents"),
    body({ subject: z.enum(subjects), note: line(5, 300) }),
    async (req, res) => {
      if (req.user.role !== "student") fail(403, "Students only.");
      ok(
        res,
        await mutate(async () => {
          const student = req.user._id,
            { subject, note } = req.body;
          if (
            await DocumentRequest.exists({
              student,
              subject,
              status: { $nin: ["Rejected", "Revoked", "Collected"] },
            })
          )
            fail(409, "You already have an open request.");
          const record = await DocumentRequest.create({
            student,
            subject,
            status: "Submitted",
            history: [{ status: "Submitted", actor: student, note }],
          });
          return { id: record.id };
        }),
        201,
      );
    },
  );
  router.patch(
    "/requests/:id",
    permit("documents"),
    body({ version: z.number().int().min(0), status: line(3, 40), note: line(5, 300) }),
    async (req, res) => {
      if (!id.safeParse(req.params.id).success) fail(400, "Invalid request.");
      const student = req.user.role === "student";
      const { status, note, version } = req.body;
      if (student !== (status === "Submitted")) fail(403, "Action unavailable.");
      ok(
        res,
        await mutate(async () => {
          const r = await DocumentRequest.findOne({
            _id: req.params.id,
            ...(student ? { student: req.user._id } : {}),
          });
          if (!r) fail(404, "Request unavailable.");
          if (r.__v !== version || !transitions[r.status]?.includes(status))
            fail(409, "Check the current status and reload.");
          if (status === "Issued") {
            const account = await User.findById(r.student);
            if (!account?.active) fail(409, "Student unavailable.");
            r.certificate = (
              await Certificate.create({
                student: r.student,
                name: account.name,
                subject: r.subject,
                description: note,
                issuer: req.user._id,
                issued: today(),
              })
            )._id;
          }
          if (status === "Revoked")
            await Certificate.updateOne(
              { _id: r.certificate },
              { $set: { status: "Revoked", revoked: today() } },
            );
          r.history.push({ status, note, actor: req.user._id });
          r.status = status;
          r.increment();
          await r.save();
          return { id: r.id };
        }),
      );
    },
  );
  return router;
}

import { SectionMove } from "../models/SectionMove.js";
import { Router } from "express";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { resources, Enrollment } from "../models/Academic.js";
import { forms, id, queryFor, searches } from "../config/academicValidation.js";
import {
  scope,
  populate,
  withProfiles,
  unused,
  prepare,
  savePerson,
  mutate,
  target,
} from "../services/registrar.js";
import { checkPermission } from "../middleware/auth.js";
import { ok, fail, validate } from "../utils/http.js";
export const registrar = Router();
const select = "name email role department active mustChangePassword createdAt updatedAt";
registrar.get("/profile", checkPermission("profile", "read"), async (req, res) => {
  const [user] = await withProfiles([
    await populate(resources.users.findById(req.user.id).select(select), "users").lean(),
  ]);
  const enrollment =
    req.user.role === "student"
      ? await populate(Enrollment.findOne({ student: req.user._id }), "enrollments").lean()
      : null;
  if (enrollment)
    enrollment.transfer = await SectionMove.findOne({
      enrollment: enrollment._id,
      status: "Scheduled",
    })
      .select("section effective -_id")
      .lean();
  ok(res, { ...user, enrollment });
});
function keyCheck(req, res, next) {
  if (!id.safeParse(req.params.id).success) fail(400, "Invalid record ID.");
  next();
}
for (const [key, Model] of Object.entries(resources)) {
  const permission = (action) => checkPermission(key, action);
  const route = "/" + key;
  registrar.get(route, permission("read"), async (req, res) => {
    const parsed = queryFor(key).safeParse(req.query);
    if (!parsed.success) fail(400, "Invalid page, sort or filters.");
    const { q, page, size, sort, order, ...filters } = parsed.data;
    const where = { $and: [await scope(req.user, key), filters] };
    if (q) {
      const literal = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      const options = searches[key].map((field) => ({ [field]: literal }));
      if (key === "enrollments") {
        const students = await resources.users.distinct("_id", {
          role: "student",
          ...(req.user.role === "hod" ? { department: req.user.department } : {}),
          $or: [{ name: literal }, { email: literal }],
        });
        options.push({ student: { $in: students } });
      }
      where.$and.push({ $or: options });
    }
    const cursor = populate(Model.find(where), key)
      .sort({ [sort]: order === "desc" ? -1 : 1, _id: 1 })
      .skip((page - 1) * size)
      .limit(size);
    if (key === "users") cursor.select(select);
    const [rows, total] = await Promise.all([cursor.lean(), Model.countDocuments(where)]);
    if (key === "enrollments" && req.user.role === "hod") {
      const moves = await SectionMove.find({
        department: req.user.department,
        enrollment: { $in: rows.map((r) => r._id) },
      })
        .sort({ _id: -1 })
        .select("enrollment section effective status decision")
        .lean();
      const latest = new Map();
      for (const m of moves)
        if (!latest.has(String(m.enrollment))) latest.set(String(m.enrollment), m);
      for (const row of rows) row.transfer = latest.get(String(row._id));
    }
    ok(res, { items: key === "users" ? await withProfiles(rows) : rows, total, page, size });
  });
  for (const method of ["post", "patch"]) {
    const create = method === "post";
    registrar[method](
      route + (create ? "" : "/:id"),
      permission(create ? "create" : "update"),
      ...(create ? [] : [keyCheck]),
      validate(forms[key]),
      async (req, res) => {
        const temporaryPassword =
          create && key === "users" ? randomBytes(15).toString("base64url") : undefined;
        const passwordHash = temporaryPassword
          ? await bcrypt.hash(temporaryPassword, 12)
          : undefined;
        const result = await mutate(async () => {
          const current = create ? null : await target(key, req.params.id, req.user);
          const data = await prepare(key, req.body, req.user, current);
          const record =
            key === "users"
              ? await savePerson(data, current, passwordHash)
              : current
                ? await current.set(data).save()
                : await Model.create(data);
          return { id: record.id, temporaryPassword };
        });
        ok(res, result, create ? 201 : 200);
      },
    );
  }
  registrar.delete(
    route + "/:id",
    permission("delete"),
    keyCheck,
    validate(z.strictObject({})),
    async (req, res) => {
      await mutate(async () => {
        const record = await target(key, req.params.id, req.user);
        await unused(key, record._id);
        if (key === "users") {
          record.active = false;
          record.credentialVersion++;
          record.resetHash = undefined;
          record.resetRequestedAt = undefined;
          await record.save();
        } else await record.deleteOne();
      });
      ok(res, { id: req.params.id });
    },
  );
}
registrar.post(
  "/users/:id/restore",
  checkPermission("users", "update"),
  keyCheck,
  validate(z.strictObject({})),
  async (req, res) => {
    await mutate(async () => {
      const person = await target("users", req.params.id, req.user);
      person.active = true;
      await person.save();
    });
    ok(res, { id: req.params.id });
  },
);

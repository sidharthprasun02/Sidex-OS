import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import express from "express";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createApp } from "../app.js";
import { within } from "../config/tenant.js";
import { User } from "../models/User.js";
import { seedAccounts } from "./accounts.js";
import { seedTeaching } from "./teaching.js";
import { seedOperations } from "./operations.js";
import { Admission } from "../models/Registry.js";
import { Course, Enrollment, StudentProfile, Program } from "../models/Academic.js";
import { FeePlan } from "../models/Operations.js";
import { Intake, Duty } from "../models/Duty.js";
export async function colleges(persistent = false) {
  if (process.env.NODE_ENV === "production" || process.env.RENDER)
    throw Error("Only local demos allowed");
  const dist = fileURLToPath(new URL("../../client/dist/synthetic/", import.meta.url));
  const index = await readFile(join(dist, "index.html"), "utf8");
  const dbPath = join(homedir(), ".sidex-synthetic-v1");
  if (persistent) await mkdir(dbPath, { recursive: true });
  const db = await MongoMemoryReplSet.create({
    instanceOpts: persistent ? [{ port: 27947, dbPath }] : [{}],
    replSet: { count: 1, ip: "127.0.0.1", storageEngine: "wiredTiger" },
  });
  const servers = [],
    campuses = [];
  async function stop() {
    for (const server of servers) await new Promise((r) => server.close(r));
    await mongoose.disconnect();
    await db.stop({ doCleanup: !persistent, force: false });
  }
  try {
    await mongoose.connect(db.getUri("sidex_control_demo"));
    for (const [n, name] of ["Maple", "Cedar"].entries()) {
      const tenant = {
        _id: String(n + 1).repeat(24),
        disabled: [],
        start: "2020-01-01",
        expiry: "2099-12-31",
        studentLimit: 500,
        facultyLimit: 50,
      };
      const credentials = {};
      await within(tenant, async () => {
        const marker = mongoose.connection.db.collection("demo_initialised");
        if (await marker.findOne({ _id: name })) return;
        if (await User.exists({})) throw Error("Unknown or interrupted fixture. Refusing to seed.");
        await seedAccounts((role, email, password) => {
          credentials[role] = { email: role + "@" + name.toLowerCase() + ".test", password };
        });
        await seedTeaching();
        await seedOperations();
        for (const [role, account] of Object.entries(credentials))
          await User.updateOne({ role }, { email: account.email });
        const program = await Program.findOne({ code: "BTECH-CS" });
        const issuer = await User.findOne({ role: "super_admin" });
        const holder = await User.findOne({ role: "accountant" });
        await Duty.create({
          holder: holder._id,
          issuer: issuer._id,
          department: program.department,
          duty: "finance_enrolment",
          start: new Date(),
          expiry: new Date(Date.now() + 30 * 86400000),
          reason: "Synthetic intake demonstration",
        });
        const teacher = await User.findOne({ role: "faculty" });
        const office = await User.findOne({ role: "admin" });
        for (const duty of ["dean", "registrar", "vice_chancellor", "chancellor"]) {
          await Duty.create({
            duty,
            holder: duty === "dean" ? teacher._id : office._id,
            issuer: issuer._id,
            ...(duty === "dean" ? { department: program.department } : {}),
            start: new Date(),
            expiry: new Date(Date.now() + 30 * 86400000),
            reason: "Synthetic reporting demonstration",
          });
        }
        await Admission.create({
          name: "Riya Example",
          email: "applicant@" + name.toLowerCase() + ".test",
          program: program._id,
          subject: program.name,
          status: "Offered",
          statement: "Synthetic application",
          digest: randomBytes(32).toString("hex"),
          reviewer: issuer._id,
        });
        const plan = await FeePlan.create({
          title: "Tuition",
          program: program._id,
          batch: 2026,
          semester: 1,
          author: issuer._id,
          lines: [{ label: "Tuition", amount: 1000000 }],
          dates: ["2027-01-10"],
        });
        await Intake.create({ plan: plan._id, section: "A", capacity: 60, issuer: issuer._id });
        const cohort = {
          program: program._id,
          department: program.department,
          batch: 2026,
          semester: 1,
        };
        const sample = await User.create({
          name: "Leela Example",
          email: "transfer@" + name.toLowerCase() + ".test",
          role: "student",
          department: program.department,
          passwordHash: "disabled-fixture",
        });
        await StudentProfile.create({ user: sample._id });
        await Enrollment.create({
          ...cohort,
          student: sample._id,
          section: "X",
          rollNumber: "MOVE001",
        });
        for (const section of ["X", "Y"])
          await Course.create({
            ...cohort,
            section,
            code: "ZZ101",
            name: "Design practicum",
            credits: 2,
            faculty: teacher._id,
          });
        await Intake.create({ plan: plan._id, section: "Y", capacity: 1, issuer: issuer._id });
        await marker.insertOne({ _id: name });
      });
      const root = express(),
        port = 4176 + n,
        origin = "http://127.0.0.1:" + port;
      const api = createApp({
        CLIENT_ORIGIN: origin,
        JWT_SECRET: randomBytes(48).toString("hex"),
        production: false,
        disposableDemo: true,
      });
      root.use((req, res, next) => {
        if (
          req.get("host") !== new URL(origin).host ||
          (req.get("origin") && req.get("origin") !== origin)
        )
          return res.sendStatus(403);
        res.setHeader(
          "Content-Security-Policy",
          "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'",
        );
        if (/^\/(api|health|ready|live)(\/|$)/i.test(req.path))
          return within(tenant, () => api(req, res));
        next();
      });
      root.get("/index.html", (req, res, next) => {
        req.url = "/";
        next();
      });
      root.use(
        express.static(dist, {
          index: false,
          setHeaders: (res) => res.set("Cache-Control", "no-store"),
        }),
      );
      root.get(/.*/, (_, res) =>
        res
          .type("html")
          .send(
            index.replace(
              "<body>",
              '<body><aside style="position:fixed;bottom:0;right:0;z-index:9999;background:#142749;color:white;padding:3px 12px;pointer-events:none">' +
                name +
                " · Synthetic demo · No real payments</aside>",
            ),
          ),
      );
      const server = await new Promise((resolve, reject) => {
        const s = root.listen(port, "127.0.0.1", () => resolve(s));
        s.on("error", reject);
      });
      servers.push(server);
      campuses.push({ origin, credentials });
    }
    return { stop, campuses };
  } catch (e) {
    await stop();
    throw e;
  }
}

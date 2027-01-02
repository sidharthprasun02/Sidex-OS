// Local, disposable smoke measurements. No external URI, server or credentials accepted.
import { fork } from "node:child_process";
const servicePool = process.argv.includes("--service-pool")
  ? Number(process.env.MONGO_POOL_SIZE ?? 10)
  : null;
if (servicePool !== null && (!Number.isInteger(servicePool) || servicePool < 1 || servicePool > 30))
  throw Error("MONGO_POOL_SIZE must be 1 to 30");
const bounded = process.argv.includes("--bounded");
const endurance = process.argv.includes("--endurance");
const smoke = process.argv.includes("--renewal-smoke");
const sustained = process.argv.includes("--sustained");
const minutes = sustained
  ? 12
  : endurance
    ? 120
    : process.argv.includes("--extended")
      ? 6
      : process.argv.includes("--soak")
        ? 3
        : 1;
const duration = minutes * 60000;
const isolated = process.argv.includes("--isolated");
if ((bounded || servicePool) && !isolated)
  throw Error("Use --isolated with --bounded or --service-pool");
if ((isolated || duration > 60000) && !process.argv.includes("--mixed"))
  throw Error("Use --mixed with --isolated, --soak or --extended");
import os from "node:os";
import { connection, control, within } from "./config/tenant.js";
import { platformIndexes } from "./routes/platform.js";
const multi = process.argv.includes("--two-colleges");
if (multi && !process.argv.includes("--mixed")) throw Error("Use --mixed with --two-colleges");

import { Agent } from "node:http";
import { once } from "node:events";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { createApp } from "./app.js";
import {
  initAcademic,
  Department,
  Program,
  Course,
  Enrollment,
  numberFor,
} from "./models/Academic.js";
import { User } from "./models/User.js";
import { Mark, Attendance, RegisterClock, RegisterChange } from "./models/Teaching.js";
import { Invoice, Audit } from "./models/Operations.js";
import { mutationStats } from "./services/registrar.js";
import { issue, randomToken } from "./services/session.js";
process.env.NODE_ENV = "test";
const config = {
  CLIENT_ORIGIN: "http://127.0.0.1:5174",
  JWT_SECRET: randomToken(),
  production: false,
  MULTI_TENANT: multi,
  PLATFORM_ORIGIN: "https://operator.example.test",
  PLATFORM_SECRET: randomToken(),
  PLATFORM_BASE: "example.test",
  PLATFORM_EMAIL: "operator@example.test",
};
const app = createApp(config);
const stages = [
  [1000, 10],
  [5000, 50],
  [10000, 100],
  [15000, 250],
  [30000, 500],
];
const max = Number(process.argv[2] || 1000);
if (!stages.some(([n]) => n === max)) throw Error("Choose 1000, 5000, 10000, 15000 or 30000");
if ((endurance || smoke) && (!multi || !isolated || max !== 10000 || (endurance && smoke)))
  throw Error("Use 10000 --mixed --two-colleges --isolated for the 200-client renewal test");
const uneven = process.argv.includes("--uneven");
if (uneven && (!multi || (max !== 15000 && !endurance && !smoke)))
  throw Error("Use 15000 --mixed --two-colleges with --uneven, or 10000 with a renewal test");
if (
  sustained &&
  (!uneven ||
    endurance ||
    smoke ||
    !isolated ||
    process.argv.includes("--soak") ||
    process.argv.includes("--extended"))
)
  throw Error("Use --sustained with isolated uneven traffic and no other duration flag");
const misses = [];
const windowMisses = [];
const start = performance.now();
const db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
// Default retains the historical Supertest baseline. A single loopback listener
// isolates the cost of creating a separate HTTP server for every request.
let listener, child;
function exchange(message) {
  return new Promise((resolve, reject) => {
    function cleanup() {
      child.off("exit", fail);
      child.off("message", receive);
      child.off("error", fail);
    }
    function fail() {
      cleanup();
      reject(Error("Benchmark API terminated"));
    }
    function receive(data) {
      cleanup();
      resolve(data);
    }
    child.once("exit", fail).once("message", receive).once("error", fail);
    child.send(message);
  });
}
const clients = [];
try {
  if (!isolated && (process.argv.includes("--shared-http") || process.argv.includes("--mixed"))) {
    listener = app.listen({ port: 0, host: "127.0.0.1", backlog: 2048 });
    await once(listener, "listening");
  }
  let endpoint = listener ? "http://127.0.0.1:" + listener.address().port : app;
  await mongoose.connect(db.getUri(multi ? "sidex_control_bench" : "sidex_disposable_bench"), {
    maxPoolSize: 50,
    ...(multi ? { autoCreate: false, autoIndex: false } : {}),
  });
  const colleges = multi
    ? ["north", "south"].map((name, i) => ({
        _id: String(i + 1).repeat(24),
        domain: name + ".example.test",
        name,
        disabled: [],
        status: "active",
        start: "2020-01-01",
        expiry: "2099-12-31",
        storageMB: endurance ? 4096 : 2048,
      }))
    : [];
  if (multi) {
    await platformIndexes();
    await control("institutions").insertMany(colleges);
  } else await initAcademic();
  if (isolated) {
    child = fork(new URL("./benchmarkApi.mjs", import.meta.url), [], {
      execArgv: bounded ? ["--max-old-space-size=288", "--max-semi-space-size=24"] : [],
    });
    const port = await exchange({
      uri: db.getUri(multi ? "sidex_control_bench" : "sidex_disposable_bench"),
      config,
      minutes,
      servicePool,
      colleges,
    });
    endpoint = "http://127.0.0.1:" + port;
  }
  function barrier(command) {
    let count = 0;
    const { promise, resolve } = Promise.withResolvers();
    return () => {
      if (++count === (multi ? 2 : 1)) resolve(child ? exchange(command) : undefined);
      return promise;
    };
  }
  const ready = barrier("start"),
    finished = barrier("end");
  const waits = [];
  mongoose.connection.getClient().on("connectionCheckedOut", (e) => waits.push(e.durationMS));
  async function campus(tenant, campusIndex) {
    const origin = tenant ? "https://" + tenant.domain : config.CLIENT_ORIGIN;
    const programCode = tenant ? tenant.name.toUpperCase() : "BENCH";
    const billPrefix = tenant ? tenant.name + " bill " : "Bill ";
    const external = 50 + campusIndex;
    const makeRequest = (index, method, path) => {
      if (multi) index = index * 2 + campusIndex;
      const r = request(endpoint)[method](path);
      if (multi && path !== "/health") r.set("Origin", origin);
      if (!listener && !child) return r;
      clients[index] ??= new Agent({ keepAlive: true, maxSockets: 1 });
      return r.agent(clients[index]).set("Connection", "keep-alive");
    };
    async function warmSockets(n) {
      // Open one socket per simulated user in small waves before the measured burst.
      if (!listener && !child) return;
      for (let i = 0; i < n; i += 32)
        await Promise.all(
          Array.from({ length: Math.min(32, n - i) }, (_, offset) =>
            makeRequest(i + offset, "get", "/health").expect(200),
          ),
        );
    }
    const mongo = connection().db;
    console.log(
      JSON.stringify({
        listener: child ? "isolated" : listener ? "shared-loopback" : "per-request",
        cpu: os.cpus()[0].model,
        cores: os.cpus().length,
        ramGiB: Math.round(os.totalmem() / 2 ** 30),
        node: process.version,
        startupMs: Math.round(performance.now() - start),
      }),
    );
    const dept = await Department.create({ code: "SYN", name: "Synthetic" });
    const p = await Program.create({
      code: programCode,
      name: "Synthetic program",
      semesters: 8,
      department: dept._id,
    });
    const cohort = { program: p._id, department: dept._id, semester: 1, batch: 2026 };
    const person = (name, role) => ({
      name,
      email: name + "@load.test",
      role,
      department: dept._id,
      mustChangePassword: false,
      passwordHash: "no-login",
    });
    const teacher = await User.create(person("teacher", "faculty"));
    let rotations = 0;
    async function token(u) {
      let cookie;
      const issued = await issue(
        {
          cookie(name, value) {
            cookie = name + "=" + value;
          },
        },
        u,
        config,
      );
      return { cookie, access: issued.accessToken, id: u.id };
    }
    async function renew(auth) {
      if (auth.pending) return auth.pending;
      if (performance.now() < auth.next) return;
      auth.pending = (async () => {
        const response = await request(endpoint)
          .post("/api/auth/refresh")
          .set("Origin", origin)
          .set("Cookie", auth.cookie)
          .send({})
          .timeout(30000);
        const data = response.body.data;
        const cookie = response.headers["set-cookie"]?.[0]?.split(";")[0];
        if (
          response.status !== 200 ||
          !cookie ||
          cookie === auth.cookie ||
          !data?.accessToken ||
          data.user?.id !== auth.id ||
          data.user?.institution !== tenant._id
        )
          throw Error("Synthetic session renewal failed: " + response.status);
        auth.cookie = cookie;
        auth.access = data.accessToken;
        auth.rotations = (auth.rotations ?? 0) + 1;
        auth.next = performance.now() + 13 * 60000;
        rotations++;
      })().finally(() => {
        delete auth.pending;
      });
      return auth.pending;
    }
    const staff = await token(teacher);
    const students = [],
      courses = [],
      tokens = [];
    function percentile(values, p) {
      return values.slice().sort((a, b) => a - b)[Math.ceil(values.length * p) - 1] ?? null;
    }
    for (const [size, clientsPerCollege] of stages) {
      const concurrency =
        uneven && size === max
          ? campusIndex === 0
            ? (clientsPerCollege * 14) / 10
            : (clientsPerCollege * 6) / 10
          : clientsPerCollege;
      if (size > max) break;
      while (courses.length * 60 < size) {
        const section = "S" + courses.length;
        courses.push(
          await Course.create({
            ...cohort,
            name: "Synthetic class",
            code: "CS101",
            section,
            credits: 3,
            faculty: teacher._id,
          }),
        );
      }
      while (students.length < size) {
        const base = students.length;
        const users = await User.insertMany(
          Array.from({ length: Math.min(500, size - base) }, (_, i) =>
            person("s" + (base + i), "student"),
          ),
        );
        const course = (i) => courses[Math.floor((base + i) / 60)];
        await Enrollment.insertMany(
          users.map((u, i) => ({
            ...cohort,
            section: course(i).section,
            student: u._id,
            rollNumber: u.name.toUpperCase(),
            erpNumber: numberFor(u._id),
          })),
        );
        await Invoice.insertMany(
          users.map((u) => ({
            student: u._id,
            title: billPrefix + u.name,
            amount: 5000,
            due: "2099-01-01",
          })),
        );
        await Mark.insertMany(
          users.map((u, i) => ({
            student: u._id,
            course: course(i)._id,
            internal: (base + i) % 30,
            external,
            updatedBy: teacher._id,
          })),
        );
        students.push(
          ...users.map(({ id, name, credentialVersion, role }) => ({
            id,
            name,
            credentialVersion,
            role,
          })),
        );
      }
      while (tokens.length < concurrency) tokens.push(await token(students[tokens.length]));
      async function exercise(path, i, period, counts, date = "2026-01-01", client = i) {
        const t = performance.now();
        let r;
        for (let attempt = 0; attempt <= 5; attempt++) {
          r = period
            ? await makeRequest(client, "post", "/api/attendance")
                .set("Origin", origin)
                .auth(staff.access, { type: "bearer" })
                .send({
                  course: courses[i].id,
                  date,
                  period,
                  rows: students
                    .slice(i * 60, i * 60 + 60)
                    .map((u) => ({ student: u.id, version: null, status: "Present" })),
                })
            : await makeRequest(i, "get", "/api/" + path).auth(tokens[i].access, {
                type: "bearer",
              });
          if (!period || r.status !== 503 || r.body.error?.code !== "REGISTER_BUSY") break;
          counts.busyResponses++;
          if (attempt === 5) break;
          await new Promise((resolve) => setTimeout(resolve, 300 * 2 ** attempt + (i % 50) * 10));
        }
        const valid =
          r.status === 200 &&
          (path !== "dashboard" ||
            (r.body.data.day?.enrollment?.rollNumber === students[i].name.toUpperCase() &&
              r.body.data.day.enrollment.program?.code === programCode)) &&
          (path !== "marks/mine" ||
            (r.body.data.items.length === 1 &&
              r.body.data.items[0].total === external + (i % 30) &&
              r.body.data.items[0]._id === courses[Math.floor(i / 60)].id)) &&
          (path !== "fees" ||
            (r.body.data.items.length === 1 &&
              r.body.data.items[0]?.title === billPrefix + students[i].name &&
              r.body.data.items[0].student._id === students[i].id));
        return {
          ms: Math.round(performance.now() - t),
          error: valid ? null : r.body.error?.message || "Incorrect response",
        };
      }
      async function run(path, n, period) {
        await warmSockets(n);
        waits.length = 0;
        const before = mutationStats.retries;
        const begin = performance.now();
        const counts = { busyResponses: 0 };
        const results = await Promise.all(
          Array.from({ length: n }, async (_, i) => {
            return exercise(path, i, period, counts);
          }),
        );
        const elapsed = performance.now() - begin;
        const times = results.map((r) => r.ms),
          errors = results.filter((r) => r.error);
        const written = period
          ? await Attendance.countDocuments({ period, status: "Present" })
          : undefined;
        if (errors.length)
          throw Error(
            JSON.stringify({
              size,
              path,
              n,
              busyResponses: counts.busyResponses,
              errors: errors.length,
              first: errors[0].error,
              written,
            }),
          );
        if (period) {
          const clocks = await RegisterClock.find({ period }).lean();
          const changes = await RegisterChange.find({
            register: { $in: clocks.map((c) => c._id) },
          }).lean();
          const byClock = new Map(changes.map((c) => [String(c.register), c]));
          const received = await Attendance.find({ period }).select("student course").lean();
          const pairs = new Set(received.map((r) => r.course + ":" + r.student));
          if (
            clocks.length !== n ||
            changes.length !== n ||
            (await Audit.countDocuments({
              actor: teacher._id,
              resource: "attendance",
              action: "save",
              count: 60,
            })) !== stages.filter(([s]) => s <= size).reduce((sum, [, count]) => sum + count, 0)
          )
            throw Error("Register or audit count mismatch");
          for (const clock of clocks) {
            const i = courses.findIndex((c) => c._id.equals(clock.course));
            const roster = new Set(clock.roster.map(String));
            const edits = byClock.get(String(clock._id));
            if (
              i < 0 ||
              i >= n ||
              !clock.teacher.equals(teacher._id) ||
              clock.lockedAt - clock.firstMarkedAt !== 86400000 ||
              roster.size !== 60 ||
              edits?.changes.length !== 60 ||
              !students
                .slice(i * 60, i * 60 + 60)
                .every((u) => roster.has(u.id) && pairs.has(clock.course + ":" + u.id))
            )
              throw Error("Incorrect roster, attendance, actor or lock");
          }
        }
        const targetMs = period ? 1500 : path === "dashboard" ? 1000 : 500;
        const p95 = percentile(times, 0.95);
        // Single-request probes measure startup and are excluded from warm targets.
        if (n > 1 && p95 >= targetMs) misses.push({ size, path, n, p95, targetMs });
        const stats = await mongo.stats();
        console.log(
          JSON.stringify({
            size,
            path,
            n,
            perSecond: +((n * 1000) / elapsed).toFixed(1),
            p50: percentile(times, 0.5),
            p95,
            targetMs: n > 1 ? targetMs : undefined,
            latencyPassed: n > 1 ? p95 < targetMs : undefined,
            p99: percentile(times, 0.99),
            errors: errors.length,
            firstError: errors[0]?.error,
            busyResponses: counts.busyResponses,
            retries: mutationStats.retries - before,
            rssMiB: Math.round(process.memoryUsage().rss / 2 ** 20),
            poolWaitP95: percentile(waits, 0.95),
            dataMiB: +(stats.dataSize / 2 ** 20).toFixed(1),
            indexMiB: +(stats.indexSize / 2 ** 20).toFixed(1),
            logicalBytes: stats.dataSize + stats.indexSize,
            collections: stats.collections,
            written,
          }),
        );
        if (errors.length || (period && written !== n * 60))
          throw Error("Stop after an incorrect response or write");
      }
      if (process.argv.includes("--mixed")) {
        if (size !== max) continue;
        await warmSockets(concurrency);
        if (multi) {
          const wrongOrigin = "https://" + colleges[1 - campusIndex].domain;
          for (const path of ["dashboard", "marks/mine", "fees"]) {
            await request(endpoint)
              .get("/api/" + path)
              .set("Origin", wrongOrigin)
              .auth(tokens[0].access, { type: "bearer" })
              .expect(401);
          }
        }
        await ready();
        const paths = ["dashboard", "fees", "marks/mine", "attendance"];
        const samples = paths.map(() => Array.from({ length: minutes }, () => []));
        const counts = { busyResponses: 0 };
        waits.length = 0;
        const initialRetries = mutationStats.retries;
        const expected = new Map();
        const startTime = performance.now();
        if (endurance || smoke) {
          [staff, ...tokens].forEach((auth, i) => {
            auth.next = startTime + (smoke ? 0 : (4 + (9 * i) / concurrency) * 60000);
          });
        }
        let peak = process.memoryUsage().rss;
        const monitor = setInterval(() => {
          peak = Math.max(peak, process.memoryUsage().rss);
        }, 500);
        let progress;
        if (endurance || sustained)
          progress = setInterval(
            () =>
              console.log(
                JSON.stringify({
                  college: tenant.name,
                  minutesElapsed: Math.floor((performance.now() - startTime) / 60000),
                  rotations,
                  registers: ticket,
                }),
              ),
            300000,
          );
        const fullCourses = Math.floor(size / 60);
        let ticket = 0;
        try {
          await Promise.all(
            Array.from({ length: concurrency }, async (_, i) => {
              let round = 0;
              if (endurance) await new Promise((resolve) => setTimeout(resolve, i * 15));
              do {
                const minute = Math.min(
                  minutes - 1,
                  Math.floor((performance.now() - startTime) / 60000),
                );
                const op = (round++ + i) % 20;
                const slot = op === 0 ? 3 : op % 3;
                if (endurance || smoke) await renew(slot === 3 ? staff : tokens[i]);
                let period, date;
                if (slot === 3) {
                  const id = ticket++;
                  period = 1 + (Math.floor(id / fullCourses) % 16);
                  date = new Date(Date.UTC(2025, 11, 29 - 7 * Math.floor(id / (16 * fullCourses))))
                    .toISOString()
                    .slice(0, 10);
                  expected.set(
                    [date, period, courses[id % fullCourses].id].join("/"),
                    id % fullCourses,
                  );
                  const result = await exercise(
                    "attendance",
                    id % fullCourses,
                    period,
                    counts,
                    date,
                    i,
                  );
                  if (result.error) throw Error(result.error);
                  samples[slot][minute].push(result.ms);
                } else {
                  const result = await exercise(paths[slot], i, null, counts);
                  if (result.error) throw Error(result.error);
                  samples[slot][minute].push(result.ms);
                }
                if (endurance) await new Promise((resolve) => setTimeout(resolve, 1500));
              } while (performance.now() - startTime < duration);
            }),
          );
        } finally {
          clearInterval(monitor);
          clearInterval(progress);
        }
        if (
          (endurance || smoke) &&
          [staff, ...tokens].some((auth) => (auth.rotations ?? 0) < (endurance ? 9 : 1))
        )
          throw Error("Missing session rotations");
        const elapsed = performance.now() - startTime;
        const api = await finished();
        if (!campusIndex && api?.apiPeakMiB >= 512)
          misses.push({ path: "apiRSS", peakMiB: api.apiPeakMiB, targetMiB: 512 });
        const poolWaitP95 = percentile(waits, 0.95),
          retries = mutationStats.retries - initialRetries;
        if (
          expected.size !== ticket ||
          (await Audit.countDocuments({
            resource: "attendance",
            action: "save",
            actor: teacher._id,
            count: 60,
          })) !== ticket ||
          (await RegisterChange.countDocuments({ revision: 1 })) !== ticket ||
          (await Attendance.countDocuments()) !== ticket * 60
        )
          throw Error("Mixed save count mismatch");
        // Stream the verification scan and keep only one 60-bit mask per register.
        const positions = new Map(students.map((u, i) => [u.id, i]));
        const remaining = new Map();
        const full = (1n << 60n) - 1n;
        for await (const clock of RegisterClock.find().lean().cursor()) {
          const key = [clock.date, clock.period, clock.course].join("/");
          const index = expected.get(key);
          if (
            index === undefined ||
            remaining.has(key) ||
            !clock.teacher.equals(teacher._id) ||
            clock.lockedAt - clock.firstMarkedAt !== 86400000 ||
            clock.roster.length !== 60 ||
            new Set(clock.roster.map(String)).size !== 60 ||
            !clock.roster.every((id) => Math.floor(positions.get(String(id)) / 60) === index)
          )
            throw Error("Roster mismatch");
          remaining.set(key, full);
        }
        if (remaining.size !== ticket) throw Error("Missing register");
        for await (const row of Attendance.find()
          .select("course date period student status updatedBy")
          .lean()
          .cursor()) {
          const key = [row.date, row.period, row.course].join("/");
          const pos = positions.get(String(row.student));
          const mask = remaining.get(key);
          if (
            row.status !== "Present" ||
            !row.updatedBy.equals(teacher._id) ||
            !mask ||
            Math.floor(pos / 60) !== expected.get(key)
          )
            throw Error("Incorrect mixed row");
          const bit = 1n << BigInt(pos % 60);
          if (!(mask & bit)) throw Error("Duplicate attendance");
          remaining.set(key, mask ^ bit);
        }
        if ([...remaining.values()].some(Boolean)) throw Error("Missing attendance");
        const stats = await mongo.stats();
        for (const [i, path] of paths.entries()) {
          const times = samples[i].flat(),
            targetMs = [1000, 500, 500, 1500][i],
            p95 = percentile(times, 0.95);
          if (samples[i].some((window) => !window.length))
            throw Error("Missing operation in a measured minute");
          if (p95 >= targetMs) misses.push({ college: tenant?.name, path, p95, targetMs });
          const perMinute = samples[i].map((window, index) => {
            const p95 = percentile(window, 0.95);
            if (p95 >= targetMs)
              windowMisses.push({ college: tenant?.name, path, minute: index + 1, p95, targetMs });
            return { n: window.length, p95 };
          });
          console.log(
            JSON.stringify({
              size,
              concurrency,
              path,
              college: tenant?.name,
              rotations,
              thinkMs: endurance ? 1500 : 0,
              samples: times.length,
              perMinute,
              elapsedMs: Math.round(elapsed),
              throughput: +((times.length * 1000) / elapsed).toFixed(1),
              p50: percentile(times, 0.5),
              p95,
              p99: percentile(times, 0.99),
              poolWaitP95,
              retries,
              ...(api
                ? { ...api, bounded, driverPeakMiB: Math.ceil(peak / 2 ** 20) }
                : { peakMiB: Math.ceil(peak / 2 ** 20) }),
              dataMiB: +(stats.dataSize / 2 ** 20).toFixed(1),
              indexMiB: +(stats.indexSize / 2 ** 20).toFixed(1),
              logicalBytes: stats.dataSize + stats.indexSize,
              collections: stats.collections,
              busy: counts.busyResponses,
              written: ticket * 60,
            }),
          );
        }
        continue;
      }
      await run("dashboard", 1);
      for (const path of ["dashboard", "fees", "marks/mine"]) await run(path, concurrency);
      await run("attendance", concurrency, stages.findIndex(([s]) => s === size) + 1);
    }
  }
  if (multi) await Promise.all(colleges.map((t, index) => within(t, () => campus(t, index))));
  else await campus(null, 0);
  console.log(JSON.stringify({ latencyMisses: misses, windowMisses }));
  const strictWindows = process.argv.includes("--strict-windows");
  if (
    (misses.length && (strictWindows || process.argv.includes("--strict"))) ||
    (strictWindows && windowMisses.length)
  )
    process.exitCode = 2;
} finally {
  for (const client of clients) client?.destroy();
  if (child?.connected) {
    const stopped = once(child, "exit");
    child.send("close");
    await stopped;
  }
  if (listener?.listening) await new Promise((resolve) => listener.close(resolve));
  await mongoose.disconnect();
  await db.stop();
}

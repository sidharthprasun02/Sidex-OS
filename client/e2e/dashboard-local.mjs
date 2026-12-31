import { chromium } from "playwright-core";
import { preview } from "vite";
import assert from "node:assert/strict";
import { permissions } from "../../server/config/permissions.js";
import { focus } from "../src/pages/home.js";
import console from "node:console";
const host = "http://127.0.0.1:5197";
const server = await preview({ preview: { port: 5197, host: "127.0.0.1", strictPort: true } });
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const role of Object.keys(permissions)) {
    const p = await browser.newPage({ serviceWorkers: "block" });
    p.setDefaultTimeout(5000);
    const errors = [];
    let guest = false,
      brand = {
        name: "Example Institute",
        code: "EI",
        currency: "INR",
        timeZone: "Asia/Kolkata",
        accent: "#0066e8",
        secondary: "#0056c7",
        contact: "Office hours",
        email: "office@example.test",
        website: "",
        campus: "North campus",
        address: "",
        affiliation: "",
        favicon: "",
        logo: "",
      };
    let profile = {},
      programs = [];
    const department = { _id: "a".repeat(24), code: "CS", name: "Computing" };

    p.on("pageerror", (err) => errors.push(err.message));
    await p.route("**/*", (route) => {
      const url = new globalThis.URL(route.request().url());
      if (url.origin !== host) return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      const user = {
        id: role,
        name: "Sample User",
        email: role + "@example.test",
        role,
        permissions: permissions[role],
        managedRoles: ["faculty", "student"],
      };
      const reply = (data) => route.fulfill({ json: { success: true, data } });
      if (url.pathname.endsWith("/attendance/mine"))
        return reply({
          policy: { attendanceMinimum: 75 },
          totals: [],
          low: 0,
          total: 1,
          page: 1,
          size: 20,
          items: [
            {
              _id: "one",
              code: "CS",
              name: "Computing",
              semester: 1,
              present: 3,
              absent: 1,
              held: 4,
              excused: 1,
              percent: 75,
            },
          ],
          calendar: {
            overall: { present: 3, held: 4, excused: 1, percent: 75 },
            days: [
              { date: "2026-01-10", present: 1, absent: 0, excused: 0 },
              { date: "2026-01-11", present: 0, absent: 1, excused: 1 },
              { date: "2026-02-05", present: 2, absent: 0, excused: 0 },
            ],
          },
        });
      if (url.pathname.endsWith("/public/branding")) return reply(brand);
      if (guest && url.pathname.endsWith("/refresh"))
        return route.fulfill({ status: 401, json: { success: false } });
      if (url.pathname.endsWith("/settings/institution")) {
        if (route.request().method() === "PATCH") brand = route.request().postDataJSON().profile;
        return reply({
          revision: 1,
          profile: brand,
          versions: [],
          providers: [
            { name: "Google Workspace", registration: false, enabled: false },
            { name: "Microsoft Entra ID", registration: false, enabled: false },
          ],
          rules: {
            version: 0,
            attendanceMinimum: 75,
            internal: 30,
            external: 70,
            semesters: 8,
            duration: 60,
            examTypes: ["Final"],
            holidays: [],
            workingDays: [1, 2, 3, 4, 5],
            creditMode: "weighted",
            bands: [
              [40, "P", 4],
              [0, "F", 0],
            ],
          },
        });
      }
      if (url.pathname.endsWith("/setup")) {
        if (route.request().method() === "PATCH") profile = route.request().postDataJSON().change;
        return reply({
          ...profile,
          revision: profile.name ? 1 : 0,
          skipped: [],
          done: { profile: !!profile.name, departments: true },
        });
      }
      if (url.pathname.endsWith("/departments")) return reply({ items: [department], total: 1 });
      if (url.pathname.endsWith("/programs")) {
        if (route.request().method() === "POST") {
          programs = [{ ...route.request().postDataJSON(), _id: "b".repeat(24), department }];
          return reply({});
        }
        return reply({ items: programs, total: programs.length });
      }
      const data = url.pathname.endsWith("/refresh")
        ? { accessToken: "local", user }
        : url.pathname.endsWith("/dashboard")
          ? {
              role,
              metrics: Object.fromEntries((focus[role] || []).map((k) => [k, 0])),
              daily: {
                events: [],
                ...(["admin", "super_admin", "hod"].includes(role)
                  ? {
                      sessions: [
                        { _id: "s", name: "2026", start: "2026-01-01", end: "2026-12-31" },
                      ],
                      leavePending: 1,
                    }
                  : {}),
                ...(["faculty", "hod"].includes(role)
                  ? {
                      week: { completed: 1, total: 3, uncovered: 1, cover: 1 },
                      subjects: [],
                      leave: [],
                      partialMarks: 2,
                      shortage: 1,
                    }
                  : {}),
              },
              cohorts: role.includes("admin")
                ? [{ session: "2026", batch: 2026, count: 12 }]
                : undefined,
              charts: [],
              deadlines: [],
            }
          : { items: [], total: 0, unread: 0, page: 1, size: 20 };
      return route.fulfill({ json: { success: true, data } });
    });
    await p.goto(host);
    await p.locator(".welcome35").waitFor();
    if (role !== "parent") await p.locator(".metrics35").first().waitFor();
    if (["admin", "super_admin", "hod"].includes(role)) {
      const requested = p.waitForRequest((r) => r.url().includes("comparison?session=2026"));
      await p.locator("select[aria-label='Academic session']:visible").first().selectOption("2026");
      await requested;
      await p.getByText("No attendance recorded for these filters.").waitFor();
    }
    if (role !== "parent") {
      await p.getByText("Customise overview").click();
      const box = p.locator(".more35 input:checked").first();
      await box.focus();
      await p.keyboard.press("Space");
      await p.getByText("Restore defaults").click();
      await p.getByText("Customise overview").click();
    }
    await p.locator(".profile-menu summary").click();
    await p.locator(".profile-menu a").first().waitFor();
    await p.keyboard.press("Escape");
    await p.getByLabel("Colour theme").selectOption("dark");
    await p.locator("aside .pin-page").first().click();
    await p.reload();
    await p.locator("aside .shortcut-link").first().waitFor();
    assert.equal(await p.locator("html").getAttribute("data-theme"), "dark");
    await p.locator(".skip").focus();
    await p.keyboard.press("Enter");
    await p.locator("#workspace-content:focus").waitFor();
    await p.keyboard.press("Control+k");
    const searchBox = p.getByRole("combobox", { name: "Search pages" });
    await searchBox.waitFor();
    await p.locator(".page-search input:focus").waitFor();
    const options = p.locator("#page-options [role=option]");
    await p.keyboard.press("ArrowUp");
    assert.equal(
      await searchBox.getAttribute("aria-activedescendant"),
      "page-" + ((await options.count()) - 1),
    );
    await p.keyboard.press("ArrowDown");
    assert.equal(await options.first().getAttribute("aria-selected"), "true");
    await p.keyboard.press("Escape");
    await searchBox.waitFor({ state: "detached" });
    await p.locator("#workspace-content:focus").waitFor();
    await p.setViewportSize({ width: 360, height: 830 });
    const menuTrigger = p.getByRole("button", { name: "Menu", exact: true });
    await menuTrigger.focus();
    await p.keyboard.press("Enter");
    const navigation = p.getByRole("dialog", { name: "Navigation" });
    await navigation.locator(":focus").waitFor();
    await p.keyboard.press("Tab");
    assert.equal(await navigation.locator(":focus").count(), 1);
    await p.keyboard.press("Escape");
    await navigation.waitFor({ state: "detached" });
    assert.ok(
      await menuTrigger.evaluate((el) => el.matches(":focus")),
      role + " mobile focus restoration",
    );
    for (const width of [320, 360, 390, 430, 768, 1024, 1366, 1440, 1920]) {
      await p.setViewportSize({ width, height: 830 });
      assert(
        await p.evaluate(
          () => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth + 1,
        ),
        role + " overflow " + width,
      );
    }
    if (role === "admin") {
      await p.getByLabel("Institution name").fill("Example college");
      await p.getByLabel("Institution code").fill("EX-1");
      await p.getByText("Save profile").click();
      await p.getByText("Progress saved.").waitFor();
      await p.reload();
      await p.getByText("Example college EX-1").waitFor();
      await p.goto(host + "/courses");
      await p.getByText("No records yet").waitFor();
      assert.equal(await p.getByText("Clear filters").count(), 0);
      await p.getByText("New course", { exact: true }).click();
      const course = p.getByRole("dialog", { name: "New course" });
      await course.locator('input[name="name"]').fill("Draft course");
      await course.getByText("Create program", { exact: true }).click();
      const program = p.getByRole("dialog", { name: "Create program" });
      await program.locator('input[name="name"]').fill("Computing");
      await program.locator('input[name="code"]').fill("COMP");
      await program.locator("select").selectOption(department._id);
      await program.getByRole("button", { name: "Create program" }).click();
      await course.locator("select").first().selectOption("b".repeat(24));
      assert.equal(await course.locator('input[name="name"]').inputValue(), "Draft course");
      await course.getByText("Create faculty", { exact: true }).waitFor();
      await p.goto(host + "/departments");
      await p.getByLabel("Department code").fill("CS");
      await p.getByText("Save filters", { exact: true }).click();
      await p.reload();
      await p.getByLabel("Department code").waitFor();
      assert.equal(await p.getByLabel("Department code").inputValue(), "CS");
      await p.getByLabel("Select row 1").check();
      const file = p.waitForEvent("download");
      await p.getByText("Export CSV").click();
      assert.equal((await file).suggestedFilename(), "records.csv");
      await p.getByText("Columns", { exact: true }).click();
      await p.getByRole("checkbox", { name: "Code", exact: true }).uncheck();
      assert.equal(await p.getByRole("columnheader", { name: "Code" }).count(), 0);
      await p.setViewportSize({ width: 360, height: 800 });
      assert(await p.evaluate(() => globalThis.document.documentElement.scrollWidth <= 361));
    }
    if (role === "super_admin") {
      await p.goto(host + "/settings");
      await p.getByLabel("Institution name").fill("North Institute");
      await p.getByText("Save institution", { exact: true }).click();
      await p.getByText("Institution updated", { exact: true }).first().waitFor();
      await p.getByRole("button", { name: "Academic rules" }).click();
      await p.getByLabel("Internal marks").fill("45");
      assert.equal(await p.getByLabel("External marks").inputValue(), "55");
      await p.setViewportSize({ width: 360, height: 800 });
      assert(
        await p.evaluate(() => globalThis.document.documentElement.scrollWidth <= 361),
        "settings overflow",
      );
      const published = p.waitForRequest((r) => r.url().endsWith("/settings/rules"));
      await p.getByRole("button", { name: "Publish version 1" }).click();
      assert.equal((await published).postDataJSON().rules.external, 55);
      await p.getByRole("button", { name: "Publish version 2" }).waitFor();
      await p.getByRole("button", { name: "Single sign-on" }).click();
      await p.getByText(/Google Workspace.*Disabled/).waitFor();
      guest = true;
      await p.goto(host + "/login");
      await p.getByText("North Institute", { exact: true }).waitFor();
      await p.getByLabel("Show password").click();
      await p.getByLabel("Hide password").click();
      await p.getByText("Help and support").click();
      await p.getByText("office@example.test").waitFor();
      for (const width of [320, 390, 768, 1440]) {
        await p.setViewportSize({ width, height: 810 });
        assert(
          await p.evaluate(
            () => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth + 1,
          ),
          "login overflow",
        );
      }
      await p.getByText("Forgot password?").click();
      await p.getByText("Recover access").waitFor();
    }
    if (["faculty", "student"].includes(role)) {
      const task = {
        _id: "task",
        author: { name: "Test" },
        course: { code: "CS", name: "Computing" },
        title: "Notes",
        body: "Explain",
        due: "2099-01-01",
        maximum: 5,
        status: "Pending",
        rubric: [{ label: "Accuracy", points: 5 }],
      };
      const work = {
        _id: "answer",
        __v: 0,
        body: "My answer",
        student: { name: "Test", email: "student@example.test" },
        createdAt: "2026-01-01",
      };
      const data = (items) => ({
        json: { success: true, data: { items, page: 1, total: items.length, size: 20 } },
      });
      await p.route("**/api/assignments?*", (route) => route.fulfill(data([task])));
      await p.route("**/api/submissions?*", (route) =>
        route.fulfill(data(role === "faculty" ? [work] : [])),
      );
      await p.route("**/api/assignments/task/submit", (route) =>
        route.fulfill({ json: { success: true, data: {} } }),
      );
      await p.route("**/api/submissions/answer/review", (route) =>
        route.fulfill({ json: { success: true, data: {} } }),
      );
      await p.goto(host + "/assignments");
      const click = (name) => p.getByRole("button", { name, exact: true }).first().click();
      if (role === "faculty") {
        await click("View submissions");
        await click("Review");
        await p.getByLabel("Accuracy / 5").fill("4");
        await p.getByLabel("Feedback").fill("Good");
        const pending = p.waitForRequest("**/api/submissions/answer/review");
        await click("Save review");
        assert.deepEqual((await pending).postDataJSON(), {
          feedback: "Good",
          marks: [4],
          version: 0,
        });
      } else {
        await click("View work");
        await click("Submit answer");
        await p.getByLabel("Your answer").fill("Answer");
        await p.locator("input[type=file]").setInputFiles({
          name: "notes.txt",
          mimeType: "text/plain",
          buffer: globalThis.Buffer.from("Example"),
        });
        const pending = p.waitForRequest("**/api/assignments/task/submit");
        await p.locator("form").getByRole("button", { name: "Submit answer" }).click();
        assert.deepEqual((await pending).postDataJSON().file, {
          name: "notes.txt",
          text: "Example",
        });
      }
    }
    if (["student", "admin"].includes(role)) {
      const personal = role === "student";
      const exam = {
        _id: "sample",
        course: "course",
        code: "CS198",
        name: "Algorithms",
        title: "Final",
        version: 7,
        date: "2026-01-01",
        start: "09:00",
        end: "12:00",
        capacity: 4,
        room: "North",
        phase: personal ? "Published" : "Approved",
        ...(personal
          ? { seat: 1, points: 0, internal: 10, external: 20, total: 30, letter: "F" }
          : { count: 1 }),
      };
      const page = { items: [exam], total: 1, page: 1, size: 20 };
      await p.route("**/api/exams?*", (route) =>
        route.fulfill({
          json: {
            success: true,
            data: route.request().url().includes("exam=sample")
              ? { ...page, items: [], total: 0, exam, stats: { graded: 0 }, missing: 0 }
              : page,
          },
        }),
      );
      await p.route("**/api/exams/sample/*", (route) =>
        route.fulfill({ json: { success: true, data: { id: "sample" } } }),
      );
      await p.goto(host + "/exams");
      if (!personal) await p.getByRole("button", { name: "Open register" }).click();
      const name = personal ? "Register backlog" : "Schedule publication";
      await p.getByRole("button", { name, exact: true }).click();
      if (!personal) await p.getByLabel("Publication time · IST").fill("2099-03-01T12:30");
      const pending = p.waitForRequest("**/api/exams/sample/" + (personal ? "backlog" : "release"));
      await p.locator(".exam-form button[type=submit]").click();
      assert.deepEqual(
        (await pending).postDataJSON(),
        personal ? { version: 7 } : { version: 7, publishAt: "2099-03-01T07:00:00.000Z" },
      );
    }
    if (role === "student") {
      await p.goto(host + "/attendance");
      await p.getByLabel("Warn me below").selectOption("80");
      await p.reload();
      await p.getByText(/Below your personal warning level/).waitFor();
      await p.getByRole("button", { name: /Jan 2026/ }).click();
      await p.getByRole("button", { name: /2026-01-10/ }).click();
      await p.getByText(/2026-01-10 · 1 present/).waitFor();
      await p.getByRole("button", { name: "Forecast" }).click();
      await p.getByText(/Attend at least 4 of the remaining 5/).waitFor();
    }
    if (["admin", "student"].includes(role)) {
      const token = "a".repeat(32);
      const identity = {
        name: "Sample User",
        roll: "CS17",
        department: "Computing",
        program: "BTech",
        batch: 2026,
        semester: 1,
        section: "A",
        status: "Valid",
        start: "2026-01-01",
        end: "2099-01-01",
        purpose: "Entry",
        photo:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      };
      const reply = (data) => ({ json: { success: true, data } });
      if (role === "student") {
        await p.route("**/api/registry/requests", (route) =>
          route.fulfill(reply({ subjects: ["Bonafide"], items: [] })),
        );
        await p.route("**/api/documents", (route) =>
          route.fulfill(
            reply({
              name: identity.name,
              identity,
              issued: identity.start,
              enrollment: {
                ...identity,
                program: { name: "BTech", code: "BT" },
                rollNumber: "CS17",
              },
              courses: [],
              programs: [],
            }),
          ),
        );
        await p.route("**/api/desk/card", (route) =>
          route.fulfill(
            reply({ ...identity, token, expires: new Date(Date.now() + 120000).toISOString() }),
          ),
        );
        await p.setViewportSize({ width: 390, height: 840 });
        await p.goto(host + "/documents");
        await p.getByText("Enrollment CS17 · BTech").waitFor();
        await p.getByLabel("Show ID for").selectOption("Entry");
        const req = p.waitForRequest("**/api/desk/card");
        await p.getByRole("button", { name: "Show my ID" }).click();
        assert.deepEqual((await req).postDataJSON(), { purpose: "Entry" });
        assert.equal(
          await p.getByLabel("Shareable scan link").inputValue(),
          host + "/desk#" + token,
        );
        const download = p.waitForEvent("download");
        await p.getByRole("button", { name: "Download PNG" }).click();
        assert.equal((await download).suggestedFilename(), "Sidex-OS-ID.png");
        assert(
          await p.evaluate(() => globalThis.document.documentElement.scrollWidth <= 391),
          "digital ID overflow",
        );
      } else {
        await p.route("**/api/desk/verify", (route) => route.fulfill(reply(identity)));
        await p.route("**/api/desk/identity/entry", (route) =>
          route.fulfill(reply({ confirmed: true })),
        );
        await p.goto(host + "/desk#" + token);
        await p.locator("form").getByRole("button", { name: "Verify ID" }).click();
        const req = p.waitForRequest("**/api/desk/identity/entry");
        await p.getByRole("button", { name: "Record campus entry" }).click();
        assert.deepEqual((await req).postDataJSON(), { token });
        await p.route("**/api/desk/identity", (route) => route.fulfill(reply({ id: "example" })));
        await p.getByText("Issue or revoke a student ID").click();
        await p.getByLabel("Student email").fill("student@example.test");
        await p.getByLabel("Enrollment number (roll number)").fill("CS17");
        await p.getByLabel("Valid through").fill("2099-01-01");
        await p.getByLabel("Official portrait").setInputFiles({
          name: "portrait.png",
          mimeType: "image/png",
          buffer: globalThis.Buffer.from(identity.photo.split(",")[1], "base64"),
        });
        await p.getByAltText("Cropped portrait preview").waitFor();
        p.once("dialog", (dialog) => dialog.accept());
        const update = p.waitForRequest("**/api/desk/identity");
        await p.getByRole("button", { name: "Save ID decision" }).click();
        const body = (await update).postDataJSON();
        assert.equal(body.roll, "CS17");
        assert.match(body.photo, /^data:image\/png;base64,/);
        assert.equal(body.revoked, false);
      }
    }
    if (role === "student") {
      const reply = (data) => ({ json: { success: true, data } });
      const order = "order_test123";
      const row = {
        _id: "sample",
        title: "Semester charges",
        student: { name: "Learner", email: "student@example.test" },
        due: "2099-01-01",
        amount: 12345,
        paid: 0,
        aid: 0,
        requests: [],
        payments: [],
        status: "Pending",
      };
      await p.route("**/api/fees?*", (r) =>
        r.fulfill(reply({ items: [row], onlineCheckout: true, total: 1, page: 1, size: 20 })),
      );
      await p.route("**/api/fees/sample/order", (r) =>
        r.fulfill(reply({ key: "rzp_test_example", order, currency: "INR", amount: 12345 })),
      );
      await p.route("https://checkout.razorpay.com/v1/checkout.js", (r) =>
        r.fulfill({
          contentType: "application/javascript",
          body: `window.Razorpay=class{constructor(opts){this.opts=opts}open(){this.opts.handler({razorpay_payment_id:"pay_test123",razorpay_signature:"fixture"})}}`,
        }),
      );
      await p.route("**/api/fees/online/confirm", (r) => r.fulfill(reply({ state: "Authorized" })));
      await p.goto(host + "/fees");
      await p.getByRole("button", { name: "Online payment" }).click();
      const posted = p.waitForRequest("**/api/fees/online/confirm");
      await p.getByRole("button", { name: "Open test checkout" }).click();
      assert.deepEqual((await posted).postDataJSON(), {
        order,
        payment: "pay_test123",
        signature: "fixture",
      });
      await p.getByText("Sandbox payment · Authorized").waitFor();
      await p.getByText("₹123.45", { exact: true }).first().waitFor();
    }
    if (role === "accountant") {
      const row = { count: 2, gross: 12345678, reversed: 100, refunds: 100, collected: 12345578 };
      const report = {
        asOf: "2026-12-01",
        totals: {
          billed: 12345678,
          collected: 12345578,
          outstanding: 100,
          overdue: 0,
          scholarships: 0,
          refunds: 100,
          corrections: 0,
          today: 12345578,
          month: 12345578,
        },
        receipts: [{ ...row, _id: "2026-12" }],
        daily: [{ ...row, _id: "2026-12-01" }],
        departments: [{ ...row, _id: "Computing" }],
        methods: [{ ...row, _id: "UPI" }],
      };
      await p.route("**/api/fees/report", (route) =>
        route.fulfill({ json: { success: true, data: report } }),
      );
      await p.goto(host + "/fees");
      await p.getByRole("button", { name: "Finance dashboard" }).click();
      await p.getByText("₹1,23,456.78", { exact: true }).first().waitFor();
      for (const [mode, label] of [
        ["daily", "2026-12-01"],
        ["departments", "Computing"],
        ["methods", "UPI"],
      ]) {
        await p.locator(".finance select").first().selectOption(mode);
        await p.getByRole("rowheader", { name: label }).waitFor();
      }
      await p.getByRole("dialog").getByLabel("Close").click();
      const plans = [];
      const reply = (data) => ({ json: { success: true, data } });
      await p.route("**/api/fees/plans**", (route) => {
        const r = route.request();
        if (r.method() === "GET")
          return route.fulfill(reply({ items: plans, total: plans.length, page: 1, size: 10 }));
        if (r.url().endsWith("/preview"))
          return route.fulfill(
            reply({
              revision: "abc",
              parts: [
                { amount: 5001, due: "2099-01-01" },
                { amount: 5000, due: "2099-02-01" },
              ],
              students: [{ student: "one", name: "Learner", roll: "A01", section: "A" }],
            }),
          );
        if (r.url().endsWith("/issue")) return route.fulfill(reply({ saved: 2 }));
        plans.push({ ...r.postDataJSON(), _id: "plan", program: { code: "BT" } });
        return route.fulfill(reply({ id: "plan" }));
      });
      const press = (name) => p.getByRole("button", { name, exact: true }).click();
      await press("Fee structures");
      await press("New structure");
      const dialog = p.getByRole("dialog");
      for (const [label, value] of [
        ["Structure title", "Winter"],
        ["Program code", "BT"],
        ["Batch year", "2026"],
        ["Semester", "1"],
        ["Tuition", "100.01"],
      ])
        await dialog.getByLabel(label, { exact: true }).fill(value);
      await dialog.getByLabel("Equal instalments").selectOption("2");
      await dialog.getByLabel("Due date 1").fill("2099-01-01");
      await dialog.getByLabel("Due date 2").fill("2099-02-01");
      await press("Save structure");
      await press("Review and issue");
      assert.equal(plans[0].lines[0].amount, 10001);
      await press("Preview roster");
      await press("Select all unbilled");
      await dialog.getByText("Concession or scholarship").click();
      await dialog.getByLabel("Scholarship (₹)").fill("10.01");
      await dialog.getByLabel("Credit reason").fill("Merit");
      await dialog.getByText(/₹90.00 outstanding/).waitFor();
      p.once("dialog", (d) => d.accept());
      const issue = p.waitForRequest("**/api/fees/plans/issue");
      await press("Issue 2 invoices");
      assert.equal((await issue).postDataJSON().students[0].scholarship, 1001);
    }
    assert.deepEqual(errors, []);
    console.log(role, "passed");
    await p.close();
  }

  const page = await browser.newPage({ serviceWorkers: "block" });
  page.setDefaultTimeout(7000);
  const errors = [],
    items = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (route) => {
    const url = new globalThis.URL(route.request().url());
    if (url.origin !== host) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    assert(url.pathname.startsWith("/api/platform"));
    const reply = (data) => route.fulfill({ json: { success: true, data } });
    if (url.pathname.endsWith("/login")) return reply({ token: "platform-test" });
    assert.equal(route.request().headers().authorization, "Bearer platform-test");
    if (url.pathname.endsWith("/institutions")) {
      const body = route.request().postDataJSON();
      items.push({
        _id: "a".repeat(24),
        name: body.name,
        domain: body.slug + ".example.test",
        revision: 0,
        state: "active",
        renewalDays: 3,
        ...body.contract,
      });
      return reply({ id: items[0]._id });
    }
    if (url.pathname.endsWith("/usage"))
      return reply({
        students: 12,
        faculty: 5,
        bytes: 900 * 1048576,
        indexBytes: 1048576,
        collections: 76,
        storageWarning: true,
        accounts: 18,
      });
    return reply({
      items,
      events: [],
      tickets: [],
      billing: [],
      database: true,
      base: "example.test",
    });
  });
  await page.goto(host + "/platform");
  await page.getByLabel("Platform email").fill("test@example.test");
  await page.locator("input[name=password]").fill("fixture");
  await page.getByText("Sign in", { exact: true }).click();
  await page.getByLabel("Institution name").fill("Local College");
  await page.getByLabel(/Subdomain under/).fill("local");
  await page.getByLabel("Plan", { exact: true }).selectOption("Professional");
  await page.getByRole("button", { name: "Register institution" }).click();
  await page.getByText("Check usage").click();
  await page.getByText(/Storage is at least 80% full/).waitFor();
  await page.getByText(/76 collections/).waitFor();
  await page.getByText(/12\/2500 students/).waitFor();
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 820 });
    assert(
      await page.evaluate(
        () => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth + 1,
      ),
      "platform overflow " + width,
    );
  }
  await page.getByRole("button", { name: "Renewals" }).click();
  await page.getByText(/Local College ·/).waitFor();
  await page.getByText("Sign out").click();
  await page.getByLabel("Platform email").waitFor();
  assert.deepEqual(errors, []);
  console.log("Platform portal passed");
} finally {
  await browser.close();
  await server.close();
}

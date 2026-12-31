import { within } from "../../server/config/tenant.js";
import { RegisterClock } from "../../server/models/Teaching.js";
import { chromium } from "playwright-core";
import { colleges } from "../../server/seed/colleges.js";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import process from "node:process";
import console from "node:console";
const { campuses, stop } = await colleges();
let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const ids = new Set();
  for (const { origin, credentials } of campuses) {
    const login = async (role) => {
      const p = await browser.newPage({ serviceWorkers: "block" });
      p.setDefaultTimeout(20000);
      p.on("pageerror", (e) => console.error(e.message));
      p.on("response", (r) => {
        if (r.status() >= 400 && !r.url().includes("refresh"))
          console.log(r.status(), r.url().split("?")[0]);
      });
      await p.goto(origin + "/login");
      const account = credentials[role];
      async function sign(password) {
        await p.locator("[name=email]").fill(account.email);
        await p.locator("[name=password]").fill(password);
        await p.locator("form").getByRole("button").last().click();
      }
      await sign(account.password);
      if (role === "super_admin") {
        await p.waitForURL(origin + "/");
        return p;
      }
      const fresh = randomBytes(16).toString("hex");
      await p.locator("[name=currentPassword]").fill(account.password);
      await p.locator("[name=password]").fill(fresh);
      await p.locator("[name=confirm]").fill(fresh);
      await p.locator("form").getByRole("button").last().click();
      await p.waitForURL(origin + "/login");
      await sign(fresh);
      await p.waitForURL(origin + "/");
      return p;
    };
    // Separate disposable fixture so the standard first-login suite stays within the IP limit.
    if (process.argv.includes("--authority")) {
      const supervisor = await login("super_admin");
      await supervisor.goto(origin + "/fees");
      await supervisor.getByRole("button", { name: "Duties and intake" }).click();
      const authority = supervisor.locator("select[name=grant]");
      await authority.selectOption({ index: 1 });
      const settings = supervisor.locator("form").filter({ has: authority });
      await settings.locator("input[name=reason]").fill("Synthetic council vote");
      await settings.getByRole("button", { name: "Update final authority" }).click();
      await supervisor
        .getByText(/Revision 1$/)
        .first()
        .waitFor();
      await supervisor.close();
      const office = await login("admin");
      await office.goto(origin + "/attendance");
      await office.getByRole("button", { name: "registrar · Institution", exact: true }).click();
      await office.getByRole("button", { name: "View requests", exact: true }).click();
      const withdrawal = office.locator("form").filter({ hasText: "Request withdrawal" });
      await withdrawal.locator("select[name=grant]").selectOption({ index: 1 });
      await withdrawal.locator("input[name=reason]").fill("Synthetic assignment review");
      await withdrawal.getByRole("button", { name: "Request withdrawal" }).click();
      await office.getByText("Sent for independent review.").first().waitFor();
      await office.getByRole("button", { name: /Final academic authority/ }).click();
      await office.getByRole("button", { name: "View requests", exact: true }).click();
      await office
        .getByText(/Synthetic assignment review/)
        .first()
        .waitFor();
      assert.equal(
        await office.getByRole("button", { name: "Record decision", exact: true }).count(),
        0,
      );

      await office.close();
      console.log(origin, "authority passed");
      continue;
    }
    const f = await login("faculty");
    await f.goto(origin + "/attendance");
    const picker = f.locator(".course-pick select");
    await picker.locator("option").nth(1).waitFor({ state: "attached" });
    await picker.selectOption({ index: 1 });
    let registerAttempts = 0;
    await f.route(origin + "/api/attendance", (route) => {
      if (route.request().method() === "POST" && ++registerAttempts === 1)
        return route.fulfill({
          status: 503,
          json: { success: false, error: { code: "REGISTER_BUSY", message: "Queue busy" } },
        });
      return route.continue();
    });
    for (const status of ["Absent", "Present"]) {
      const row = f
        .locator(".status-picker")
        .first()
        .getByRole("button", { name: new RegExp(status + "$") });
      await row.click();
      const saved = f.waitForResponse(
        (r) =>
          r.status() !== 503 &&
          r.url() === origin + "/api/attendance" &&
          r.request().method() === "POST",
      );
      await f.getByRole("button", { name: "Save attendance" }).click();
      assert.equal((await saved).status(), 200);
      await f.getByText(/Faculty deadline/).waitFor();
    }
    assert.equal(registerAttempts, 3);
    const tenant = { _id: String(ids.size + 1).repeat(24) };
    await within(tenant, async () => {
      const result = await RegisterClock.collection.updateOne(
        { period: 1 },
        {
          $set: {
            firstMarkedAt: new Date(Date.now() - 86401000),
            lockedAt: new Date(Date.now() - 1000),
          },
        },
      );
      assert.equal(result.modifiedCount, 1);
    });
    await f.reload();
    await picker.locator("option").nth(1).waitFor({ state: "attached" });
    await picker.selectOption({ index: 1 });
    await f.getByRole("button", { name: "Request correction" }).first().click();
    await f.locator("[name=proposed]").selectOption("Excused");
    await f.locator("[name=reason]").fill("Check class record");
    const sent = f.waitForResponse((r) => r.url().endsWith("/attendance/corrections"));
    await f.getByRole("button", { name: "Send for HOD review" }).click();
    assert.equal((await sent).status(), 201);
    await f.close();
    const head = await login("hod");
    await head.goto(origin + "/attendance");
    await head.locator(".course-pick select option").nth(1).waitFor({ state: "attached" });
    await head.locator(".course-pick select").selectOption({ index: 1 });
    await head.getByRole("button", { name: "Attendance corrections" }).click();
    await head.locator("[name=result]").selectOption("Approve");
    await head.locator("[name=decision]").fill("Checked synthetic sheet");
    const approval = head.waitForResponse((r) => r.url().endsWith("/attendance/decision"));
    await head.getByRole("button", { name: "Record decision" }).click();
    assert.equal((await approval).status(), 200);
    await head.goto(origin + "/enrollments");
    const transferRow = head.getByRole("row").filter({ hasText: "MOVE001" });
    await transferRow.getByRole("button", { name: "Transfer section" }).click();
    const later = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    await head.locator("dialog [name=effective]").fill(later);
    await head.getByLabel("Destination section").fill("Y");
    await head.locator("dialog [name=reason]").fill("Synthetic future change");
    await head.getByRole("button", { name: "Preview impact" }).click();
    await head.getByRole("button", { name: "Confirm transfer" }).click();
    await transferRow.getByRole("button", { name: "Cancel transfer" }).click();
    await head.locator("dialog [name=reason]").fill("Change of plans");
    await head.getByRole("button", { name: "Confirm cancellation" }).click();
    await transferRow.getByRole("button", { name: "Transfer section" }).click();
    await head.getByLabel("Destination section").fill("Y");
    await head.locator("dialog [name=reason]").fill("Synthetic class change");
    await head.getByRole("button", { name: "Preview impact" }).click();
    await head.getByRole("button", { name: "Confirm transfer" }).click();
    await transferRow.getByRole("cell", { name: "Y", exact: true }).waitFor();
    await head.goto(origin + "/support");
    await head.getByRole("button", { name: "Timetable builder" }).click();
    await head.getByPlaceholder("A101").fill("Hall 5");
    await head
      .getByRole("group", { name: "Room 1 closed on" })
      .getByRole("button", { name: "Mon" })
      .click();
    await head.getByRole("button", { name: "Save template", exact: true }).click();
    await head.getByRole("button", { name: "Update template" }).waitFor();
    await head.getByPlaceholder("A101").fill("Changed room");
    await head.getByRole("button", { name: "Load my template" }).click();
    await head.locator('input[placeholder="A101"][value="HALL 5"]').waitFor();
    await head.getByLabel(/Publish on/).fill("2098-04-05");
    await head.getByRole("button", { name: "Preview", exact: true }).click();
    await head.getByRole("button", { name: /Schedule all .* periods/ }).click();
    await head.getByText("Publication scheduled", { exact: true }).first().waitFor();
    await head.getByRole("button", { name: "Release history" }).click();
    await head.locator('input[name="reason"]').fill("Cancel synthetic publication");
    await head.getByRole("button", { name: "Cancel publication" }).click();
    await head.getByText("Decision recorded", { exact: true }).first().waitFor();
    await head.getByRole("button", { name: "Timetable builder" }).click();
    await head.getByRole("button", { name: "Load my template" }).click();
    await head.locator('input[placeholder="A101"][value="HALL 5"]').waitFor();
    await head.getByRole("button", { name: "Preview", exact: true }).click();
    await head.getByText(/proposed periods/).waitFor();
    await head.getByRole("button", { name: /Publish all .* periods/ }).click();
    await head.getByText("Timetable updated", { exact: true }).first().waitFor();
    await head.getByRole("button", { name: "Release history" }).click();
    await head.locator('input[name="reason"]').fill("Review classroom allocation");
    await head.getByRole("button", { name: "Request reversal" }).click();
    await head.getByText("Sent to registrar", { exact: true }).first().waitFor();
    const office = await login("admin");
    await office.goto(origin + "/attendance");
    await office.getByRole("button", { name: "registrar · Institution", exact: true }).click();
    await office.getByText(/registrar · Institution · 1 overrides/).waitFor();
    await office.getByText("Assigned instructors", { exact: true }).waitFor();
    await office.goto(origin + "/support");
    await office.getByRole("button", { name: "Registrar review" }).click();
    await office.locator('input[name="reason"]').fill("Verified synthetic reversal");
    await office.getByLabel("Confirm removal of listed periods").check();
    await office.getByRole("button", { name: "Approve reversal" }).click();
    await office.getByText("Decision recorded", { exact: true }).first().waitFor();
    await head.getByRole("button", { name: "Timetable builder" }).click();
    await head.getByRole("button", { name: "Load my template" }).click();
    await head.locator('input[placeholder="A101"][value="HALL 5"]').waitFor();
    await head.getByRole("button", { name: "Preview", exact: true }).click();
    await head.getByRole("button", { name: "Save draft", exact: true }).click();
    await head.getByText("Draft saved in Release history", { exact: true }).first().waitFor();
    await head.getByRole("button", { name: "Release history" }).click();
    await head.locator('input[name="reason"]').fill("Check revised weekly periods");
    await head.getByRole("button", { name: "Submit for approval" }).click();
    await head.getByText("Decision recorded", { exact: true }).first().waitFor();
    await head.close();
    await office.goto(origin + "/support");
    await office.getByRole("button", { name: "Registrar review" }).click();
    await office.locator('input[name="reason"]').fill("Verified synthetic publication");
    await office.getByLabel("Confirm publication of listed periods").check();
    await office.getByRole("button", { name: "Approve publication" }).click();
    await office.getByText("Decision recorded", { exact: true }).first().waitFor();

    const s = await login("student");
    const summary = s.waitForResponse((r) => r.url().includes("/attendance/mine"));
    await s.goto(origin + "/attendance");
    assert.equal((await (await summary).json()).data.calendar.overall.present, 5);
    const profile = s.waitForResponse((r) => r.url().endsWith("/api/profile"));
    await s.keyboard.press("Control+k");
    const finder = s.getByRole("combobox", { name: "Search pages" });
    await finder.fill("My profile");
    await s
      .locator('#page-options [aria-selected="true"]')
      .filter({ hasText: "My profile" })
      .waitFor();
    await finder.press("Enter");
    await s.waitForURL(origin + "/profile");
    await s.locator("#workspace-content:focus").waitFor();
    const number = (await (await profile).json()).data.enrollment.erpNumber;
    assert.match(number, /^SID-/);
    ids.add(number);
    await s.goto(origin + "/timetable");
    await s.getByLabel("program", { exact: true }).fill("BTECH-CS");
    const download = s.waitForEvent("download");
    await s
      .getByRole("button", { name: /Calendar · / })
      .first()
      .click();
    assert.match((await download).suggestedFilename(), /CS10[12]-.*\.ics$/);
    const snapshotDate = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
    const snapshot = s.waitForResponse(
      (r) => r.url().includes("/timetable?") && r.url().includes("asOf="),
    );
    await s.getByLabel("Weekly schedule as of").fill(snapshotDate);
    assert.equal((await snapshot).status(), 200);
    await s.getByText(/Read-only schedule/).waitFor();
    assert.equal(await s.getByRole("button", { name: /Calendar · / }).count(), 0);
    await s.getByRole("button", { name: "Return to current week" }).click();
    await s
      .getByRole("button", { name: /Calendar · / })
      .first()
      .waitFor();
    await s.goto(origin + "/institution");
    const clubs = s.waitForResponse((r) => r.url().includes("/institution/clubs"));
    await s.getByRole("button", { name: "Clubs", exact: true }).click();
    assert.equal((await clubs).status(), 200);
    await s.getByRole("button", { name: "Join by preference" }).waitFor();
    await s.goto(origin + "/careers");
    await s.getByText("Build a printable résumé", { exact: true }).click();
    await s.locator("textarea[name=Education]").fill("Synthetic education");
    await s.getByRole("button", { name: "Preview résumé" }).click();
    await s.getByRole("dialog").getByText("Synthetic education").waitFor();
    await s.goto(origin + "/support");
    const slots = s.waitForResponse((r) => r.url().includes("/support/appointments"));
    await s.getByRole("button", { name: "Appointments", exact: true }).click();
    assert.equal((await slots).status(), 200);
    await s.goto(origin + "/services");
    await s.getByRole("button", { name: "New request" }).click();
    await s.locator("select[name=course]").selectOption({ index: 1 });
    await s.locator("textarea[name=note]").fill("Synthetic attendance question");
    const submitted = s.waitForResponse(
      (r) => r.url().endsWith("/services") && r.request().method() === "POST",
    );
    await s.getByRole("button", { name: "Submit request" }).click();
    assert.equal((await submitted).status(), 201);
    await s.reload();
    await s.getByRole("button", { name: "Review", exact: true }).first().click();
    await s.getByText("Synthetic attendance question").waitFor();
    await s.goto(origin + "/documents");
    await s.locator("[name=note]").fill("Synthetic test application");
    await s.getByRole("button", { name: "Request document" }).click();
    await s.getByText("Bonafide · Submitted", { exact: false }).waitFor();
    await s.reload();
    await s.getByText("Bonafide · Submitted", { exact: false }).waitFor();
    await s.goto(origin + "/fees");
    await s
      .locator(".op-actions")
      .filter({ hasText: "Test checkout" })
      .first()
      .getByRole("button", { name: "Demand letter" })
      .click();
    await s.locator("[name=recipient]").fill("Synthetic sponsor");
    const letter = s.waitForResponse(
      (r) => r.url().endsWith("/letter") && r.request().method() === "POST",
    );
    await s.getByRole("button", { name: "Request letter" }).click();
    assert.equal((await letter).status(), 200);
    await s.goto(origin + "/fees");
    await s.getByRole("button", { name: "Test checkout" }).first().click();
    const payment = s.waitForResponse((r) => r.url().endsWith("/demo-checkout"));
    await s.getByRole("button", { name: "Simulate payment" }).click();
    assert.equal((await payment).status(), 201);
    await s.locator('[aria-label="Sign out"]').first().click();
    await s.getByRole("dialog").getByRole("button", { name: "Sign out", exact: true }).click();
    await s.waitForURL(origin + "/login");
    await s.close();
    const finance = await login("accountant");
    await finance.goto(origin + "/fees");
    await finance.getByText("Compare payment statement", { exact: true }).click();
    await finance.locator("textarea[name=entries]").fill("SYNTHETIC-MISSING,100.55");
    await finance.getByRole("button", { name: "Compare entries" }).click();
    await finance.getByText("0 of 1 entries matched").waitFor();
    await finance.getByRole("button", { name: "Finance enrolment" }).click();
    await finance.locator("[name=offer]").selectOption({ index: 1 });
    await finance.locator("select[name=intake]:visible").selectOption({ index: 1 });
    await finance.locator("[name=rollNumber]").fill("DEMO2026");
    await finance.locator("input[name=evidence]:visible").fill("Synthetic acceptance");
    const registered = finance.waitForResponse((r) => r.url().endsWith("/university/enrol"));
    await finance.getByRole("button", { name: "Enrol and issue invoices" }).click();
    assert.equal((await registered).status(), 200);
    await finance.getByText(/Enrolled · SID-/).waitFor();
    await finance.getByText("Register a walk-in applicant", { exact: true }).click();
    const application = finance.locator("form").filter({ hasText: "Send for admissions review" });
    await application.locator("input[name=name]").fill("Demo Walk In");
    await application.locator("input[name=email]").fill("walk-in@synthetic.test");
    await application.locator("select[name=intake]").selectOption({ index: 1 });
    await application.locator("input[name=evidence]").fill("Signed form reference");
    await application.locator("textarea").fill("Applying for the synthetic course");
    await application.getByRole("button", { name: "Send for admissions review" }).click();
    await finance.getByText(/Application sent for independent/).waitFor();
    const trackingCode = await finance
      .locator("p")
      .filter({ hasText: "Application sent for independent" })
      .locator("strong")
      .innerText();
    await finance.close();
    await office.goto(origin + "/registry");
    const applicant = office.getByRole("row").filter({ hasText: "walk-in@synthetic.test" });
    await applicant.locator("select[name=status]").selectOption("Reviewing");
    await applicant.locator("textarea[name=reply]").fill("Original evidence verified");
    await applicant.getByRole("button", { name: "Save decision" }).click();
    await applicant.getByText("Record merit score").click();
    await applicant.locator("input[name=round]").fill("DEMO");
    await applicant.locator("input[name=score]").fill("88.25");
    await applicant.locator("input[name=reference]").fill("Panel record 01");
    await applicant.getByRole("button", { name: "Save assessment" }).click();
    await applicant.getByText(/88.25/).waitFor();
    await office.getByLabel("Merit round", { exact: true }).fill("DEMO");
    await office.getByRole("button", { name: "Show merit list" }).click();
    await applicant.getByText(/Programme rank/).waitFor();
    await applicant.locator("select[name=status]").selectOption("Offered");
    await applicant.locator("textarea[name=reply]").fill("Review complete");
    await applicant.getByText("Save decision").click();
    await applicant.getByText("Review and reserve seat").click();
    await applicant.locator("select[name=intake]").selectOption({ index: 1 });
    await applicant.locator("input[name=through]").fill("2099-01-01");
    await applicant.locator("input[name=review]").fill("Internal evidence checked");
    await applicant.locator("textarea[name=terms]").fill("Present originals to finance.");
    await applicant.getByText("Reserve and issue letter").click();
    await applicant.getByText(/Reserved/).waitFor();
    const visitor = await browser.newPage({ serviceWorkers: "block" });
    visitor.setDefaultTimeout(10000);
    await visitor.goto(origin + "/admissions");
    await visitor.getByRole("button", { name: "Track", exact: true }).click();
    await visitor.locator("input[name=email]").fill("walk-in@synthetic.test");
    await visitor.locator("input[name=tracking]").fill(trackingCode);
    await visitor.getByText("Check status", { exact: true }).click();
    await visitor.getByText("Accept offer", { exact: true }).click();
    const offerLetter = visitor.locator(".office-document");
    await offerLetter.getByText("Accepted", { exact: true }).waitFor();
    assert.ok(!(await offerLetter.innerText()).includes(trackingCode));
    await visitor.close();
    await office.close();
    console.log(origin, "passed");
  }
  if (!process.argv.includes("--authority")) assert.equal(ids.size, 2);
} finally {
  await browser?.close();
  await stop();
}

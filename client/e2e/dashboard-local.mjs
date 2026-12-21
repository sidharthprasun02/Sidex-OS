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
      };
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
    for (const width of [320, 360, 390, 430, 768, 1024, 1366, 1440, 1920]) {
      await p.setViewportSize({ width, height: 830 });
      assert(
        await p.evaluate(
          () => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth + 1,
        ),
        role + " overflow " + width,
      );
    }
    assert.deepEqual(errors, []);
    console.log(role, "passed");
    await p.close();
  }
} finally {
  await browser.close();
  await server.close();
}

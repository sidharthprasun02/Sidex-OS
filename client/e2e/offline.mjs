// After node demo.mjs --test. Use an isolated browser and a disposable replica.
import { chromium } from "playwright-core";
import { colleges } from "../../server/seed/colleges.js";
import assert from "node:assert/strict";
import console from "node:console";

const { campuses, stop } = await colleges();
let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: "allow",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  for (const { origin } of campuses) {
    await page.goto(origin + "/login");
    await page.locator("[name=email]").waitFor();
    // Synthetic mode disables automatic installation. Exercise the built worker explicitly.
    await page.evaluate(async () => {
      await globalThis.caches.open("campus-offline-old");
      await globalThis.caches.open("other-application");
      await globalThis.navigator.serviceWorker.register("/sw.js");
      await globalThis.navigator.serviceWorker.ready;
    });
    await page.waitForFunction(() => !!globalThis.navigator.serviceWorker.controller);
    assert.deepEqual(await page.evaluate(async () => (await globalThis.caches.keys()).sort()), [
      "other-application",
      "sidex-offline-2",
    ]);
    assert.equal(await page.evaluate(() => globalThis.localStorage.getItem("campus.exams")), null);
    await page.evaluate(() => {
      globalThis.localStorage.setItem(
        "campus.exams",
        JSON.stringify([
          { code: "TEST101", date: "2099-03-01", start: "09:00", end: "10:00", room: "North" },
        ]),
      );
    });
    await context.setOffline(true);
    await page.goto(origin + "/attendance");
    await page.getByText("TEST101 · 2099-03-01").waitFor();
    assert.equal(
      await page.evaluate(async () => {
        try {
          await globalThis.fetch("/api/dashboard");
          return false;
        } catch {
          return true;
        }
      }),
      true,
    );
    await page.getByRole("button", { name: "Clear saved exams" }).click();
    await page.reload();
    await page.getByText("No exams saved on this device.").waitFor();
    assert.deepEqual(
      await page.evaluate(async () =>
        (await (await globalThis.caches.open("sidex-offline-2")).keys())
          .map((r) => new globalThis.URL(r.url).pathname)
          .sort(),
      ),
      ["/offline.html", "/saved.js", "/sidex-192.png"],
    );
    await context.setOffline(false);
    await page.goto(origin + "/login");
    await page.locator("[name=email]").waitFor();
    console.log(origin, "mobile offline checks passed");
  }
} finally {
  await browser?.close();
  await stop();
}

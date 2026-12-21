import { chromium } from "playwright-core";
import process from "node:process";
import { URL } from "node:url";
import console from "node:console";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const legacy = "https://campus-os-erp-gamma.vercel.app";
const primary = "https://sidex-os-erp.vercel.app";
const site = process.env.TEST_LEGACY === "1" ? legacy : primary;
const api = site === legacy ? "https://campus-os-erp-api.onrender.com" : site;
const lines = (
  await readFile(new URL("../../server/.env.role-logins.txt", import.meta.url), "utf8")
)
  .trim()
  .split(/\r?\n/);
assert([legacy, primary].some((url) => lines[0] === url + "/login"));
const accounts = lines.slice(2).map((l) => l.split(" | "));
accounts.push(["super_admin", process.env.CAMPUS_OWNER, process.env.CAMPUS_PASSWORD]);
delete process.env.CAMPUS_PASSWORD;
const browser = await chromium.launch({ channel: "chrome", headless: true });
const results = [];
async function check([role, email, password]) {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 900 },
    serviceWorkers: "block",
  });
  const p = await context.newPage();
  const errors = new Set();
  let step = "login",
    count = 0;
  p.setDefaultTimeout(10000);
  await context.route("**/*", (route) => {
    const r = route.request(),
      u = new URL(r.url());
    if (![site, api].includes(u.origin)) return route.abort();
    if (
      !["GET", "OPTIONS", "HEAD"].includes(r.method()) &&
      !(u.origin === api && /^\/api\/auth\/(login|refresh|logout)$/.test(u.pathname))
    ) {
      errors.add("blocked write " + step);
      return route.abort();
    }
    return route.continue();
  });
  p.on("pageerror", () => errors.add("JS " + step));
  p.on("response", (r) => {
    const u = new URL(r.url());
    if (r.status() >= 400 && !(r.status() === 401 && u.pathname.endsWith("/refresh")))
      errors.add(r.status() + " " + step + " " + u.pathname.split("/").slice(0, 3).join("/"));
  });
  const button = (name) => p.getByRole("button", { name, exact: true });
  const nav = p.locator("aside nav");
  try {
    assert(email && password);
    await p.goto(site + "/login", { timeout: 90000 });
    await p.locator("input[name=email]").fill(email, { timeout: 90000 });
    await p.locator("input[name=password]").fill(password);
    const login = p.waitForResponse(
      (r) => r.url() === api + "/api/auth/login" && r.request().method() === "POST",
      { timeout: 90000 },
    );
    await button("Sign in").click();
    assert.equal((await (await login).json()).data.user.role, role);
    step = "dashboard";
    await nav.waitFor({ timeout: 30000 });
    await p.waitForLoadState("networkidle");
    step = "daily briefing";
    const actions = p.getByRole("navigation", { name: "Dashboard actions" });
    await actions.waitFor();
    assert((await actions.locator("a").count()) >= 3);
    if (role !== "parent") await p.locator(".metrics35").first().waitFor();
    await p
      .getByRole("region", { name: "Daily briefing" })
      .getByText(/unread/)
      .first()
      .waitFor();
    step = "search";
    await p.keyboard.press("Control+k");
    const response = p.waitForResponse(
      (r) => r.url().includes("/inbox?") && r.url().includes("q=inbox"),
    );
    await p.getByRole("combobox", { name: "Search pages" }).fill("inbox");
    assert((await response).ok());
    await p.keyboard.press("Escape");
    const links = await nav.locator("a").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    assert(links.includes("/profile") && links.includes("/inbox"));
    const denied = role === "super_admin" ? "/documents" : "/settings";
    assert(!links.includes(denied));
    for (const path of links) {
      step = path;
      await nav.locator('a[href="' + path + '"]').click();
      await p.waitForURL(site + path);
      await p.waitForLoadState("networkidle", { timeout: 25000 });
      const main = p.locator("main");
      if (path === "/assignments") {
        await main.getByText("Course library · Notes and quizzes", { exact: true }).click();
        const picker = main.locator("details .course-pick select");
        await picker.waitFor();
        await p.waitForLoadState("networkidle");
        if ((await picker.locator("option").count()) > 1) {
          const loaded = p.waitForResponse((r) => r.url().includes("/lessons?"));
          await picker.selectOption({ index: 1 });
          assert((await loaded).ok());
          console.log("Course library loaded", role);
        } else console.log("Course library opened without courses", role);
      }
      if (path === "/insights" || path === "/performance") {
        const picker = main.locator(".course-pick select");
        if ((await picker.locator("option").count()) > 1) {
          await picker.selectOption({ index: 1 });
          if (path === "/insights") {
            await main.getByLabel("Internal marks out of 30").fill("20");
            await main.getByLabel("Target grade").selectOption("90");
            await main.getByText("External target · 70/70").waitFor();
          } else {
            await main.getByRole("button", { name: "Low attendance", exact: true }).click();
            await main.getByRole("button", { name: "Low attendance", pressed: true }).waitFor();
          }
          console.log("Verified course planning", role);
        } else console.log("No course available for planning check", role);
      }
      const body = await main.innerText();
      if (
        !body.trim() ||
        /Access restricted|something went wrong|failed to load|could not load|network error/i.test(
          body,
        )
      )
        errors.add("content " + path);
      await p.setViewportSize({ width: 360, height: 800 });
      if (
        await p.evaluate(
          () => globalThis.document.documentElement.scrollWidth > globalThis.innerWidth + 1,
        )
      )
        errors.add("overflow " + path);
      await p.setViewportSize({ width: 1366, height: 900 });
      count++;
    }
    step = "mobile navigation";
    await p.setViewportSize({ width: 360, height: 800 });
    await button("Menu").click();
    await p.locator('dialog nav a[href="/profile"]').click();
    await p.waitForURL(site + "/profile");
    await p.setViewportSize({ width: 1366, height: 900 });
    step = "restricted route";
    await p.goto(site + denied);
    await p.getByText("Access restricted", { exact: true }).waitFor({ timeout: 20000 });
    step = "refresh";
    await p.goto(site + "/profile");
    await nav.waitFor({ timeout: 20000 });
    step = "sign out";
    await button("Sign out").click();
    await p.locator("dialog").getByRole("button", { name: "Sign out", exact: true }).click();
    await p.waitForURL(site + "/login");
    await p.goto(site + "/profile");
    await p.waitForURL(site + "/login");
    step = "completed";
  } catch (e) {
    errors.add(step + " " + e.name);
  } finally {
    if (step !== "completed" && (await nav.isVisible())) {
      await p.setViewportSize({ width: 1366, height: 900 });
      try {
        await button("Sign out").click({ timeout: 1500 });
        await p
          .getByRole("dialog")
          .getByRole("button", { name: "Sign out", exact: true })
          .click({ timeout: 1500 });
        await p.waitForURL(site + "/login");
      } catch {
        errors.add("logout incomplete");
      }
    }
    await context.close();
    const result = { role, count, step, errors: [...errors] };
    results.push(result);
    console.log(JSON.stringify(result));
  }
}
try {
  const todo = accounts.filter(([role]) => !process.argv[2] || role === process.argv[2]);
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      while (todo.length) await check(todo.shift());
    }),
  );
  if (results.some((r) => r.errors.length) || results.length !== (process.argv[2] ? 1 : 7))
    process.exitCode = 1;
} finally {
  await browser.close();
}

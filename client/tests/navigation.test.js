import test from "node:test";
import assert from "node:assert/strict";
import { navigation, matches } from "../src/components/layout/navigation.js";
const links = [
  ["/", "Overview", null, "dashboard"],
  ["/fees", "Fees", null, "fees"],
  ["/family", "Family portal", null, "family"],
  ["/new", "New", null, "new"],
  ["/institution", "Institution", null, "institution"],
];
test("search and shortcuts respect available pages and preserve new routes", () => {
  const { allowed, grouped, quick } = navigation(links, "admin", (_, key) => key !== "institution");
  assert.equal(matches(allowed, "payroll").length, 0);
  assert.equal(matches(allowed, " INVoiCe fees ")[0][0], "/fees");
  assert.deepEqual(
    quick.map(([url]) => url),
    ["/"],
  );
  assert.deepEqual(grouped.flatMap(([, items]) => items).sort(), allowed.slice().sort());
});
test("shared modules match only permitted task aliases", () => {
  const student = (action) => action === "events";
  assert.equal(matches(links, "payroll", student).length, 0);
  assert.equal(matches(links, "events", student).length, 1);
  assert.equal(matches(links, "salary", (action) => action === "payroll")[0][0], "/institution");
});
test("parent shortcuts avoid the dashboard redirect", () => {
  const { quick, allowed } = navigation(links, "parent", () => true);
  assert.equal(quick[0][0], "/family");
  assert.ok(!allowed.some(([path]) => path === "/"));
});

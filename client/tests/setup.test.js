import { test } from "node:test";
import assert from "node:assert/strict";
import { spreadsheet } from "../src/components/ui/sheet.js";
import { csvFile } from "../src/features/desk/report.js";

test("selected page exports keep spreadsheet formulas as text", async () => {
  const rows = [
    ["Label", "Amount"],
    [" =1+2", "<a>&"],
    ["first, second", "1"],
  ];
  const csv = await csvFile(rows).text();
  assert.match(csv, /"' =1\+2"/);
  assert.match(csv, /"first, second"/);
  const xml = await spreadsheet(rows).text();
  assert.match(xml, /ss:Type="String"> =1\+2/);
  assert.match(xml, /&lt;a&gt;&amp;/);
  assert.doesNotMatch(xml, /ss:Formula/);
});

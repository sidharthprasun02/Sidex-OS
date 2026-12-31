import { test, expect } from "@jest/globals";
import { readFileSync } from "node:fs";
import { can, permissions, roles } from "../config/permissions.js";
import { checkPermission } from "../middleware/auth.js";

test("committed base policy matches every role and permission middleware decision", () => {
  const [header, , ...rows] = readFileSync(
    new URL("../../docs/permission-matrix.md", import.meta.url),
    "utf8",
  )
    .split(/\r?\n/)
    .filter((line) => line.startsWith("|"))
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((s) => s.trim()),
    );
  expect(header.slice(1)).toEqual(roles);
  expect(rows.map(([resource]) => resource)).toEqual(
    [...new Set(roles.flatMap((role) => Object.keys(permissions[role])))].sort(),
  );
  for (const [resource, ...cells] of rows) {
    const actions = new Set([
      "unknown",
      ...cells.flatMap((c) => c.split(", ")),
      ...roles.flatMap((role) => permissions[role][resource] ?? []),
    ]);
    for (const [index, role] of [...roles, "unknown"].entries()) {
      const allowed = (cells[index] ?? "").split(", ");
      for (const action of actions) {
        const permitted = action !== "-" && allowed.includes(action);
        let granted = false;
        try {
          checkPermission(resource, action)({ user: { role } }, null, () => {
            granted = true;
          });
        } catch (error) {
          if (error.httpStatus !== 403) throw error;
        }
        if (granted !== permitted || can(role, resource, action) !== permitted)
          throw Error([role, resource, action].join(" "));
      }
    }
  }
});

import { writeFile } from "node:fs/promises";
import { permissions, roles } from "./config/permissions.js";

const resources = [...new Set(roles.flatMap((role) => Object.keys(permissions[role])))].sort();
const lines = [
  "# Sidex OS base permissions",
  "",
  "Each cell lists allowed actions. A dash denies every action. Unlisted actions and unknown roles are denied. These are base role permissions. Department, course, ownership, verified family links, active duty, subscription and module checks can further restrict access. Platform operator access uses a separate authentication system. See the authority and workflow boundaries in implementation-status.md.",
  "",
  "Review every change to this table before granting access. Regenerate from the server directory with node permission-matrix.mjs after a policy change. The regression suite checks the committed table independently of regeneration.",
  "",
  "| Resource | " + roles.join(" | ") + " |",
  "|---|" + "---|".repeat(roles.length),
  ...resources.map(
    (resource) =>
      "| " +
      resource +
      " | " +
      roles
        .map((role) => [...new Set(permissions[role][resource] ?? [])].sort().join(", ") || "-")
        .join(" | ") +
      " |",
  ),
  "",
];
await writeFile(new URL("../docs/permission-matrix.md", import.meta.url), lines.join("\n"));

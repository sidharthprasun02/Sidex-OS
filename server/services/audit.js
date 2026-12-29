import { AsyncLocalStorage } from "node:async_hooks";
import { Audit } from "../models/Operations.js";
const context = new AsyncLocalStorage();
export function track(req, res, next) {
  if (req.method === "GET") return next();
  context.run(req, next);
}
// Called inside the same transaction as each domain mutation. Never persist request bodies.
export async function logMutation(result) {
  const req = context.getStore();
  if (!req || result?.replayed === true) return;
  // Appointments retain their own transaction history. A general audit entry
  // would disclose student participation to office users.
  if (req.baseUrl === "/api/support" && req.path === "/appointments") return;
  const [resource, id, verb] = (
    req.baseUrl === "/api/university" ? "university/" + req.path.slice(1) : req.path.slice(1)
  ).split("/");
  const action =
    (["services", "releases"].includes(resource) ? req.body.action : null) ||
    (resource === "university" ? id : null) ||
    (["registration", "questions"].includes(resource) &&
    ["decision", "paper", "elective"].includes(id)
      ? id
      : null) ||
    verb ||
    (["administration", "attendance"].includes(resource) && id ? id : null) ||
    { PATCH: "update", DELETE: "delete" }[req.method] ||
    (["attendance", "marks"].includes(resource) ? "save" : "create");
  await Audit.create({
    actor: req.user._id,
    name: req.user.name,
    resource: req.identityAction ? "desk" : req.auditCourse ? "attendance" : resource,
    action: req.identityAction || (req.auditCourse ? "checkin" : action),
    target:
      req.auditCourse ||
      result?.id ||
      (resource === "attendance" ? req.body.course : null) ||
      id ||
      req.body.course,
    count: result?.saved || 1,
  });
}

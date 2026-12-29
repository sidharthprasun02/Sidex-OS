import { Router } from "express";
import { z } from "zod";
import { InboxRead } from "../models/Operations.js";
import { checkPermission } from "../middleware/auth.js";
import { ok, fail, validate } from "../utils/http.js";
import { inboxItems } from "../services/inbox.js";
import { mutate } from "../services/registrar.js";
import { pageOf } from "../services/teaching.js";
export const inbox = Router();
inbox.use(checkPermission("notices", "read"));
const query = z.strictObject({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  size: z.coerce.number().int().min(1).max(50).default(10),
  q: z.string().trim().max(80).default(""),
  filter: z
    .enum([
      "Unread",
      "Read",
      "Important",
      "Transfer",
      "Timetable",
      "Attendance",
      "Notice",
      "Fees",
      "Assignment",
      "Campus",
      "Exam",
      "Event",
      "Interview",
      "Offer",
    ])
    .optional(),
  sort: z.enum(["date", "kind", "title"]).default("date"),
  order: z.enum(["asc", "desc"]).default("desc"),
});
inbox.get("/", async (req, res) => {
  const parsed = query.safeParse(req.query);
  if (!parsed.success) fail(400, "Invalid inbox filters.");
  const rows = await inboxItems(req.user),
    { filter, q } = parsed.data;
  const shown = rows.filter(
    (r) =>
      (!filter ||
        filter === r.kind ||
        filter === (r.read ? "Read" : "Unread") ||
        (filter === "Important" && r.important)) &&
      (r.title + " " + r.detail).toLowerCase().includes(q.toLowerCase()),
  );
  ok(res, { ...pageOf(shown, parsed.data), unread: rows.filter((r) => !r.read).length });
});
inbox.post(
  "/read",
  validate(
    z.strictObject({
      keys: z
        .array(z.string().regex(/^[a-f0-9]{64}$/))
        .min(1)
        .max(50),
      read: z.boolean(),
    }),
  ),
  async (req, res) => {
    const user = req.user._id,
      keys = [...new Set(req.body.keys)];
    ok(
      res,
      await mutate(async () => {
        const visible = new Set((await inboxItems(req.user)).map((r) => r._id));
        if (keys.some((k) => !visible.has(k)))
          fail(404, "Message unavailable. Refresh your inbox.");
        if (req.body.read)
          await InboxRead.bulkWrite(
            keys.map((key) => ({
              updateOne: {
                filter: { user, key },
                update: { $set: { expires: new Date(Date.now() + 60 * 86400000) } },
                upsert: true,
              },
            })),
          );
        else await InboxRead.deleteMany({ user, key: { $in: keys } });
        return { id: String(user), saved: keys.length };
      }),
    );
  },
);

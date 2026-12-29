import { within, state, control, portal, current } from "../config/tenant.js";
import { alertsEnabled, sendMail } from "../services/mail.js";
import { Subscription, Notice } from "../models/Operations.js";
import { User } from "../models/User.js";
import { noticesFor } from "./operations.js";
import { inboxItems } from "./inbox.js";

// Each unique subscription owns two recurring jobs. A lease fences late completions,
// and the delivery key stays stable until a successful checkpoint.
async function deliverBatch(config, send, now, digest) {
  if (!alertsEnabled(config)) return;
  const local = new Date(+now + 19800000);
  if (digest && local.getUTCHours() < 8) return;
  const day = local.toISOString().slice(0, 10);
  const cutoff = new Date(+now - 5000);
  const prefix = digest ? "digest" : "notice";
  const lease = prefix + "Lease",
    attempts = prefix + "Attempts",
    failed = prefix + "Failed",
    code = prefix + "Code",
    retry = digest ? "digestRetry" : "retryAfter";
  const available = (key, time) => ({ $or: [{ [key]: null }, { [key]: { $lte: time } }] });
  const enabled = digest ? { digest: true, digestDay: { $ne: day } } : { notices: { $ne: false } };
  for (let i = 0; i < (digest ? 10 : 15); i++) {
    const until = new Date(Date.now() + 120000);
    const row = await Subscription.findOneAndUpdate(
      {
        ...enabled,
        [failed]: null,
        $and: [
          available(lease, new Date()),
          available(retry, now),
          digest
            ? available("digestCheck", new Date(+now - 3600000))
            : { checked: { $lt: new Date(+now - 60000) } },
        ],
      },
      { $set: { [lease]: until } },
      { sort: digest ? { digestCheck: 1 } : { checked: 1 }, returnDocument: "after" },
    ).lean();
    if (!row) break;
    const where = {
      _id: row._id,
      ...enabled,
      [lease]: until,
      ...(!digest ? { checked: row.checked } : {}),
    };
    let status = 0;
    try {
      const user = await User.findOne({ _id: row.user, active: true, mustChangePassword: false });
      const needed =
        user &&
        (digest
          ? (await inboxItems(user, true)).some((r) => !r.read)
          : await Notice.exists({
              ...(await noticesFor(user)),
              createdAt: { $gt: row.checked, $lte: cutoff },
              author: { $ne: user._id },
            }));
      if (needed && (await Subscription.exists(where))) {
        const tenant = current()?.tenant._id || "";
        const result = await sendMail(config, send, {
          kind: digest ? "reminder" : "notice",
          id:
            tenant +
            (digest
              ? "reminder-" + row.user + "-" + day
              : "notice-" + row._id + "-" + row.checked.getTime()),
          to: user.email,
          subject: digest ? "Sidex OS reminders" : "New Sidex OS announcements",
          text: digest
            ? "Sign in to review reminders and manage email preferences at " +
              config.CLIENT_ORIGIN +
              "/inbox"
            : "Sign in to read new announcements at " +
              config.CLIENT_ORIGIN +
              "/notices. You can turn off email alerts on that page.",
        });
        if (!result.ok) {
          status = result.status || 503;
          throw Error("Delivery failed");
        }
      }
      const updates = digest
        ? { digestCheck: now, ...(needed ? { digestDay: day } : {}) }
        : { checked: cutoff };
      await Subscription.updateOne(where, {
        $set: updates,
        $unset: { [lease]: 1, [attempts]: 1, [code]: 1, [retry]: 1 },
      });
    } catch {
      const count = (row[attempts] || 0) + 1;
      const stop = count >= 5 || (status >= 400 && status < 500 && ![408, 429].includes(status));
      const delay = Math.max(status === 429 ? 3600000 : 0, 60000 * 2 ** (count - 1));
      await Subscription.updateOne(where, {
        $set: {
          [attempts]: count,
          [code]: status,
          ...(stop ? { [failed]: now } : { [retry]: new Date(+now + delay) }),
        },
        $unset: { [lease]: 1 },
      });
      if (!status || status === 429 || status >= 500) break;
    }
  }
}
export const dispatch = (config, send = fetch, now = new Date()) =>
  deliverBatch(config, send, now, false);
export const dispatchReminders = (config, send = fetch, now = new Date()) =>
  deliverBatch(config, send, now, true);
export function startNotifications(config) {
  if (!alertsEnabled(config)) return;
  async function deliver(config) {
    try {
      await dispatch(config);
    } catch {
      console.warn("Email alerts delayed. Check provider configuration and limits.");
    }
    try {
      await dispatchReminders(config);
    } catch {
      console.warn("Email reminders delayed.");
    }
  }
  async function run() {
    try {
      if (!config.MULTI_TENANT) await deliver(config);
      else
        for await (const t of control("institutions").find()) {
          if (["suspended", "read-only"].includes(state(t))) continue;
          try {
            await within(t, () => deliver({ ...config, CLIENT_ORIGIN: portal(t) }));
          } catch {
            console.warn("Institution notification job delayed.");
          }
        }
    } catch {
      console.warn("Notification scheduling delayed.");
    } finally {
      const timer = setTimeout(run, 60000);
      if (config.NOTIFICATION_MODE !== "worker") timer.unref();
    }
  }
  void run();
}

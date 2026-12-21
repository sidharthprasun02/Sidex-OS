import { tenantModel } from "../config/tenant.js";
import { createPrivateKey, createPublicKey, sign } from "node:crypto";
import mongoose from "mongoose";
import { fail, ok } from "../utils/http.js";

const devices = tenantModel(
  "PushDevice",
  new mongoose.Schema(
    {
      user: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true, ref: "User" },
      endpoint: { type: String, required: true, unique: true, select: false },
      expires: { type: Date, expires: 0, required: true },
    },
    { collection: "campus_push_devices" },
  ),
);

export function provider(value) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.port &&
      !url.username &&
      !url.password &&
      !url.hash &&
      url.pathname.length > 1 &&
      ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"].includes(
        url.hostname,
      )
    );
  } catch {
    return false;
  }
}
export function identity(env = process.env) {
  if (!env.PUSH_PRIVATE_KEY || !/^mailto:[^\s@]+@[^\s@]+$/.test(env.PUSH_CONTACT)) return null;
  const key = createPrivateKey({
    key: Buffer.from(env.PUSH_PRIVATE_KEY, "base64"),
    type: "pkcs8",
    format: "der",
  });
  const { x, y, crv } = createPublicKey(key).export({ format: "jwk" });
  if (crv !== "P-256") throw new Error("Expected P-256");
  return {
    key,
    contact: env.PUSH_CONTACT,
    publicKey: Buffer.concat([
      Buffer.from([4]),
      Buffer.from(x, "base64url"),
      Buffer.from(y, "base64url"),
    ]).toString("base64url"),
  };
}
export function authorization(id, endpoint) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const token =
    encode({ typ: "JWT", alg: "ES256" }) +
    "." +
    encode({
      aud: new URL(endpoint).origin,
      exp: Math.floor(Date.now() / 1000) + 3600,
      sub: id.contact,
    });
  const signature = sign("sha256", Buffer.from(token), {
    key: id.key,
    dsaEncoding: "ieee-p1363",
  }).toString("base64url");
  return "vapid t=" + token + "." + signature + ", k=" + id.publicKey;
}
export async function preference(req, res) {
  const user = req.user._id;
  const endpoint = req.body.endpoint;
  if (req.method === "DELETE") {
    await devices.deleteOne({ user, endpoint });
  } else {
    if (!identity()) fail(503, "Campus alerts are unavailable.");
    await devices.updateOne(
      { user },
      { $set: { endpoint, expires: new Date(Date.now() + 90 * 86400000) } },
      { upsert: true },
    );
  }
  ok(res, { enabled: req.method !== "DELETE" });
}
export function broadcastable(n) {
  return !!n.important && !n.course && !n.department && !n.batch && !n.role;
}
export async function broadcast(notice) {
  if (!broadcastable(notice)) return;
  const id = identity();
  if (!id) return;
  const pending = [];
  async function send(device) {
    if (!provider(device.endpoint)) return;
    const result = await fetch(device.endpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(6000),
      headers: { TTL: "3600", Authorization: authorization(id, device.endpoint) },
    });
    await result.body?.cancel();
    if ([404, 410].includes(result.status))
      await devices.deleteOne({ _id: device._id, endpoint: device.endpoint });
    else if (!result.ok) console.warn("Push provider declined delivery", result.status);
  }
  for await (const device of devices
    .find({ expires: { $gt: new Date() } })
    .select("+endpoint")
    .lean()
    .cursor()) {
    pending.push(send(device).catch(() => console.warn("Push delivery failed")));
    if (pending.length === 8) await Promise.all(pending.splice(0));
  }
  await Promise.all(pending);
}

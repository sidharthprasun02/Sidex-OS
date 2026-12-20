import { createHmac, createHash } from "node:crypto";

export const hasMail = (c) =>
  Boolean((c.MAIL_RELAY_URL && c.MAIL_SECRET) || (c.RESEND_API_KEY && c.MAIL_FROM));
export const alertsEnabled = (c) => !c.MAIL_TEST_TO && hasMail(c);

export async function sendMail(config, send, { kind, to, id, token, subject, text }) {
  if (!hasMail(config) || (config.MAIL_TEST_TO && to !== config.MAIL_TEST_TO))
    return { ok: false, status: 403 };
  const headers = { "Content-Type": "application/json" };
  const request = {
    method: "POST",
    signal: AbortSignal.timeout(20000),
    headers,
    redirect: "error",
  };
  if (config.MAIL_RELAY_URL) {
    if (/\.test$/i.test(to)) return { ok: true, status: 204 };
    const payload = JSON.stringify({
      kind,
      to,
      time: Date.now(),
      id: createHash("sha256")
        .update(id || token)
        .digest("hex"),
      token,
    });
    const signature = createHmac("sha256", config.MAIL_SECRET).update(payload).digest("base64url");
    const response = await send(config.MAIL_RELAY_URL, {
      ...request,
      redirect: "manual",
      body: JSON.stringify({ payload, signature }),
    });
    let result = response;
    if ([302, 303].includes(response.status)) {
      const url = new URL(response.headers.get("location"));
      if (url.origin !== "https://script.googleusercontent.com")
        throw Error("Invalid mail response");
      result = await send(url.href, { signal: request.signal, redirect: "error" });
    }
    if (!result.ok) return { ok: false, status: result.status };
    const { status } = await result.json();
    return { ok: status === 200, status: Number.isInteger(status) ? status : 503 };
  }
  headers.Authorization = "Bearer " + config.RESEND_API_KEY;
  if (id) headers["Idempotency-Key"] = id;
  return send("https://api.resend.com/emails", {
    ...request,
    body: JSON.stringify({ from: config.MAIL_FROM, to: [to], subject, text }),
  });
}

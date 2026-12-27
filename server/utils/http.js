export const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });
export const fail = (status, message, publicCode) => {
  throw Object.assign(new Error(message), { httpStatus: status, publicCode });
};
export function errors(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err.code === 11000)
    return res.status(409).json({
      success: false,
      error: {
        message:
          "A record already exists for " + Object.keys(err.keyPattern || {}).join(", ") + ".",
      },
    });
  const status = err.httpStatus || ([400, 413, 415].includes(err.status) ? err.status : 500);
  if (status === 500) console.error("Request failed", err.name);
  const message = err.httpStatus
    ? err.message
    : status === 500
      ? "Service unavailable. Please retry."
      : "Invalid request body.";
  res.status(status).json({ success: false, error: { message, code: err.publicCode } });
}
export const validate = (schema) => (req, res, next) => {
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) fail(400, parsed.error.issues[0].message);
  req.body = parsed.data;
  next();
};

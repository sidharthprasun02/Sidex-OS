import { z } from "zod";
import { Setup } from "./setup.js";
import { defaults, RuleVersion, latest } from "../config/rules.js";
import { authorize, checkPermission } from "../middleware/auth.js";
import { mutate } from "../services/registrar.js";
import { validate, fail, ok } from "../utils/http.js";
const key = "institution";
const int = (a, b) => z.number().int().min(a).max(b);
const text = (n) => z.string().trim().max(n);
const unique = (items) => new Set(items).size === items.length;
const colour = z.string().regex(/^#[a-fA-F0-9]{6}$/);
const image = z
  .string()
  .max(95000)
  .regex(/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/)
  .refine((value) => {
    const bytes = Buffer.from(value.slice(22), "base64");
    if (bytes.length < 33 || bytes.length > 70000 || bytes.toString("ascii", 12, 16) !== "IHDR")
      return false;
    return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)].every((n) => n > 0 && n <= 1024);
  }, "Choose a PNG up to 70 KB and 1024 pixels per side.")
  .or(z.literal(""));
const profile = z.strictObject({
  name: text(100).min(2),
  code: z.string().regex(/^[a-zA-Z0-9_-]{2,20}$/),
  logo: image,
  favicon: image,
  address: text(400),
  contact: text(100),
  website: z
    .url({ protocol: /^https$/ })
    .max(256)
    .or(z.literal("")),
  email: z.email().max(254).or(z.literal("")),
  affiliation: text(160),
  campus: text(300),
  accent: colour,
  secondary: colour,
  timeZone: text(80).refine(
    (v) => Intl.supportedValuesOf("timeZone").includes(v) || ["Asia/Kolkata", "UTC"].includes(v),
    "Select a supported time zone.",
  ),
  currency: z.enum(Intl.supportedValuesOf("currency")),
});
const rules = z
  .strictObject({
    internal: int(1, 99),
    external: int(1, 99),
    attendanceMinimum: int(1, 100),
    creditMode: z.enum(["weighted", "equal"]),
    bands: z
      .array(z.tuple([int(0, 100), z.string().regex(/^[A-Z][A-Z0-9+-]{0,5}$/), int(0, 10)]))
      .min(2)
      .max(11),
    maxBacklogs: int(0, 100).nullable(),
    requireResults: z.boolean(),
    semesters: int(1, 16),
    duration: int(5, 240),
    workingDays: z.array(int(1, 7)).min(1).max(7).refine(unique),
    holidays: z.array(z.iso.date()).max(250).refine(unique),
    examTypes: z.array(text(48).min(1)).min(1).max(20).refine(unique),
  })
  .refine((r) => r.internal + r.external === 100, "Internal and external marks must total 100.")
  .refine(
    ({ bands: b }) =>
      unique(b.map((x) => x[1])) &&
      b.at(-1).join(",") === "0,F,0" &&
      b.every(([min, , points], i) => !i || (min < b[i - 1][0] && points < b[i - 1][2])),
    "Use unique grades and descending thresholds and points ending with 0,F,0.",
  );
async function branding() {
  const s = await Setup.findById(key).select("name code branding revision").lean();
  return {
    revision: s?.revision || 0,
    profile: {
      accent: "#0066e8",
      secondary: "#0056c7",
      timeZone: "Asia/Kolkata",
      currency: "INR",
      address: "",
      contact: "",
      website: "",
      email: "",
      affiliation: "",
      campus: "",
      logo: "",
      favicon: "",
      ...s?.branding,
      name: s?.name || "",
      code: s?.code || "",
    },
  };
}
export async function publicBrand(req, res) {
  const { profile } = await branding();
  ok(res, profile);
}
export function customize(router, config) {
  const providers = [
    {
      name: "Google Workspace",
      registration: !!(config.GOOGLE_INSTITUTION_CLIENT_ID && config.GOOGLE_INSTITUTION_DOMAIN),
      enabled: false,
    },
    {
      name: "Microsoft Entra ID",
      registration: !!(
        config.MICROSOFT_INSTITUTION_CLIENT_ID && config.MICROSOFT_INSTITUTION_TENANT_ID
      ),
      enabled: false,
    },
  ];

  const gate = [authorize("super_admin"), checkPermission("settings", "update")];
  router.get("/settings/institution", ...gate, async (req, res) => {
    const versions = await RuleVersion.find()
      .sort({ _id: -1 })
      .limit(20)
      .select("rules createdAt")
      .lean();
    ok(res, { ...(await branding()), providers, rules: versions[0]?.rules || defaults, versions });
  });
  router.patch(
    "/settings/institution",
    ...gate,
    validate(z.strictObject({ revision: int(0, 2147483647), profile })),
    async (req, res) => {
      const {
        revision,
        profile: { name, code, ...identity },
      } = req.body;
      await mutate(async () => {
        const s = await Setup.findById(key).lean();
        if ((s?.revision || 0) !== revision) fail(409, "Profile changed. Reload before saving.");
        const reset = s?.name !== name || s?.code !== code;
        await Setup.updateOne(
          { _id: key },
          {
            $set: {
              name,
              code,
              branding: identity,
              revision: revision + 1,
              ...(reset ? { review: null, launched: null } : {}),
            },
          },
          { upsert: true },
        );
        return { id: key };
      });
      ok(res, await branding());
    },
  );
  router.post(
    "/settings/rules",
    ...gate,
    validate(z.strictObject({ version: int(0, 2147483647), rules })),
    async (req, res) => {
      const { version, rules } = req.body;
      const result = await mutate(async () => {
        if ((await latest()).version !== version)
          fail(409, "Policy changed. Reload before publishing.");
        const number = version + 1;
        await RuleVersion.create({
          _id: number,
          rules: { ...rules, version: number },
          author: req.user._id,
        });
        return { id: "policy-" + number };
      });
      ok(res, result, 201);
    },
  );
  router.get("/academic-options", async (req, res) => {
    const { examTypes, workingDays, holidays, duration, semesters } = await latest();
    ok(res, { examTypes, workingDays, holidays, duration, semesters });
  });
}

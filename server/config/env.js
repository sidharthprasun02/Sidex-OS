import "dotenv/config";
import { z } from "zod";
export function config(env = process.env) {
  const production = env.NODE_ENV === "production";
  const origin = z
    .string()
    .url()
    .refine((value) => {
      const url = URL.canParse(value) && new URL(value);
      return (
        url &&
        url.origin === value &&
        (url.protocol === "https:" ||
          (!production &&
            url.protocol === "http:" &&
            ["localhost", "127.0.0.1"].includes(url.hostname)))
      );
    });
  const schema = z.object({
    MONGO_POOL_SIZE: z.coerce.number().int().min(1).max(30).default(10),
    PAYMENT_PROVIDER: z.enum(["disabled", "razorpay_test"]).default("disabled"),
    RAZORPAY_KEY_ID: z.string().optional(),
    RAZORPAY_KEY_SECRET: z.string().optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
    MULTI_TENANT: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    PLATFORM_DATABASE_LIMIT: z.coerce.number().int().positive().optional(),
    PLATFORM_COLLECTION_LIMIT: z.coerce.number().int().positive().optional(),
    PLATFORM_STORAGE_LIMIT_MB: z.coerce.number().int().positive().optional(),
    PLATFORM_BASE: z
      .string()
      .toLowerCase()
      .regex(/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/)
      .optional(),
    PLATFORM_ORIGIN: origin.optional(),
    PLATFORM_EMAIL: z.email().optional(),
    PLATFORM_PASSWORD_HASH: z
      .string()
      .regex(/^\$2[aby]\$\d{2}\$.{53}$/)
      .optional(),
    PLATFORM_SECRET: z.string().min(48).optional(),
    GOOGLE_INSTITUTION_CLIENT_ID: z.string().trim().max(256).optional(),
    GOOGLE_INSTITUTION_DOMAIN: z.string().trim().max(253).optional(),
    MICROSOFT_INSTITUTION_CLIENT_ID: z.string().trim().max(128).optional(),
    MICROSOFT_INSTITUTION_TENANT_ID: z.string().trim().max(128).optional(),
    BACKUP_VERIFIED_AT: z.iso.datetime().optional(),
    NOTIFICATION_MODE: z.enum(["inline", "external", "worker"]).default("inline"),
    MAIL_TEST_TO: z.email().optional(),
    MAIL_SECRET: z.string().trim().min(48).optional(),
    MAIL_RELAY_URL: z
      .string()
      .trim()
      .regex(/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/)
      .optional(),
    RESEND_API_KEY: z.string().trim().optional(),
    MAIL_FROM: z.union([z.email(), z.literal("")]).optional(),
    PORT: z.coerce.number().int().min(1).max(65535).default(4100),
    MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//),
    JWT_SECRET: z.string().min(32),
    CLIENT_ORIGIN: origin,
    LEGACY_CLIENT_ORIGIN: origin.optional(),
  });
  const result = schema.safeParse(env);
  if (!result.success)
    throw new Error(
      "Missing or invalid configuration: " +
        result.error.issues.map((i) => i.path.join(".")).join(", "),
    );
  if (Boolean(result.data.MAIL_SECRET) !== Boolean(result.data.MAIL_RELAY_URL))
    throw new Error("Set MAIL_SECRET and MAIL_RELAY_URL together.");
  const cfg = result.data;
  if (
    cfg.PAYMENT_PROVIDER === "razorpay_test" &&
    (production ||
      cfg.MULTI_TENANT ||
      !/^rzp_test_[A-Za-z0-9]+$/.test(cfg.RAZORPAY_KEY_ID || "") ||
      !cfg.RAZORPAY_KEY_SECRET?.trim() ||
      !cfg.RAZORPAY_WEBHOOK_SECRET?.trim() ||
      cfg.RAZORPAY_KEY_SECRET === cfg.RAZORPAY_WEBHOOK_SECRET)
  )
    throw Error(
      "Use separate Razorpay test credentials and webhook secret in single-campus development only.",
    );
  if (
    cfg.MULTI_TENANT &&
    (!cfg.PLATFORM_BASE ||
      !cfg.PLATFORM_ORIGIN ||
      !cfg.PLATFORM_EMAIL ||
      !cfg.PLATFORM_PASSWORD_HASH ||
      !cfg.PLATFORM_SECRET ||
      cfg.JWT_SECRET === cfg.PLATFORM_SECRET)
  )
    throw Error("Set separate platform credentials and domain settings.");
  return { ...result.data, production };
}

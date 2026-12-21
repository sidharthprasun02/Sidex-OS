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
    GOOGLE_INSTITUTION_CLIENT_ID: z.string().trim().max(256).optional(),
    GOOGLE_INSTITUTION_DOMAIN: z.string().trim().max(253).optional(),
    MICROSOFT_INSTITUTION_CLIENT_ID: z.string().trim().max(128).optional(),
    MICROSOFT_INSTITUTION_TENANT_ID: z.string().trim().max(128).optional(),
    BACKUP_VERIFIED_AT: z.iso.datetime().optional(),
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
  return { ...result.data, production };
}

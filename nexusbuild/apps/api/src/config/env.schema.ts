import { z } from "zod";

/**
 * The app refuses to boot on a missing or malformed variable — no silent
 * `undefined` in production. See 01-ARCHITECTURE.md §7.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  APP_URL: z.string().url(),
  API_URL: z.string().url(),

  DATABASE_URL: z.string().min(1),
  DATABASE_REPLICA_URL: z.string().optional(),

  REDIS_URL: z.string().min(1),
  REDIS_PREFIX: z.string().default("nb:v1"),

  JWT_ALGORITHM: z.literal("RS256").default("RS256"),
  JWT_PRIVATE_KEY_BASE64: z.string().min(1),
  JWT_PUBLIC_KEY_BASE64: z.string().min(1),
  JWT_ACCESS_TTL: z.coerce.number().int().positive().default(900),
  JWT_REFRESH_TTL: z.coerce.number().int().positive().default(1209600),
  JWT_ISSUER: z.string().default("nexusbuild"),
  JWT_AUDIENCE: z.string().default("nexusbuild-web"),

  BOOTSTRAP_ADMIN_EMAIL: z.string().email(),
  BOOTSTRAP_ADMIN_PASSWORD: z.string().min(12),
  BOOTSTRAP_ADMIN_NAME: z.string().default("System Administrator"),
  BOOTSTRAP_FORCE_PASSWORD_CHANGE: z.coerce.boolean().default(true),
  BOOTSTRAP_ORG_NAME: z.string().default("BuildCorp"),
  BOOTSTRAP_ORG_TIMEZONE: z.string().default("Asia/Colombo"),
  BOOTSTRAP_ORG_CURRENCY: z.string().length(3).default("LKR"),

  S3_ENDPOINT: z.string().default("http://localhost:9000"),
  S3_REGION: z.string().default("us-east-1"),
  S3_BUCKET: z.string().default("nexusbuild"),
  S3_ACCESS_KEY: z.string().default("minioadmin"),
  S3_SECRET_KEY: z.string().default("minioadmin"),
  S3_FORCE_PATH_STYLE: z.coerce.boolean().default(true),
  S3_PRESIGN_TTL: z.coerce.number().int().positive().default(600),

  MAIL_DRIVER: z.enum(["smtp", "resend", "ses", "log"]).default("log"),
  MAIL_HOST: z.string().default("localhost"),
  MAIL_PORT: z.coerce.number().int().default(1025),
  MAIL_USER: z.string().optional(),
  MAIL_PASSWORD: z.string().optional(),
  MAIL_FROM: z.string().default("NEXUS BUILD <no-reply@buildcorp.com>"),
  MAIL_REPLY_TO: z.string().default("support@buildcorp.com"),

  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),
  THROTTLE_TTL: z.coerce.number().int().positive().default(60),
  THROTTLE_LIMIT: z.coerce.number().int().positive().default(120),
  LOGIN_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  LOGIN_LOCKOUT_MINUTES: z.coerce.number().int().positive().default(15),
  CORS_ORIGINS: z.string().default("http://localhost:3000"),
  COOKIE_DOMAIN: z.string().default("localhost"),
  COOKIE_SECURE: z.coerce.boolean().default(false),

  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("debug"),
  SENTRY_DSN: z.string().optional(),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    // eslint-disable-next-line no-console
    console.error(`\n✖ Invalid environment configuration:\n${issues}\n`);
    throw new Error("Environment validation failed — refusing to boot.");
  }
  return parsed.data;
}

import { z } from 'zod';

const commaList = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  );

/** An http(s) URL without a trailing slash, so paths can be appended safely. */
const baseUrl = z.url({ protocol: /^https?$/ }).transform((value) => value.replace(/\/+$/, ''));

const MONNIFY_KEYS = [
  'MONNIFY_BASE_URL',
  'MONNIFY_API_KEY',
  'MONNIFY_SECRET_KEY',
  'MONNIFY_CONTRACT_CODE',
] as const;

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().default('0.0.0.0'),
    PORT: z.coerce.number().int().positive().default(3000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:3001')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      ),

    DATABASE_URL: z
      .string()
      .regex(/^postgres(ql)?:\/\//, 'must be a postgresql:// connection string'),

    FIREBASE_PROJECT_ID: z.string().min(1),
    GOOGLE_APPLICATION_CREDENTIALS: z.string().min(1).optional(),
    FIREBASE_CLIENT_EMAIL: z.string().min(1).optional(),
    FIREBASE_PRIVATE_KEY: z.string().min(1).optional(),

    /**
     * Number of proxies in front of the API (Railway: 1). Used to read the real client IP from
     * X-Forwarded-For. 0 = no proxy: the header is ignored, so it can't be spoofed.
     */
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
    /** Public https address of this API; Monnify sends customers back to it after paying. */
    PUBLIC_API_URL: baseUrl.optional(),

    // Monnify card payments. Required everywhere except tests (which use a fake client).
    MONNIFY_BASE_URL: baseUrl.optional(),
    MONNIFY_API_KEY: z.string().min(1).optional(),
    MONNIFY_SECRET_KEY: z.string().min(1).optional(),
    MONNIFY_CONTRACT_CODE: z.string().min(1).optional(),
    /** Optional allow-list of IPs that may call the Monnify webhook. Empty = allow any. */
    MONNIFY_WEBHOOK_IPS: commaList,

    /** How long a card order may wait for payment before it is cancelled. */
    PAYMENT_WINDOW_MINUTES: z.coerce
      .number()
      .int()
      .min(5)
      .max(24 * 60)
      .default(30),
    /** How often the API looks for missed card payments and overdue orders. */
    PAYMENT_CHECK_INTERVAL_SECONDS: z.coerce.number().int().min(10).max(3600).default(60),
    /** Bank transfers take longer (the restaurant has to see the money arrive on the POS). */
    TRANSFER_WINDOW_MINUTES: z.coerce
      .number()
      .int()
      .min(5)
      .max(48 * 60)
      .default(120),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'test') {
      for (const key of MONNIFY_KEYS) {
        if (!env[key]) {
          ctx.addIssue({ code: 'custom', path: [key], message: 'required (see .env.example)' });
        }
      }
    }
    if (env.NODE_ENV === 'production') {
      if (!env.PUBLIC_API_URL?.startsWith('https://')) {
        ctx.addIssue({
          code: 'custom',
          path: ['PUBLIC_API_URL'],
          message: 'required in production and must start with https://',
        });
      }
      if (env.MONNIFY_BASE_URL && !env.MONNIFY_BASE_URL.startsWith('https://')) {
        ctx.addIssue({ code: 'custom', path: ['MONNIFY_BASE_URL'], message: 'must use https' });
      }
    }
  })
  .superRefine((env, ctx) => {
    const hasInline = Boolean(env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY);
    if (!env.GOOGLE_APPLICATION_CREDENTIALS && !hasInline) {
      ctx.addIssue({
        code: 'custom',
        path: ['GOOGLE_APPLICATION_CREDENTIALS'],
        message:
          'Set GOOGLE_APPLICATION_CREDENTIALS, or both FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY',
      });
    }
  });

export type Config = z.infer<typeof EnvSchema>;

/**
 * Parse and validate configuration from environment variables.
 * Empty strings are treated as "not set" so a copied .env.example doesn't trip validation.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const cleaned = Object.fromEntries(
    Object.entries(env).filter(([, value]) => value !== undefined && value !== ''),
  );
  const result = EnvSchema.safeParse(cleaned);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return result.data;
}

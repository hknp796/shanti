import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  /**
   * A postgres:// URL (Supabase: Project → Connect → Session pooler). Without one, development uses PGlite,
   * an embedded Postgres, in this folder. Production requires a postgres:// URL.
   */
  DATABASE_URL: z.string().optional().transform((v) => v || './data/pglite'), // empty counts as unset
  /** Supabase's SSL certificate (PEM text). Optional: with it, the database's certificate is verified. */
  DATABASE_CA_CERT: z.string().optional(),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  CORS_ORIGIN: z.string().optional(),
  /** Folder with the built web app to serve (production). */
  WEB_DIST: z.string().optional(),
  PLUS_PRICE_INR: z.coerce.number().int().positive().default(499),
  PLUS_TRIAL_DAYS: z.coerce.number().int().positive().default(7),
});

const devDefaults = process.env.NODE_ENV === 'production' ? {} : { JWT_SECRET: 'dev-only-secret-change-me-in-production-please' };

const parsed = schema.safeParse({ ...devDefaults, ...process.env });
if (!parsed.success) {
  console.error('Invalid environment:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const config = parsed.data;
export const isProd = config.NODE_ENV === 'production';

if (isProd && !/^postgres(ql)?:\/\//i.test(config.DATABASE_URL)) {
  console.error('Invalid environment: DATABASE_URL must be a postgres:// URL in production (e.g. your Supabase connection string).');
  process.exit(1);
}

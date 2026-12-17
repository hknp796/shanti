import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().default('./data/shanti.db'),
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

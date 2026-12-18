import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator';
import * as schema from './schema.js';
import { seedContent } from './seed.js';

/** Any Drizzle Postgres database: node-postgres (Supabase, production) or PGlite (local dev and tests). */
export type DB = PgDatabase<PgQueryResultHKT, typeof schema>;

export const isPostgresUrl = (url: string) => /^postgres(ql)?:\/\//i.test(url);

/** Where the data lives, for logs. Never includes the password. */
export function describeDb(url: string): string {
  if (!isPostgresUrl(url)) return url === ':memory:' ? 'PGlite (in memory)' : `PGlite at ${path.resolve(url)}`;
  const u = new URL(url);
  return `Postgres at ${u.hostname}:${u.port || 5432}${u.pathname}`;
}

/** The first row of a query, or undefined. */
export const first = async <T>(query: PromiseLike<T[]>): Promise<T | undefined> => (await query)[0];

/** True for a Postgres unique-constraint violation (Drizzle wraps the driver error in `cause`). */
export function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === '23505' || e?.cause?.code === '23505';
}

function migrationsFolder(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    process.env.MIGRATIONS_DIR,
    path.resolve(here, '../drizzle'), // dist/index.js
    path.resolve(here, '../../drizzle'), // src/db/client.ts
    path.resolve(process.cwd(), 'drizzle'),
  ].filter(Boolean) as string[];
  const found = candidates.find((p) => fs.existsSync(path.join(p, 'meta', '_journal.json')));
  if (!found) throw new Error(`Could not find migrations. Looked in: ${candidates.join(', ')}`);
  return found;
}

/**
 * Supabase requires TLS. With DATABASE_CA_CERT (Supabase → Database settings → SSL certificate) the server's
 * certificate is verified; without it the connection is still encrypted but not verified. `sslmode` is removed
 * from the URL because node-postgres would let it override these settings. Local hosts and `sslmode=disable`
 * (e.g. the docker-compose database) connect without TLS.
 */
function poolConfig(url: string, caCert?: string): pg.PoolConfig {
  const u = new URL(url);
  const sslmode = u.searchParams.get('sslmode');
  u.searchParams.delete('sslmode');
  const plain = sslmode === 'disable' || ['localhost', '127.0.0.1', '::1'].includes(u.hostname);
  return {
    connectionString: u.toString(),
    ssl: plain ? false : caCert ? { ca: caCert } : { rejectUnauthorized: false },
    max: 5, // Supabase's free tier allows few connections; 5 is plenty for one server
  };
}

/**
 * Opens the database, applies migrations and upserts the built-in content.
 * `url` is a postgres:// URL (Supabase), a folder for an on-disk PGlite database, or ':memory:'.
 */
export async function createDb(url: string, opts: { caCert?: string } = {}): Promise<{ db: DB; close: () => Promise<void> }> {
  let db: DB;
  let close: () => Promise<void>;
  if (isPostgresUrl(url)) {
    const pool = new pg.Pool(poolConfig(url, opts.caCert));
    const pgDb = drizzlePg(pool, { schema });
    await migratePg(pgDb, { migrationsFolder: migrationsFolder() });
    db = pgDb;
    close = () => pool.end();
  } else {
    // PGlite is a dev dependency (Postgres compiled to WebAssembly), so load it only when it is used.
    const { PGlite } = await import('@electric-sql/pglite');
    const { drizzle } = await import('drizzle-orm/pglite');
    const { migrate } = await import('drizzle-orm/pglite/migrator');
    const dataDir = url === ':memory:' ? undefined : path.resolve(url);
    if (dataDir) fs.mkdirSync(dataDir, { recursive: true });
    const client = new PGlite(dataDir);
    const liteDb = drizzle(client, { schema });
    await migrate(liteDb, { migrationsFolder: migrationsFolder() });
    db = liteDb;
    close = () => client.close();
  }
  await seedContent(db);
  return { db, close };
}

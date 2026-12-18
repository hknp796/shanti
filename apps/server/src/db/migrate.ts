// CLI: npm run db:migrate  (migrations + built-in content are also applied on every server start)
import { count } from 'drizzle-orm';
import { config } from '../config.js';
import { createDb, describeDb } from './client.js';
import { verses } from './schema.js';

const { db, close } = await createDb(config.DATABASE_URL, { caCert: config.DATABASE_CA_CERT });
const [row] = await db.select({ n: count() }).from(verses);
console.log(`Database ready: ${describeDb(config.DATABASE_URL)} with ${row?.n ?? 0} verses.`);
await close();

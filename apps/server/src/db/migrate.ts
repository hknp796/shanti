// CLI: npm run db:migrate  (migrations + built-in content are also applied on every server start)
import { config } from '../config.js';
import { createDb } from './client.js';
import { verses } from './schema.js';

const db = createDb(config.DATABASE_URL);
const n = db.select().from(verses).all().length;
console.log(`Database ready at ${config.DATABASE_URL} with ${n} verses.`);

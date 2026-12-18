import { defineConfig } from 'drizzle-kit';

// `npm run db:generate` only reads schema.ts, so no database is needed. Migrations run on server start.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
});

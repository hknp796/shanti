import { execSync } from 'node:child_process';
import { defineConfig } from 'vitest/config';

/** URL and publishable key of the local Supabase stack (`npm run supabase:start`), unless already set. */
function localSupabaseEnv(): Record<string, string> {
  if (process.env.VITE_SUPABASE_URL && process.env.VITE_SUPABASE_PUBLISHABLE_KEY) return {};
  try {
    const s = JSON.parse(execSync('npx supabase status -o json', { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
    return { VITE_SUPABASE_URL: s.API_URL, VITE_SUPABASE_PUBLISHABLE_KEY: s.PUBLISHABLE_KEY };
  } catch {
    throw new Error('Local Supabase is not running. Start it with `npm run supabase:start`.');
  }
}

// Integration tests of the Supabase backend client (src/backend/supabase.ts) against local Supabase.
export default defineConfig({
  test: { environment: 'node', include: ['test/**/*.test.ts'], env: localSupabaseEnv() },
});

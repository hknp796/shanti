import { expressApi } from './backend/express';
import { supabaseApi } from './backend/supabase';

export { ApiError } from './backend/errors';

/**
 * Which backend the app talks to. The backend is moving from the Express API (apps/server) to Supabase in
 * phases (AGENTS.md). With VITE_BACKEND=supabase, the functions already moved (supabaseApi) use Supabase and
 * the rest still use Express. Phase 5 removes Express and this switch.
 */
export const backend: 'express' | 'supabase' = import.meta.env.VITE_BACKEND === 'supabase' ? 'supabase' : 'express';

/** The only way components reach the backend. */
export const api: typeof expressApi = backend === 'supabase' ? { ...expressApi, ...supabaseApi } : expressApi;

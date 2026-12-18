import { supabaseApi } from './backend/supabase';

export { ApiError } from './backend/errors';

/** The only way components reach the backend (Supabase: src/backend/supabase.ts). */
export const api = supabaseApi;

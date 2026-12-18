/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The Supabase project URL, e.g. https://xxxx.supabase.co (locally http://127.0.0.1:54321). */
  readonly VITE_SUPABASE_URL?: string;
  /** The project's publishable (anon) key. Safe in the browser: row level security decides what it can do. */
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

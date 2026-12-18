/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Express API origin when the web app is hosted separately (Express backend only). */
  readonly VITE_API_URL?: string;
  /** "supabase" to use the Supabase backend for the parts already moved; anything else means Express. */
  readonly VITE_BACKEND?: string;
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

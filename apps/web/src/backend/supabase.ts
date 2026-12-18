import { createClient, type AuthError, type PostgrestError, type SupabaseClient } from '@supabase/supabase-js';
import type { Profile, User } from '@shanti/shared';
import type { Database } from './database.types';
import { ApiError } from './errors';
import type { expressApi } from './express';

// The parts of the API already moved to Supabase (see AGENTS.md, "Backend: Supabase only"). Each function
// keeps the signature of its Express twin, so components don't change. Business rules (Plus status, what a
// user may write) live in the database: supabase/migrations.

let client: SupabaseClient<Database> | null = null;

/** The Supabase client, created on first use so the Express build needs no Supabase settings. */
export function supabase(): SupabaseClient<Database> {
  if (!client) {
    const url = import.meta.env.VITE_SUPABASE_URL;
    const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY (see apps/web/.env.example).');
    client = createClient<Database>(url, key);
  }
  return client;
}

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Supabase Auth errors as the messages and statuses the app already shows. */
function authError(e: AuthError): ApiError {
  switch (e.code) {
    case 'email_exists':
    case 'user_already_exists':
      return new ApiError(409, 'An account with this email already exists');
    case 'invalid_credentials':
      return new ApiError(401, 'Email or password is incorrect');
    case 'weak_password':
    case 'validation_failed':
    case 'email_address_invalid':
      return new ApiError(400, e.message);
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
      return new ApiError(429, 'Too many attempts. Please wait a few minutes and try again.');
    default:
      return new ApiError(e.status ?? 500, e.message);
  }
}

/** Database errors: a broken check or unknown reference is bad input; a missing grant is "not allowed". */
function dbError(e: PostgrestError): ApiError {
  if (e.code === '23514' || e.code === '23503' || e.code === '22P02') return new ApiError(400, 'That value is not allowed');
  if (e.code === '42501') return new ApiError(403, 'Not allowed');
  return new ApiError(500, e.message);
}

async function sessionUserId(): Promise<string | null> {
  const { data } = await supabase().auth.getSession();
  return data.session?.user.id ?? null;
}

/** The signed-in user via get_me() (supabase/migrations/…_auth.sql), or null when signed out. */
async function currentUser(): Promise<User | null> {
  if (!(await sessionUserId())) return null;
  const { data, error } = await supabase().rpc('get_me');
  if (error) throw dbError(error);
  if (!data) {
    // A session for a user that no longer exists (e.g. deleted on another device): sign out here too.
    await supabase().auth.signOut({ scope: 'local' });
    return null;
  }
  return data as unknown as User;
}

async function requireUser(): Promise<User> {
  const user = await currentUser();
  if (!user) throw new ApiError(401, 'Not signed in');
  return user;
}

/** Profile fields in the app (camelCase) → columns in public.profiles. Only these columns are writable. */
const PROFILE_COLUMNS = {
  name: 'name', mood: 'mood', deity: 'deity', goal: 'goal', showTranslit: 'show_translit', sanskritSize: 'sanskrit_size',
  dailyLimit: 'daily_limit', sandhyaAsk: 'sandhya_ask', filter: 'feed_filter', onboarded: 'onboarded',
} as const satisfies Record<keyof Profile, string>;

type ProfileUpdate = Database['public']['Tables']['profiles']['Update'];

/** Saves profile fields, and the device's timezone (it decides what "today" is for streaks). */
async function saveProfile(p: Partial<Profile>): Promise<void> {
  const id = await sessionUserId();
  if (!id) throw new ApiError(401, 'Not signed in');
  const row: Record<string, unknown> = { timezone: tz };
  for (const [key, value] of Object.entries(p)) {
    const col = PROFILE_COLUMNS[key as keyof Profile];
    if (col && value !== undefined) row[col] = key === 'name' && typeof value === 'string' ? value.trim() : value;
  }
  const { error } = await supabase().from('profiles').update(row as ProfileUpdate).eq('id', id);
  if (error) throw dbError(error);
}

/** Supabase may be set to require confirming the email first; then the account isn't ready yet. */
const confirmEmail = (email: string) => new ApiError(202, `We sent a link to ${email}. Open it to finish creating your account.`);

type Api = typeof expressApi;

export const supabaseApi = {
  me: async () => ({ user: await currentUser() }),

  /** A guest is a Supabase anonymous user: no email, but their own rows, kept if they create an account later. */
  guest: async () => {
    const { error } = await supabase().auth.signInAnonymously();
    if (error) throw authError(error);
    await saveProfile({});
    return { user: await requireUser() };
  },

  /** Creates an account. A guest gets an email and password linked to the same user, so their practice carries over. */
  register: async (email: string, password: string, name?: string) => {
    email = email.trim();
    const { data: { session } } = await supabase().auth.getSession();
    if (session?.user.is_anonymous) {
      const { data, error } = await supabase().auth.updateUser({ email, password });
      if (error) throw authError(error);
      if (data.user.is_anonymous) throw confirmEmail(email);
    } else {
      const { data, error } = await supabase().auth.signUp({ email, password });
      if (error) throw authError(error);
      if (!data.session) throw confirmEmail(email);
    }
    await saveProfile(name ? { name } : {});
    return { user: await requireUser() };
  },

  login: async (email: string, password: string) => {
    const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw authError(error);
    return { user: await requireUser() };
  },

  logout: async () => {
    const { error } = await supabase().auth.signOut();
    if (error) throw authError(error);
  },

  updateProfile: async (p: Partial<Profile>) => {
    await saveProfile(p);
    return { user: await requireUser() };
  },

  /** Deletes the user and all their data (for a guest: start again). */
  deleteAccount: async () => {
    const { error } = await supabase().rpc('delete_account');
    if (error) throw dbError(error);
    await supabase().auth.signOut({ scope: 'local' });
  },
} satisfies Partial<Api>;

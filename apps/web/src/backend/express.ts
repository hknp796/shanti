import { ApiError } from './errors';
import type { FeedResponse, JourneyWithProgress, Meta, Profile, Reflection, SandhyaSlot, Summary, User, Verse } from '@shanti/shared';

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const BASE = import.meta.env.VITE_API_URL ?? '';

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    credentials: 'include',
    headers: { 'x-timezone': tz, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? `Request failed (${res.status})`);
  return data as T;
}

/** The Express API (apps/server). Being replaced by Supabase in phases; see AGENTS.md. */
export const expressApi = {
  me: () => call<{ user: User | null }>('GET', '/auth/me'),
  guest: () => call<{ user: User }>('POST', '/auth/guest'),
  register: (email: string, password: string, name?: string) => call<{ user: User }>('POST', '/auth/register', { email, password, name }),
  login: (email: string, password: string) => call<{ user: User }>('POST', '/auth/login', { email, password }),
  logout: () => call<void>('POST', '/auth/logout'),

  meta: () => call<Meta>('GET', '/meta'),
  /** One page of the feed. Pass the previous page's `nextCursor` to continue. */
  feed: (filter: string, limit: number, cursor?: string | null) =>
    call<FeedResponse>('GET', `/feed?${new URLSearchParams({ filter, limit: String(limit), ...(cursor ? { cursor } : {}) })}`),
  search: (q: string) => call<{ verses: Verse[] }>('GET', `/verses?q=${encodeURIComponent(q)}`),
  verse: (id: string) => call<{ verse: Verse }>('GET', `/verses/${encodeURIComponent(id)}`),

  updateProfile: (p: Partial<Profile>) => call<{ user: User }>('PATCH', '/me/profile', p),
  summary: () => call<Summary>('GET', '/me/summary'),
  view: (verseId: string) => call<{ new: boolean }>('POST', '/me/views', { verseId }),
  saved: () => call<{ verses: Verse[] }>('GET', '/me/saved'),
  save: (id: string) => call<void>('PUT', `/me/saved/${encodeURIComponent(id)}`),
  unsave: (id: string) => call<void>('DELETE', `/me/saved/${encodeURIComponent(id)}`),
  reflections: () => call<{ reflections: Reflection[] }>('GET', '/me/reflections'),
  addReflection: (text: string, verseId: string | null) => call<{ reflection: Reflection }>('POST', '/me/reflections', { text, verseId }),
  deleteReflection: (id: string) => call<void>('DELETE', `/me/reflections/${encodeURIComponent(id)}`),
  japa: (count: number) => call<{ total: number; malas: number; current: number }>('POST', '/me/japa', { count }),
  sandhya: (slot: SandhyaSlot, done: boolean) => call<{ slot: SandhyaSlot; done: boolean }>('PUT', `/me/sandhya/${slot}`, { done }),
  deleteAccount: () => call<void>('DELETE', '/me'),

  journeys: () => call<{ journeys: JourneyWithProgress[] }>('GET', '/journeys'),
  advanceJourney: (id: string) => call<{ daysDone: number; total: number; complete: boolean }>('POST', `/journeys/${encodeURIComponent(id)}/advance`),

  startTrial: () => call<{ user: User }>('POST', '/billing/trial'),
  cancelPlus: () => call<{ user: User }>('POST', '/billing/cancel'),
};

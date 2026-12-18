import { z } from 'zod';
import type { Verse } from '@shanti/shared';
import { HttpError } from './http.js';

// ---- Deterministic shuffling -------------------------------------------------------------------
// The feed is shuffled with a seed (user + local day), so it is the same on every load today,
// different tomorrow, and different for each user. Pages fetched later in a scroll line up exactly.

/** FNV-1a: string → 32-bit number. */
function hash(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/** mulberry32: a small, fast, seeded random number generator in [0, 1). */
function seededRandom(seed: string) {
  let a = hash(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(list: T[], rand: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

// ---- Ordering ---------------------------------------------------------------------------------

const gitaRef = (id: string) => /^g(\d+)_(\d+)$/.exec(id);

/** Gītā verses in book order (1.1 → 18.78). Other verses keep their order, after them. */
export function bookOrder(list: Verse[]): Verse[] {
  const key = (v: Verse) => { const m = gitaRef(v.id); return m ? Number(m[1]) * 1000 + Number(m[2]) : Infinity; };
  return list
    .map((v, i) => ({ v, i, k: key(v) }))
    .sort((a, b) => (a.k === b.k ? a.i - b.i : a.k < b.k ? -1 : 1))
    .map((x) => x.v);
}

/** Gītā chapter 1 is mostly a roll call of the two armies: it stays in the Gītā tab and search, not in "For you". */
const inForYou = (v: Verse) => !/^g1_\d+$/.test(v.id);

/**
 * Mixes a group of verses for the feed: each category is shuffled (mood-tagged verses, the hand-picked ones,
 * first), then the categories are dealt out one verse at a time so the feed alternates: Gītā, mantra, Upaniṣad, Gītā…
 */
function mix(list: Verse[], rand: () => number): Verse[] {
  const byCategory = new Map<string, Verse[]>();
  for (const v of list) {
    const pile = byCategory.get(v.category) ?? [];
    pile.push(v);
    byCategory.set(v.category, pile);
  }
  const piles = shuffle([...byCategory.values()], rand).map((pile) => [
    ...shuffle(pile.filter((v) => v.moods.length > 0), rand),
    ...shuffle(pile.filter((v) => v.moods.length === 0), rand),
  ]);
  const out: Verse[] = [];
  for (let round = 0; out.length < list.length; round++) {
    for (const pile of piles) if (round < pile.length) out.push(pile[round]!);
  }
  return out;
}

/**
 * The "For you" order: unread verses for the user's mood, then other unread verses, then verses already read.
 * Each group is mixed across categories and shuffled with `seed`.
 */
export function orderForYou(list: Verse[], opts: { mood: string; seen: Set<string>; seed: string }): Verse[] {
  const rand = seededRandom(opts.seed);
  const pool = list.filter(inForYou);
  const forMood = (v: Verse) => opts.mood !== 'any' && v.moods.includes(opts.mood);
  const unread = pool.filter((v) => !opts.seen.has(v.id));
  return [
    ...mix(unread.filter(forMood), rand),
    ...mix(unread.filter((v) => !forMood(v)), rand),
    ...mix(pool.filter((v) => opts.seen.has(v.id)), rand),
  ];
}

// ---- Cursor -----------------------------------------------------------------------------------

/**
 * Everything needed to rebuild the same order on the next page: offset, when the scroll started (verses read
 * after that don't reorder it), the local day (the shuffle seed), filter and mood. Opaque to clients.
 */
const cursorSchema = z.object({
  o: z.number().int().min(0),
  t: z.number().int(),
  d: z.string().max(10),
  f: z.string().max(20),
  m: z.string().max(20),
});
export type FeedCursor = z.infer<typeof cursorSchema>;

export const encodeCursor = (c: FeedCursor) => Buffer.from(JSON.stringify(c)).toString('base64url');

export function decodeCursor(s: string): FeedCursor {
  try {
    return cursorSchema.parse(JSON.parse(Buffer.from(s, 'base64url').toString('utf8')));
  } catch {
    throw new HttpError(400, 'Invalid cursor');
  }
}

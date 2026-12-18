import { Router } from 'express';
import { and, eq, lt } from 'drizzle-orm';
import { z } from 'zod';
import { CATEGORIES, DEITIES, FILTERS, GOALS, MOODS, type FeedResponse, type Meta, type Verse } from '@shanti/shared';
import type { DB } from '../db/client.js';
import { verseViews } from '../db/schema.js';
import { verseStore } from '../lib/verses.js';
import { HttpError, parse } from '../lib/http.js';
import { bookOrder, decodeCursor, encodeCursor, orderForYou } from '../lib/feed.js';
import { localDay } from '../lib/dates.js';
import { config } from '../config.js';

export const PLUS_FEATURES = [
  'Word-by-word Sanskrit for all 700 Gītā verses',
  'Verse commentary, classical and modern',
  'Offline chanting by real reciters',
  'All journeys, including Sahasranāma in 30 days',
  'Family plan for up to 5 people',
];

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function contentRoutes(db: DB) {
  const r = Router();
  const all = async () => (await verseStore(db)).list;

  r.get('/meta', (_req, res) => {
    const meta: Meta = {
      categories: CATEGORIES, filters: FILTERS, moods: MOODS, deities: DEITIES, goals: GOALS,
      plus: { priceInr: config.PLUS_PRICE_INR, trialDays: config.PLUS_TRIAL_DAYS, features: PLUS_FEATURES },
    };
    res.set('Cache-Control', 'public, max-age=300').json(meta);
  });

  const listQuery = z.object({
    category: z.string().max(20).optional(),
    mood: z.string().max(20).optional(),
    q: z.string().max(100).optional(),
  });

  /** Browse and search. Search matches English, transliteration (diacritics ignored), source or Devanagari. */
  r.get('/verses', async (req, res) => {
    const { category, mood, q } = parse(listQuery, req.query);
    let list = await all();
    if (category) list = list.filter((v) => v.category === category);
    if (mood) list = list.filter((v) => v.moods.includes(mood));
    if (q?.trim()) {
      const raw = q.trim();
      const qq = norm(raw);
      list = list.filter((v) => norm(`${v.english} ${v.translit} ${v.source}`).includes(qq) || v.sanskrit.includes(raw));
    }
    res.json({ verses: list });
  });

  r.get('/verses/:id', async (req, res) => {
    const verse = (await verseStore(db)).byId.get(String(req.params.id));
    if (!verse) throw new HttpError(404, 'Verse not found');
    res.json({ verse });
  });

  const feedQuery = z.object({
    filter: z.string().max(20).optional(),
    /** Page size. Without it the whole feed comes back in one response (what older clients expect). */
    limit: z.coerce.number().int().min(1).max(50).optional(),
    /** `nextCursor` from the previous page. It carries the filter and mood, so those can be left out. */
    cursor: z.string().max(500).optional(),
  });

  /**
   * The personal feed, in pages. "For you" shows unread verses for the user's mood, then other unread verses,
   * then read ones, mixed across categories and shuffled per user per day (see lib/feed.ts).
   * A category filter returns that collection, with the Gītā in book order.
   */
  r.get('/feed', async (req, res) => {
    const q = parse(feedQuery, req.query);
    const cursor = q.cursor ? decodeCursor(q.cursor) : null;
    const filter = cursor?.f ?? q.filter ?? req.user?.feedFilter ?? 'foryou';
    const mood = cursor?.m ?? req.user?.mood ?? 'any';
    const day = cursor?.d ?? localDay(req.tz);
    // Verses read after the scroll started don't reorder it, so later pages never repeat or skip a verse.
    // POST /me/views stamps views with this server's clock too, so the two compare reliably.
    const startedAt = cursor?.t ?? Date.now();

    let list: Verse[];
    if (filter === 'foryou') {
      const seen = new Set(req.user
        ? (await db.select({ id: verseViews.verseId }).from(verseViews)
          .where(and(eq(verseViews.userId, req.user.id), lt(verseViews.createdAt, new Date(startedAt))))).map((x) => x.id)
        : []);
      list = orderForYou(await all(), { mood, seen, seed: `${req.user?.id ?? 'anon'}:${day}` });
    } else {
      list = bookOrder((await all()).filter((v) => v.category === filter));
    }

    const offset = cursor?.o ?? 0;
    const end = q.limit ? offset + q.limit : list.length;
    const body: FeedResponse = {
      filter,
      verses: list.slice(offset, end),
      dailyLimit: req.user?.dailyLimit ?? 0,
      nextCursor: end < list.length ? encodeCursor({ o: end, t: startedAt, d: day, f: filter, m: mood }) : null,
    };
    res.json(body);
  });

  return r;
}

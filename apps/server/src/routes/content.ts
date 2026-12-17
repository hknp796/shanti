import { Router } from 'express';
import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { CATEGORIES, DEITIES, FILTERS, GOALS, MOODS, type Meta, type Verse } from '@shanti/shared';
import type { DB } from '../db/client.js';
import { verses, verseViews } from '../db/schema.js';
import { HttpError, parse } from '../lib/http.js';
import { config } from '../config.js';

export const PLUS_FEATURES = [
  'Word-by-word Sanskrit for all 700 Gītā verses',
  'Verse commentary, classical and modern',
  'Offline chanting by real reciters',
  'All journeys, including Sahasranāma in 30 days',
  'Family plan for up to 5 people',
];

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function toVerse(v: typeof verses.$inferSelect): Verse {
  const { sortOrder: _s, ...rest } = v;
  return rest;
}

export function contentRoutes(db: DB) {
  const r = Router();
  const all = () => db.select().from(verses).orderBy(asc(verses.sortOrder)).all().map(toVerse);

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
  r.get('/verses', (req, res) => {
    const { category, mood, q } = parse(listQuery, req.query);
    let list = all();
    if (category) list = list.filter((v) => v.category === category);
    if (mood) list = list.filter((v) => v.moods.includes(mood));
    if (q?.trim()) {
      const raw = q.trim();
      const qq = norm(raw);
      list = list.filter((v) => norm(`${v.english} ${v.translit} ${v.source}`).includes(qq) || v.sanskrit.includes(raw));
    }
    res.json({ verses: list });
  });

  r.get('/verses/:id', (req, res) => {
    const v = db.select().from(verses).where(eq(verses.id, String(req.params.id))).get();
    if (!v) throw new HttpError(404, 'Verse not found');
    res.json({ verse: toVerse(v) });
  });

  /**
   * The personal feed. "For you" puts verses for the user's mood first, then unread before read.
   * A category filter returns just that collection.
   */
  r.get('/feed', (req, res) => {
    const filter = parse(z.string().max(20).optional(), req.query.filter) ?? req.user?.feedFilter ?? 'foryou';
    let list = all();
    if (filter !== 'foryou') {
      list = list.filter((v) => v.category === filter);
    } else if (req.user) {
      const seen = new Set(db.select({ id: verseViews.verseId }).from(verseViews).where(eq(verseViews.userId, req.user.id)).all().map((x) => x.id));
      const mood = req.user.mood;
      const rank = (v: Verse) => (mood !== 'any' && v.moods.includes(mood) ? 0 : 2) + (seen.has(v.id) ? 1 : 0);
      list = list.map((v, i) => ({ v, i })).sort((a, b) => rank(a.v) - rank(b.v) || a.i - b.i).map((x) => x.v);
    }
    res.json({ filter, verses: list, dailyLimit: req.user?.dailyLimit ?? 0 });
  });

  return r;
}

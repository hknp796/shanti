import { Router, type Request } from 'express';
import { randomUUID } from 'node:crypto';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { DEITIES, MOODS, type Reflection, type SandhyaSlot, type Summary } from '@shanti/shared';
import type { DB } from '../db/client.js';
import { activityDays, reflections, sandhya, savedVerses, users, verses, verseViews } from '../db/schema.js';
import { clearSession, requireUser } from '../lib/auth.js';
import { addDays, computeStreak, localDay, weekday } from '../lib/dates.js';
import { HttpError, parse } from '../lib/http.js';
import { toUser } from '../lib/serialize.js';

const profilePatch = z.object({
  name: z.string().trim().max(40),
  mood: z.enum(MOODS.map((m) => m.id) as [string, ...string[]]),
  deity: z.enum(DEITIES.map((d) => d.id) as [string, ...string[]]),
  goal: z.number().int().min(1).max(108),
  showTranslit: z.boolean(),
  sanskritSize: z.number().int().min(18).max(48),
  dailyLimit: z.number().int().min(0).max(200),
  sandhyaAsk: z.boolean(),
  filter: z.string().max(20),
  onboarded: z.boolean(),
}).partial().strict();

const SLOTS = ['pratah', 'madhya', 'sayam'] as const;

export function meRoutes(db: DB) {
  const r = Router();
  r.use(requireUser);
  const uid = (req: Request) => req.user!.id;

  const ensureVerse = (id: string) => {
    if (!db.select({ id: verses.id }).from(verses).where(eq(verses.id, id)).get()) throw new HttpError(404, 'Verse not found');
  };

  /** Marks today as a practice day for streaks. */
  const touchDay = (req: Request, inc: { versesRead?: number; japa?: number } = {}) => {
    const day = localDay(req.tz);
    db.insert(activityDays).values({ userId: uid(req), day, versesRead: inc.versesRead ?? 0, japa: inc.japa ?? 0 })
      .onConflictDoUpdate({
        target: [activityDays.userId, activityDays.day],
        set: {
          versesRead: sql`${activityDays.versesRead} + ${inc.versesRead ?? 0}`,
          japa: sql`${activityDays.japa} + ${inc.japa ?? 0}`,
        },
      }).run();
  };

  r.patch('/profile', (req, res) => {
    const p = parse(profilePatch, req.body);
    const { filter, ...rest } = p;
    const set = { ...rest, ...(filter !== undefined ? { feedFilter: filter } : {}), timezone: req.tz };
    db.update(users).set(set).where(eq(users.id, uid(req))).run();
    res.json({ user: toUser(db.select().from(users).where(eq(users.id, uid(req))).get()!) });
  });

  r.get('/summary', (req, res) => {
    const id = uid(req);
    const today = localDay(req.tz);
    const from = addDays(today, -400);
    const days = db.select().from(activityDays).where(and(eq(activityDays.userId, id), gte(activityDays.day, from))).all();
    const active = new Set(days.map((d) => d.day));
    const week = Array.from({ length: 7 }, (_, i) => {
      const date = addDays(today, i - 6);
      return { date, weekday: weekday(date), active: active.has(date) };
    });
    const sdh = db.select().from(sandhya).where(and(eq(sandhya.userId, id), eq(sandhya.day, today))).all();
    const sandhyaToday = Object.fromEntries(SLOTS.map((s) => [s, sdh.some((x) => x.slot === s)])) as Record<SandhyaSlot, boolean>;
    const count = (t: typeof verseViews | typeof reflections) =>
      db.select({ n: sql<number>`count(*)` }).from(t).where(eq(t.userId, id)).get()!.n;
    const japa = req.user!.japaCount;
    const summary: Summary = {
      streak: computeStreak(active, today),
      week,
      versesRead: count(verseViews),
      todayRead: days.find((d) => d.day === today)?.versesRead ?? 0,
      japa: { total: japa, malas: Math.floor(japa / 108), current: japa % 108 },
      sandhyaToday,
      reflections: count(reflections),
      saved: db.select({ v: savedVerses.verseId }).from(savedVerses).where(eq(savedVerses.userId, id)).orderBy(desc(savedVerses.createdAt)).all().map((x) => x.v),
    };
    res.json(summary);
  });

  /** Called when a verse card has been on screen; counts toward "verses read" and today's practice. */
  r.post('/views', (req, res) => {
    const { verseId } = parse(z.object({ verseId: z.string().max(40) }), req.body);
    ensureVerse(verseId);
    const result = db.insert(verseViews).values({ userId: uid(req), verseId }).onConflictDoNothing().run();
    touchDay(req, { versesRead: 1 });
    res.json({ new: result.changes > 0 });
  });

  r.get('/saved', (req, res) => {
    const rows = db.select({ verse: verses }).from(savedVerses).innerJoin(verses, eq(verses.id, savedVerses.verseId))
      .where(eq(savedVerses.userId, uid(req))).orderBy(desc(savedVerses.createdAt)).all();
    res.json({ verses: rows.map((r) => { const { sortOrder: _s, ...v } = r.verse; return v; }) });
  });

  r.put('/saved/:verseId', (req, res) => {
    ensureVerse(String(req.params.verseId));
    db.insert(savedVerses).values({ userId: uid(req), verseId: String(req.params.verseId) }).onConflictDoNothing().run();
    res.status(204).end();
  });

  r.delete('/saved/:verseId', (req, res) => {
    db.delete(savedVerses).where(and(eq(savedVerses.userId, uid(req)), eq(savedVerses.verseId, String(req.params.verseId)))).run();
    res.status(204).end();
  });

  const toReflection = (x: typeof reflections.$inferSelect): Reflection => ({ id: x.id, verseId: x.verseId, text: x.text, createdAt: x.createdAt.toISOString() });

  r.get('/reflections', (req, res) => {
    const rows = db.select().from(reflections).where(eq(reflections.userId, uid(req))).orderBy(desc(reflections.createdAt)).all();
    res.json({ reflections: rows.map(toReflection) });
  });

  r.post('/reflections', (req, res) => {
    const body = parse(z.object({ text: z.string().trim().min(1, 'Write something first').max(5000), verseId: z.string().max(40).nullish() }), req.body);
    if (body.verseId) ensureVerse(body.verseId);
    const id = randomUUID();
    db.insert(reflections).values({ id, userId: uid(req), verseId: body.verseId ?? null, text: body.text }).run();
    touchDay(req);
    res.status(201).json({ reflection: toReflection(db.select().from(reflections).where(eq(reflections.id, id)).get()!) });
  });

  r.delete('/reflections/:id', (req, res) => {
    const out = db.delete(reflections).where(and(eq(reflections.id, String(req.params.id)), eq(reflections.userId, uid(req)))).run();
    if (!out.changes) throw new HttpError(404, 'Reflection not found');
    res.status(204).end();
  });

  /** Adds japa repetitions (the client batches taps). */
  r.post('/japa', (req, res) => {
    const { count } = parse(z.object({ count: z.number().int().min(1).max(1008) }), req.body);
    db.update(users).set({ japaCount: sql`${users.japaCount} + ${count}` }).where(eq(users.id, uid(req))).run();
    touchDay(req, { japa: count });
    const total = db.select({ n: users.japaCount }).from(users).where(eq(users.id, uid(req))).get()!.n;
    res.json({ total, malas: Math.floor(total / 108), current: total % 108 });
  });

  r.put('/sandhya/:slot', (req, res) => {
    const slot = parse(z.enum(SLOTS), String(req.params.slot));
    const { done } = parse(z.object({ done: z.boolean() }), req.body);
    const day = localDay(req.tz);
    if (done) {
      db.insert(sandhya).values({ userId: uid(req), day, slot }).onConflictDoNothing().run();
      touchDay(req);
    } else {
      db.delete(sandhya).where(and(eq(sandhya.userId, uid(req)), eq(sandhya.day, day), eq(sandhya.slot, slot))).run();
    }
    res.json({ slot, done });
  });

  /** Deletes the user and every row that belongs to them. */
  r.delete('/', (req, res) => {
    db.delete(users).where(eq(users.id, uid(req))).run();
    clearSession(res);
    res.status(204).end();
  });

  return r;
}

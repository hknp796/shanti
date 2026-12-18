import { Router, type Request } from 'express';
import { randomUUID } from 'node:crypto';
import { and, count, desc, eq, gte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { DEITIES, MOODS, type Reflection, type SandhyaSlot, type Summary } from '@shanti/shared';
import type { DB } from '../db/client.js';
import { verseStore } from '../lib/verses.js';
import { activityDays, reflections, sandhya, savedVerses, users, verseViews } from '../db/schema.js';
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

  /** Verses are in memory (lib/verses.ts), so this costs no database round trip. */
  const ensureVerse = async (id: string) => {
    if (!(await verseStore(db)).byId.has(id)) throw new HttpError(404, 'Verse not found');
  };

  /** Marks today as a practice day for streaks. */
  const touchDay = (req: Request, inc: { versesRead?: number; japa?: number } = {}) =>
    db.insert(activityDays).values({ userId: uid(req), day: localDay(req.tz), versesRead: inc.versesRead ?? 0, japa: inc.japa ?? 0 })
      .onConflictDoUpdate({
        target: [activityDays.userId, activityDays.day],
        set: {
          versesRead: sql`${activityDays.versesRead} + ${inc.versesRead ?? 0}`,
          japa: sql`${activityDays.japa} + ${inc.japa ?? 0}`,
        },
      });

  r.patch('/profile', async (req, res) => {
    const p = parse(profilePatch, req.body);
    const { filter, ...rest } = p;
    const set = { ...rest, ...(filter !== undefined ? { feedFilter: filter } : {}), timezone: req.tz };
    const [user] = await db.update(users).set(set).where(eq(users.id, uid(req))).returning();
    res.json({ user: toUser(user!) });
  });

  r.get('/summary', async (req, res) => {
    const id = uid(req);
    const today = localDay(req.tz);
    const from = addDays(today, -400);
    const [days, sdh, [views], [refl], saved] = await Promise.all([
      db.select().from(activityDays).where(and(eq(activityDays.userId, id), gte(activityDays.day, from))),
      db.select().from(sandhya).where(and(eq(sandhya.userId, id), eq(sandhya.day, today))),
      db.select({ n: count() }).from(verseViews).where(eq(verseViews.userId, id)),
      db.select({ n: count() }).from(reflections).where(eq(reflections.userId, id)),
      db.select({ v: savedVerses.verseId }).from(savedVerses).where(eq(savedVerses.userId, id)).orderBy(desc(savedVerses.createdAt)),
    ]);
    const active = new Set(days.map((d) => d.day));
    const week = Array.from({ length: 7 }, (_, i) => {
      const date = addDays(today, i - 6);
      return { date, weekday: weekday(date), active: active.has(date) };
    });
    const sandhyaToday = Object.fromEntries(SLOTS.map((s) => [s, sdh.some((x) => x.slot === s)])) as Record<SandhyaSlot, boolean>;
    const japa = req.user!.japaCount;
    const summary: Summary = {
      streak: computeStreak(active, today),
      week,
      versesRead: views?.n ?? 0,
      todayRead: days.find((d) => d.day === today)?.versesRead ?? 0,
      japa: { total: japa, malas: Math.floor(japa / 108), current: japa % 108 },
      sandhyaToday,
      reflections: refl?.n ?? 0,
      saved: saved.map((x) => x.v),
    };
    res.json(summary);
  });

  /** Called when a verse card has been on screen; counts toward "verses read" and today's practice. */
  r.post('/views', async (req, res) => {
    const { verseId } = parse(z.object({ verseId: z.string().max(40) }), req.body);
    await ensureVerse(verseId);
    // The app server's clock, not the database's: the feed compares view times with when a scroll started
    // (also the app's clock), and the two machines' clocks can differ.
    const added = await db.insert(verseViews).values({ userId: uid(req), verseId, createdAt: new Date() })
      .onConflictDoNothing().returning({ verseId: verseViews.verseId });
    await touchDay(req, { versesRead: 1 });
    res.json({ new: added.length > 0 });
  });

  r.get('/saved', async (req, res) => {
    const [rows, store] = await Promise.all([
      db.select({ id: savedVerses.verseId }).from(savedVerses).where(eq(savedVerses.userId, uid(req))).orderBy(desc(savedVerses.createdAt)),
      verseStore(db),
    ]);
    res.json({ verses: rows.map((x) => store.byId.get(x.id)).filter((v) => v !== undefined) });
  });

  r.put('/saved/:verseId', async (req, res) => {
    await ensureVerse(String(req.params.verseId));
    await db.insert(savedVerses).values({ userId: uid(req), verseId: String(req.params.verseId) }).onConflictDoNothing();
    res.status(204).end();
  });

  r.delete('/saved/:verseId', async (req, res) => {
    await db.delete(savedVerses).where(and(eq(savedVerses.userId, uid(req)), eq(savedVerses.verseId, String(req.params.verseId))));
    res.status(204).end();
  });

  const toReflection = (x: typeof reflections.$inferSelect): Reflection => ({ id: x.id, verseId: x.verseId, text: x.text, createdAt: x.createdAt.toISOString() });

  r.get('/reflections', async (req, res) => {
    const rows = await db.select().from(reflections).where(eq(reflections.userId, uid(req))).orderBy(desc(reflections.createdAt));
    res.json({ reflections: rows.map(toReflection) });
  });

  r.post('/reflections', async (req, res) => {
    const body = parse(z.object({ text: z.string().trim().min(1, 'Write something first').max(5000), verseId: z.string().max(40).nullish() }), req.body);
    if (body.verseId) await ensureVerse(body.verseId);
    const [row] = await db.insert(reflections).values({ id: randomUUID(), userId: uid(req), verseId: body.verseId ?? null, text: body.text }).returning();
    await touchDay(req);
    res.status(201).json({ reflection: toReflection(row!) });
  });

  r.delete('/reflections/:id', async (req, res) => {
    const gone = await db.delete(reflections).where(and(eq(reflections.id, String(req.params.id)), eq(reflections.userId, uid(req))))
      .returning({ id: reflections.id });
    if (!gone.length) throw new HttpError(404, 'Reflection not found');
    res.status(204).end();
  });

  /** Adds japa repetitions (the client batches taps). */
  r.post('/japa', async (req, res) => {
    const { count: n } = parse(z.object({ count: z.number().int().min(1).max(1008) }), req.body);
    const [row] = await db.update(users).set({ japaCount: sql`${users.japaCount} + ${n}` }).where(eq(users.id, uid(req)))
      .returning({ total: users.japaCount });
    await touchDay(req, { japa: n });
    const total = row!.total;
    res.json({ total, malas: Math.floor(total / 108), current: total % 108 });
  });

  r.put('/sandhya/:slot', async (req, res) => {
    const slot = parse(z.enum(SLOTS), String(req.params.slot));
    const { done } = parse(z.object({ done: z.boolean() }), req.body);
    const day = localDay(req.tz);
    if (done) {
      await db.insert(sandhya).values({ userId: uid(req), day, slot }).onConflictDoNothing();
      await touchDay(req);
    } else {
      await db.delete(sandhya).where(and(eq(sandhya.userId, uid(req)), eq(sandhya.day, day), eq(sandhya.slot, slot)));
    }
    res.json({ slot, done });
  });

  /** Deletes the user and every row that belongs to them. */
  r.delete('/', async (req, res) => {
    await db.delete(users).where(eq(users.id, uid(req)));
    clearSession(res);
    res.status(204).end();
  });

  return r;
}

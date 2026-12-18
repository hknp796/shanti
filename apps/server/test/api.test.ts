import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { sql } from 'drizzle-orm';
import { createDb, type DB } from '../src/db/client.js';
import { createApp } from '../src/app.js';
import { computeStreak, addDays } from '../src/lib/dates.js';

// One in-memory Postgres (PGlite) for the file, with migrations and content applied once.
// Each test starts with no users: deleting users cascades to all their data.
let db: DB;
let close: () => Promise<void>;
let app: ReturnType<typeof createApp>;
beforeAll(async () => { ({ db, close } = await createDb(':memory:')); app = createApp(db); });
beforeEach(async () => { await db.execute(sql`truncate table users cascade`); });
afterAll(async () => { await close(); });

const guest = async () => {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/guest').set('x-timezone', 'Asia/Kolkata');
  expect(res.status).toBe(201);
  return agent;
};

describe('content', () => {
  it('serves meta and seeded verses', async () => {
    const meta = await request(app).get('/api/meta');
    expect(meta.body.moods.length).toBe(6);
    expect(meta.body.plus.priceInr).toBe(499);
    const all = await request(app).get('/api/verses');
    expect(all.body.verses.length).toBe(709); // 23 hand-written + 695 imported Gītā verses − 9 ids in both
    const gita = await request(app).get('/api/verses?category=gita');
    expect(gita.body.verses.every((v: { category: string }) => v.category === 'gita')).toBe(true);
  });

  it('serves the imported Gītā, with hand-written verses taking precedence', async () => {
    const imported = await request(app).get('/api/verses/g1_1');
    expect(imported.body.verse).toMatchObject({ category: 'gita', source: 'Bhagavad Gītā 1.1', words: null });
    expect(imported.body.verse.sanskrit).toContain('धर्मक्षेत्रे कुरुक्षेत्रे');
    const curated = await request(app).get('/api/verses/g2_47');
    expect(curated.body.verse.english).toMatch(/^Your right is to the work alone/);
    expect(curated.body.verse.moods).toEqual(['cinta', 'moha']);
  });

  it('searches ignoring diacritics and in Devanagari', async () => {
    const a = await request(app).get('/api/verses').query({ q: 'karmany' });
    expect(a.body.verses.map((v: { id: string }) => v.id)).toContain('g2_47');
    const b = await request(app).get('/api/verses').query({ q: 'असतो' });
    expect(b.body.verses[0].id).toBe('asato');
    const none = await request(app).get('/api/verses').query({ q: 'zzzz' });
    expect(none.body.verses).toEqual([]);
  });

  it('404s for unknown verses and API routes', async () => {
    expect((await request(app).get('/api/verses/nope')).status).toBe(404);
    expect((await request(app).get('/api/nothing')).status).toBe(404);
  });
});

describe('auth', () => {
  it('creates a guest, then upgrades it to an account without losing data', async () => {
    const agent = await guest();
    await agent.put('/api/me/saved/g2_47').expect(204);
    const reg = await agent.post('/api/auth/register').send({ email: 'A@Example.com', password: 'password123', name: 'Asha' });
    expect(reg.status).toBe(201);
    expect(reg.body.user).toMatchObject({ email: 'a@example.com', isGuest: false });
    const sum = await agent.get('/api/me/summary');
    expect(sum.body.saved).toEqual(['g2_47']);

    await agent.post('/api/auth/logout').expect(204);
    expect((await agent.get('/api/auth/me')).body.user).toBeNull();
    expect((await agent.get('/api/me/summary')).status).toBe(401);

    const bad = await agent.post('/api/auth/login').send({ email: 'a@example.com', password: 'wrongpass1' });
    expect(bad.status).toBe(401);
    const ok = await agent.post('/api/auth/login').send({ email: 'a@example.com', password: 'password123' });
    expect(ok.body.user.profile.name).toBe('Asha');
  });

  it('rejects duplicate emails and weak passwords', async () => {
    await request(app).post('/api/auth/register').send({ email: 'b@example.com', password: 'password123' }).expect(201);
    await request(app).post('/api/auth/register').send({ email: 'b@example.com', password: 'password123' }).expect(409);
    await request(app).post('/api/auth/register').send({ email: 'c@example.com', password: 'short' }).expect(400);
  });

  it('rejects non-JSON writes', async () => {
    const res = await request(app).post('/api/auth/login').type('form').send('email=a&password=b');
    expect(res.status).toBe(415);
  });
});

describe('practice', () => {
  it('updates the profile and shapes the feed around the mood', async () => {
    const agent = await guest();
    const p = await agent.patch('/api/me/profile').send({ name: 'Ravi', mood: 'soka', onboarded: true });
    expect(p.body.user.profile).toMatchObject({ name: 'Ravi', mood: 'soka', onboarded: true });
    await agent.patch('/api/me/profile').send({ mood: 'not-a-mood' }).expect(400);
    await agent.patch('/api/me/profile').send({ isGuest: false }).expect(400);
    const feed = await agent.get('/api/feed');
    expect(feed.body.verses[0].moods).toContain('soka');
    const upa = await agent.get('/api/feed?filter=upa');
    expect(upa.body.verses.every((v: { category: string }) => v.category === 'upa')).toBe(true);
  });

  it('pages the feed without repeats or gaps, even as verses are read mid-scroll', async () => {
    const agent = await guest();
    const whole = (await agent.get('/api/feed')).body;
    expect(whole.nextCursor).toBeNull();
    const ids: string[] = whole.verses.map((v: { id: string }) => v.id);
    expect(ids.length).toBe(709 - 47); // Gītā chapter 1 (47 verses) is left out of "For you"
    expect(ids.some((id) => id.startsWith('g1_'))).toBe(false);

    const paged: string[] = [];
    let cursor: string | null = null;
    do {
      const res = await agent.get('/api/feed').query({ limit: 50, ...(cursor ? { cursor } : {}) });
      expect(res.status).toBe(200);
      const page = res.body.verses.map((v: { id: string }) => v.id);
      paged.push(...page);
      // Reading verses that come later must not reshuffle the rest of this scroll.
      if (paged.length === 50) for (const id of ids.slice(60, 63)) await agent.post('/api/me/views').send({ verseId: id });
      cursor = res.body.nextCursor;
    } while (cursor);
    expect(paged).toEqual(ids);
  });

  it('mixes categories in "For you" and keeps the Gītā tab in book order', async () => {
    const agent = await guest();
    await agent.patch('/api/me/profile').send({ mood: 'any' });
    const first = (await agent.get('/api/feed').query({ limit: 6 })).body.verses;
    expect(new Set(first.map((v: { category: string }) => v.category)).size).toBe(6);

    const gita = (await agent.get('/api/feed').query({ filter: 'gita' })).body.verses.map((v: { id: string }) => v.id);
    expect(gita.slice(0, 3)).toEqual(['g1_1', 'g1_2', 'g1_3']);
    expect(gita.at(-1)).toBe('g18_78');
    expect(gita.indexOf('g2_47')).toBe(gita.indexOf('g2_46') + 1); // hand-written verses sit in their place

    await agent.get('/api/feed').query({ cursor: 'not-a-cursor' }).expect(400);
    await agent.get('/api/feed').query({ limit: 0 }).expect(400);
  });

  it('tracks views, japa, sandhya and streak', async () => {
    const agent = await guest();
    expect((await agent.post('/api/me/views').send({ verseId: 'g2_47' })).body.new).toBe(true);
    expect((await agent.post('/api/me/views').send({ verseId: 'g2_47' })).body.new).toBe(false);
    const japa = await agent.post('/api/me/japa').send({ count: 110 });
    expect(japa.body).toEqual({ total: 110, malas: 1, current: 2 });
    await agent.put('/api/me/sandhya/pratah').send({ done: true }).expect(200);
    await agent.put('/api/me/sandhya/noon').send({ done: true }).expect(400);
    const s = await agent.get('/api/me/summary');
    expect(s.body).toMatchObject({ streak: 1, versesRead: 1, todayRead: 2, japa: { total: 110 } });
    expect(s.body.sandhyaToday).toEqual({ pratah: true, madhya: false, sayam: false });
    expect(s.body.week).toHaveLength(7);
    expect(s.body.week[6].active).toBe(true);
  });

  it('saves and deletes reflections, scoped to the owner', async () => {
    const a = await guest();
    const b = await guest();
    await a.post('/api/me/reflections').send({ text: '   ' }).expect(400);
    const r = await a.post('/api/me/reflections').send({ text: 'Let go of the outcome.', verseId: 'g2_47' });
    expect(r.status).toBe(201);
    await b.delete(`/api/me/reflections/${r.body.reflection.id}`).expect(404);
    expect((await a.get('/api/me/reflections')).body.reflections).toHaveLength(1);
    await a.delete(`/api/me/reflections/${r.body.reflection.id}`).expect(204);
  });

  it('deletes the account and all its data', async () => {
    const agent = await guest();
    await agent.put('/api/me/saved/asato').expect(204);
    await agent.delete('/api/me').expect(204);
    expect((await agent.get('/api/auth/me')).body.user).toBeNull();
  });
});

describe('journeys and Plus', () => {
  it('advances free journeys and gates Plus ones until a trial starts', async () => {
    const agent = await guest();
    const list = await agent.get('/api/journeys');
    expect(list.body.journeys.find((j: { id: string }) => j.id === 'vsn').locked).toBe(true);
    const adv = await agent.post('/api/journeys/calm/advance');
    expect(adv.body).toMatchObject({ daysDone: 1, total: 7, complete: false });
    await agent.post('/api/journeys/vsn/advance').expect(402);

    await agent.post('/api/billing/trial').expect(403); // guests need an account
    await agent.post('/api/auth/register').send({ email: 'p@example.com', password: 'password123' }).expect(201);
    const t = await agent.post('/api/billing/trial');
    expect(t.body.user.plan).toBe('plus');
    await agent.post('/api/billing/trial').expect(409);
    expect((await agent.get('/api/journeys')).body.journeys.find((j: { id: string }) => j.id === 'vsn').locked).toBe(false);
  });
});

describe('streak maths', () => {
  it('counts consecutive days and forgives a not-yet-practised today', () => {
    const today = '2026-12-17';
    expect(computeStreak(new Set([today, addDays(today, -1), addDays(today, -2)]), today)).toBe(3);
    expect(computeStreak(new Set([addDays(today, -1), addDays(today, -2)]), today)).toBe(2);
    expect(computeStreak(new Set([addDays(today, -2)]), today)).toBe(0);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

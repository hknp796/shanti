// Content, the feed and daily practice on the Supabase backend, through the web app's own client
// (src/backend/supabase.ts) against the local stack. Run with `npm run supabase:test`.
import { beforeEach, describe, expect, it } from 'vitest';
import { CATEGORIES, DEITIES, FILTERS, GOALS, MOODS, VERSES } from '@shanti/shared';
import { supabase, supabaseApi as api } from '../src/backend/supabase';
import { ApiError } from '../src/backend/errors';

const status = (p: Promise<unknown>) => p.then(() => 'ok', (e) => (e instanceof ApiError ? e.status : String(e)));

beforeEach(async () => {
  await supabase().auth.signOut({ scope: 'local' });
  await api.guest();
});

describe('content from Supabase', () => {
  it('matches packages/shared exactly', async () => {
    const meta = await api.meta();
    expect(meta).toMatchObject({ categories: CATEGORIES, filters: FILTERS, moods: MOODS, deities: DEITIES, goals: GOALS });
    expect(meta.plus).toMatchObject({ priceInr: 499, trialDays: 7 });
    expect((await api.search('')).verses).toEqual(VERSES);
  });

  it('finds verses by id and by search', async () => {
    expect((await api.verse('g2_47')).verse).toEqual(VERSES.find((v) => v.id === 'g2_47'));
    expect(await status(api.verse('nope'))).toBe(404);
    expect((await api.search('karmany')).verses.map((v) => v.id)).toContain('g2_47');
  });
});

describe('the feed on Supabase', () => {
  it('pages without repeating or skipping a verse', async () => {
    const first = await api.feed('foryou', 10);
    expect(first.verses).toHaveLength(10);
    expect(first.nextCursor).toEqual(expect.any(String));
    const second = await api.feed('foryou', 10, first.nextCursor);
    const twenty = await api.feed('foryou', 20);
    expect([...first.verses, ...second.verses].map((v) => v.id)).toEqual(twenty.verses.map((v) => v.id));
  });

  it('shows a category in book order', async () => {
    const { verses, filter } = await api.feed('gita', 3);
    expect(filter).toBe('gita');
    expect(verses.map((v) => v.id)).toEqual(['g1_1', 'g1_2', 'g1_3']);
  });
});

describe('practice on Supabase', () => {
  it('counts views, japa and sandhyā toward the summary', async () => {
    expect(await api.view('g2_47')).toEqual({ new: true });
    expect(await api.view('g2_47')).toEqual({ new: false });
    expect(await status(api.view('nope'))).toBe(404);
    expect(await api.japa(110)).toEqual({ total: 110, malas: 1, current: 2 });
    expect(await status(api.japa(0))).toBe(400);
    expect(await api.sandhya('sayam', true)).toEqual({ slot: 'sayam', done: true });

    const s = await api.summary();
    expect(s).toMatchObject({ streak: 1, versesRead: 1, todayRead: 2, japa: { total: 110 }, reflections: 0 });
    expect(s.sandhyaToday).toEqual({ pratah: false, madhya: false, sayam: true });
    expect(s.week).toHaveLength(7);
    expect(s.week[6]).toMatchObject({ active: true });
    expect((await api.me()).user?.japaCount).toBe(110);
  });

  it('saves and unsaves verses', async () => {
    await api.save('g2_47');
    await api.save('g2_47');
    await api.save('g6_5');
    expect(await status(api.save('nope'))).toBe(404);
    expect((await api.saved()).verses.map((v) => v.id)).toEqual(['g6_5', 'g2_47']);
    expect((await api.summary()).saved).toEqual(['g6_5', 'g2_47']);
    await api.unsave('g6_5');
    expect((await api.saved()).verses.map((v) => v.id)).toEqual(['g2_47']);
  });

  it('keeps reflections, which count as practice', async () => {
    expect(await status(api.addReflection('   ', null))).toBe(400);
    const { reflection } = await api.addReflection('  Let go of the fruits. ', 'g2_47');
    expect(reflection).toMatchObject({ verseId: 'g2_47', text: 'Let go of the fruits.' });
    expect((await api.reflections()).reflections).toEqual([reflection]);
    expect(await api.summary()).toMatchObject({ streak: 1, reflections: 1 });
    await api.deleteReflection(reflection.id);
    expect(await status(api.deleteReflection(reflection.id))).toBe(404);
    expect(await status(api.deleteReflection('not-an-id'))).toBe(404);
    expect((await api.reflections()).reflections).toEqual([]);
  });
});

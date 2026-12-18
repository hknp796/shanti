// Sign-in on the Supabase backend, end to end: the web app's own client (src/backend/supabase.ts) against the
// local Supabase stack. Run with `npm run supabase:test` (needs `npm run supabase:start`).
import { beforeEach, describe, expect, it } from 'vitest';
import { supabase, supabaseApi as api } from '../src/backend/supabase';
import { ApiError } from '../src/backend/errors';

const email = () => `test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
const status = (p: Promise<unknown>) => p.then(() => 'ok', (e) => (e instanceof ApiError ? e.status : String(e)));

beforeEach(async () => { await supabase().auth.signOut({ scope: 'local' }); });

describe('Supabase sign-in', () => {
  it('starts every visitor as a guest with default settings', async () => {
    expect((await api.me()).user).toBeNull();
    const { user } = await api.guest();
    expect(user).toMatchObject({ isGuest: true, email: null, plan: 'free', japaCount: 0 });
    expect(user.profile).toMatchObject({ mood: 'cinta', deity: 'shiva', goal: 7, filter: 'foryou', onboarded: false });
    expect((await api.me()).user?.id).toBe(user.id);
  });

  it('saves profile changes and rejects values the database does not allow', async () => {
    await api.guest();
    const { user } = await api.updateProfile({ name: '  Asha ', mood: 'soka', sanskritSize: 34, filter: 'gita' });
    expect(user.profile).toMatchObject({ name: 'Asha', mood: 'soka', sanskritSize: 34, filter: 'gita' });
    expect(await status(api.updateProfile({ mood: 'not-a-mood' }))).toBe(400);
    expect(await status(api.updateProfile({ goal: 0 }))).toBe(400);
  });

  it('turns a guest into an account without losing their practice', async () => {
    const guest = (await api.guest()).user;
    await supabase().from('saved_verses').insert({ verse_id: 'g2_47' });
    const address = email();
    const { user } = await api.register(address, 'password123', 'Asha');
    expect(user).toMatchObject({ id: guest.id, isGuest: false, email: address });
    expect(user.profile.name).toBe('Asha');
    const saved = await supabase().from('saved_verses').select('verse_id');
    expect(saved.data).toEqual([{ verse_id: 'g2_47' }]);

    await api.logout();
    expect((await api.me()).user).toBeNull();
    expect(await status(api.login(address, 'wrongpass1'))).toBe(401);
    expect((await api.login(address, 'password123')).user.id).toBe(guest.id);
  });

  it('rejects taken emails and weak passwords', async () => {
    const address = email();
    await api.register(address, 'password123');
    await api.logout();
    await api.guest();
    expect(await status(api.register(address, 'password123'))).toBe(409);
    expect(await status(api.register(email(), 'short'))).toBe(400);
  });

  // That the rows go with the account is checked in supabase/tests/database/auth.test.sql.
  it('deletes the account and signs out', async () => {
    const address = email();
    await api.register(address, 'password123');
    await api.deleteAccount();
    expect((await api.me()).user).toBeNull();
    expect(await status(api.login(address, 'password123'))).toBe(401);
  });
});

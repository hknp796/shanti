// Journeys, the trial and payments on the Supabase backend. The webhook tests post signed events to the billing
// Edge Function on the local stack; they need its secret in supabase/functions/.env (CI writes one).
import { createHmac } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { supabase, supabaseApi as api } from '../src/backend/supabase';
import { ApiError } from '../src/backend/errors';
import { cancelSubscription, createSubscription, RazorpayError, verifySignature } from '../../../supabase/functions/billing/razorpay';

const status = (p: Promise<unknown>) => p.then(() => 'ok', (e) => (e instanceof ApiError ? e.status : String(e)));
const email = () => `plus-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
const hmac = (body: string, secret: string) => createHmac('sha256', secret).update(body).digest('hex');

beforeEach(async () => { await supabase().auth.signOut({ scope: 'local' }); });

describe('Razorpay helpers', () => {
  it('accepts only a signature over the exact body with the webhook secret', async () => {
    const body = '{"event":"subscription.charged","payload":{}}';
    expect(await verifySignature(body, hmac(body, 's3cret'), 's3cret')).toBe(true);
    expect(await verifySignature(body, hmac(body, 's3cret').toUpperCase(), 's3cret')).toBe(true);
    expect(await verifySignature(`${body} `, hmac(body, 's3cret'), 's3cret')).toBe(false);
    expect(await verifySignature(body, hmac(body, 'other'), 's3cret')).toBe(false);
    expect(await verifySignature(body, null, 's3cret')).toBe(false);
    expect(await verifySignature(body, hmac(body, ''), '')).toBe(false);
  });

  it('creates and cancels subscriptions with the API keys', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ id: 'sub_1', status: 'created' }), { status: 200 });
    }) as typeof fetch;
    const config = { keyId: 'rzp_test_k', keySecret: 'secret', fetch: fake };

    expect(await createSubscription(config, 'plan_1', 'user-1')).toMatchObject({ id: 'sub_1' });
    await cancelSubscription(config, 'sub_1');
    expect(calls.map((c) => c.url)).toEqual([
      'https://api.razorpay.com/v1/subscriptions', 'https://api.razorpay.com/v1/subscriptions/sub_1/cancel']);
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe(`Basic ${btoa('rzp_test_k:secret')}`);
    expect(JSON.parse(String(calls[0]!.init.body))).toMatchObject({ plan_id: 'plan_1', notes: { user_id: 'user-1' } });
    expect(JSON.parse(String(calls[1]!.init.body))).toEqual({ cancel_at_cycle_end: true });

    const failing = (async () => new Response(JSON.stringify({ error: { description: 'Subscription is not cancellable' } }),
      { status: 400 })) as unknown as typeof fetch;
    await expect(cancelSubscription({ ...config, fetch: failing }, 'sub_1')).rejects.toThrow(RazorpayError);
  });
});

describe('journeys and the trial on Supabase', () => {
  it('tracks journey progress and keeps Plus journeys for Plus', async () => {
    await api.guest();
    const { journeys } = await api.journeys();
    expect(journeys).toHaveLength(6);
    expect(journeys.find((j) => j.id === 'vsn')).toMatchObject({ isPlus: true, locked: true, daysDone: 0 });
    expect(await api.advanceJourney('calm')).toMatchObject({ daysDone: 1, total: 7, complete: false });
    expect(await status(api.advanceJourney('vsn'))).toBe(402);
    expect(await status(api.advanceJourney('nope'))).toBe(404);
  });

  it('gives accounts, not guests, one free trial', async () => {
    await api.guest();
    expect(await status(api.startTrial())).toBe(403);
    await api.register(email(), 'password123');
    const { user } = await api.startTrial();
    expect(user.plan).toBe('plus');
    expect(new Date(user.plusUntil!).getTime()).toBeGreaterThan(Date.now() + 6 * 86_400_000);
    expect((await api.journeys()).journeys.find((j) => j.id === 'vsn')?.locked).toBe(false);
    expect(await status(api.startTrial())).toBe(409);
    expect((await api.cancelPlus()).user.plan).toBe('free');
  });
});

/** The webhook secret the local billing function runs with, if any. */
const secret = (() => {
  const file = new URL('../../../supabase/functions/.env', import.meta.url);
  if (!existsSync(file)) return null;
  return /^RAZORPAY_WEBHOOK_SECRET=(.+)$/m.exec(readFileSync(file, 'utf8'))?.[1]?.trim() ?? null;
})();

describe.skipIf(!secret)('payments through the billing function', () => {
  const url = `${process.env.VITE_SUPABASE_URL}/functions/v1/billing`;
  const post = (route: string, body: string, headers: Record<string, string> = {}) =>
    fetch(`${url}/${route}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body });
  const charged = (userId: string, subId: string, periodEnd: Date) => JSON.stringify({
    entity: 'event', account_id: 'acc_test', event: 'subscription.charged', contains: ['subscription', 'payment'],
    payload: { subscription: { entity: { id: subId, entity: 'subscription', plan_id: 'plan_local', status: 'active',
      current_end: Math.floor(periodEnd.getTime() / 1000), notes: { user_id: userId } } } },
    created_at: Math.floor(Date.now() / 1000),
  });

  it('turns Plus on for a paid charge, once, and only with a valid signature', async () => {
    const { user } = await api.register(email(), 'password123');
    const subId = `sub_${user.id.slice(0, 8)}`;
    const eventId = `evt_${user.id}`;
    const periodEnd = new Date(Date.now() + 365 * 86_400_000);
    const body = charged(user.id, subId, periodEnd);

    const forged = await post('webhook', body, { 'x-razorpay-signature': hmac(body, 'wrong'), 'x-razorpay-event-id': eventId });
    expect(forged.status).toBe(401);
    expect((await api.me()).user?.plan).toBe('free');

    const signed = { 'x-razorpay-signature': hmac(body, secret!), 'x-razorpay-event-id': eventId };
    const res = await post('webhook', body, signed);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ outcome: 'applied' });
    const me = (await api.me()).user!;
    expect(me.plan).toBe('plus');
    expect(new Date(me.plusUntil!).getTime()).toBeGreaterThan(periodEnd.getTime());

    expect(await (await post('webhook', body, signed)).json()).toEqual({ outcome: 'duplicate' });
    // A live subscription isn't ended by cancel_plus: it says to go through billing (which cancels at Razorpay;
    // not called here, so the tests don't depend on Razorpay).
    expect((await supabase().rpc('cancel_plus')).error).toMatchObject({ code: 'PT409', hint: 'subscription' });
  });

  it('turns guests away from subscribing', async () => {
    await api.guest();
    const { data } = await supabase().auth.getSession();
    const res = await post('subscribe', '{}', { authorization: `Bearer ${data.session!.access_token}` });
    expect(res.status).toBe(403);
    expect((await post('subscribe', '{}')).status).toBe(401);
  });
});

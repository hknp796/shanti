// Shānti Plus billing: the app's only server code outside the database (Supabase Edge Function, Deno).
//
//   POST /functions/v1/billing/subscribe  signed in, not a guest → { subscriptionId, keyId } for Razorpay Checkout
//   POST /functions/v1/billing/cancel     signed in → stops renewal at Razorpay; Plus runs to the end of the paid
//                                          period → { user }
//   POST /functions/v1/billing/webhook    Razorpay → checks the signature, then apply_razorpay_event() in SQL
//
// Entitlement rules live in SQL (supabase/migrations/…_plus.sql); this file only talks to Razorpay.
// Secrets (`npx supabase secrets set`, or supabase/functions/.env locally; see .env.example there):
// RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_PLAN_ID, RAZORPAY_WEBHOOK_SECRET. SUPABASE_URL,
// SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
// JWT checking is off for this function in config.jsonc (Razorpay has no JWT); subscribe and cancel check the
// user's token themselves.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { cancelSubscription, createSubscription, RazorpayError, verifySignature, type RazorpayConfig } from './razorpay.ts';

function env(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const admin = () => createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
const razorpay = (): RazorpayConfig => ({ keyId: env('RAZORPAY_KEY_ID'), keySecret: env('RAZORPAY_KEY_SECRET') });

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Subscriptions Razorpay may still charge (same list as private.subscription_is_live in SQL). */
const LIVE = ['created', 'authenticated', 'active', 'pending', 'halted', 'paused'];

/** The signed-in user (from the Authorization header) and their entitlement. */
async function signedIn(req: Request) {
  const token = req.headers.get('authorization')?.replace(/^Bearer /i, '');
  if (!token) throw new HttpError(401, 'Not signed in');
  const db = admin();
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'Not signed in');
  const { data: entitlement, error: e2 } = await db.from('entitlements')
    .select('plan, plus_until, razorpay_subscription_id, subscription_status').eq('user_id', data.user.id).single();
  if (e2) throw e2;
  return { user: data.user, entitlement, db, token };
}

async function subscribe(req: Request) {
  const { user, entitlement, db } = await signedIn(req);
  if (user.is_anonymous) throw new HttpError(403, 'Create an account to get Shānti Plus');
  const status = entitlement.subscription_status;
  // A subscription created earlier but never paid for can still be paid: reuse it.
  if (entitlement.razorpay_subscription_id && status === 'created') {
    return json(200, { subscriptionId: entitlement.razorpay_subscription_id, keyId: env('RAZORPAY_KEY_ID') });
  }
  if (status && LIVE.includes(status)) throw new HttpError(409, 'You already have Shānti Plus');
  const sub = await createSubscription(razorpay(), env('RAZORPAY_PLAN_ID'), user.id);
  const { error } = await db.rpc('link_subscription', { uid: user.id, subscription_id: sub.id });
  if (error) throw error;
  return json(200, { subscriptionId: sub.id, keyId: env('RAZORPAY_KEY_ID') });
}

async function cancel(req: Request) {
  const { entitlement, token } = await signedIn(req);
  const id = entitlement.razorpay_subscription_id;
  if (!id || !LIVE.includes(entitlement.subscription_status ?? '')) throw new HttpError(409, 'There is no subscription to cancel');
  await cancelSubscription(razorpay(), id);
  // The webhook records the cancellation when Razorpay sends it. Answer with the user as they see themselves.
  const asUser = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    auth: { persistSession: false }, global: { headers: { authorization: `Bearer ${token}` } },
  });
  const { data, error } = await asUser.rpc('get_me');
  if (error) throw error;
  return json(200, { user: data });
}

async function webhook(req: Request) {
  const body = await req.text();   // raw: the signature is over these exact bytes
  if (!(await verifySignature(body, req.headers.get('x-razorpay-signature'), env('RAZORPAY_WEBHOOK_SECRET')))) {
    throw new HttpError(401, 'Invalid signature');
  }
  const eventId = req.headers.get('x-razorpay-event-id');
  if (!eventId) throw new HttpError(400, 'Missing x-razorpay-event-id');
  let event: unknown;
  try {
    event = JSON.parse(body);
  } catch {
    throw new HttpError(400, 'Body is not JSON');
  }
  const { data, error } = await admin().rpc('apply_razorpay_event', { event_id: eventId, body: event });
  if (error) throw error;          // 500: Razorpay retries for 24 hours
  return json(200, { outcome: data });
}

const routes: Record<string, (req: Request) => Promise<Response>> = { subscribe, cancel, webhook };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
  const route = routes[new URL(req.url).pathname.split('/').pop() ?? ''];
  if (!route) return json(404, { error: 'Not found' });
  try {
    return await route(req);
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.message });
    if (e instanceof RazorpayError) return json(e.status >= 500 ? 502 : 409, { error: e.message });
    console.error(e);
    return json(500, { error: 'Something went wrong' });
  }
});

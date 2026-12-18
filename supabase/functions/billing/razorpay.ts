// Razorpay, as the billing function uses it. Web-standard APIs only (fetch, crypto.subtle), so it runs in
// Supabase Edge Functions (Deno) and in Node for the tests in apps/web/test/razorpay.test.ts.
// Docs: https://razorpay.com/docs/webhooks/validate-test/ and https://razorpay.com/docs/api/payments/subscriptions/

const encoder = new TextEncoder();

/**
 * Checks a webhook's X-Razorpay-Signature: the hex HMAC-SHA256 of the raw request body, keyed with the webhook
 * secret. Pass the body exactly as received (never re-serialised JSON).
 */
export async function verifySignature(rawBody: string, signature: string | null, webhookSecret: string): Promise<boolean> {
  if (!signature || !webhookSecret) return false;
  const key = await crypto.subtle.importKey('raw', encoder.encode(webhookSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(rawBody)));
  const expected = Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('');
  return constantTimeEqual(expected, signature.trim().toLowerCase());
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export interface RazorpayConfig {
  keyId: string;
  keySecret: string;
  /** For tests. */
  fetch?: typeof fetch;
}

export class RazorpayError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** The fields of a Razorpay subscription entity the app uses. */
export interface Subscription {
  id: string;
  status: string;
  short_url?: string;
  current_end?: number | null;
}

async function post<T>(config: RazorpayConfig, path: string, body: unknown): Promise<T> {
  const res = await (config.fetch ?? fetch)(`https://api.razorpay.com/v1${path}`, {
    method: 'POST',
    headers: { authorization: `Basic ${btoa(`${config.keyId}:${config.keySecret}`)}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new RazorpayError(res.status, data?.error?.description ?? `Razorpay answered ${res.status}`);
  return data as T;
}

/**
 * A yearly Plus subscription for a user, paid for in Razorpay Checkout with its id. notes.user_id is how the
 * webhook (apply_razorpay_event) knows whose Plus to extend.
 */
export const createSubscription = (config: RazorpayConfig, planId: string, userId: string) =>
  post<Subscription>(config, '/subscriptions', {
    plan_id: planId,
    total_count: 10,                // ten yearly charges at most; the user can cancel any time
    customer_notify: true,
    notes: { user_id: userId },
  });

/** Stops renewal. What was paid for stays: the subscription ends with the current billing cycle. */
export const cancelSubscription = (config: RazorpayConfig, subscriptionId: string) =>
  post<Subscription>(config, `/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, { cancel_at_cycle_end: true });

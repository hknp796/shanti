import { Router } from 'express';
import { eq } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import { users } from '../db/schema.js';
import { hasPlus, requireUser } from '../lib/auth.js';
import { HttpError } from '../lib/http.js';
import { toUser } from '../lib/serialize.js';
import { config } from '../config.js';

/**
 * Shānti Plus. The free trial is fully working; taking real payment is the next integration
 * (Razorpay subscriptions for India, or Stripe). See README → "Payments".
 */
export function billingRoutes(db: DB) {
  const r = Router();
  r.use(requireUser);

  r.get('/status', (req, res) => {
    const u = req.user!;
    res.json({ plan: hasPlus(u) ? 'plus' : 'free', plusUntil: u.plusUntil?.toISOString() ?? null, trialAvailable: !u.trialUsedAt, priceInr: config.PLUS_PRICE_INR });
  });

  r.post('/trial', (req, res) => {
    const u = req.user!;
    if (u.isGuest) throw new HttpError(403, 'Create an account to start your free trial');
    if (u.trialUsedAt) throw new HttpError(409, 'Your free trial has already been used');
    const now = new Date();
    const plusUntil = new Date(now.getTime() + config.PLUS_TRIAL_DAYS * 86_400_000);
    db.update(users).set({ plan: 'plus', plusUntil, trialUsedAt: now }).where(eq(users.id, u.id)).run();
    res.json({ user: toUser(db.select().from(users).where(eq(users.id, u.id)).get()!) });
  });

  r.post('/cancel', (req, res) => {
    const u = req.user!;
    db.update(users).set({ plan: 'free', plusUntil: null }).where(eq(users.id, u.id)).run();
    res.json({ user: toUser(db.select().from(users).where(eq(users.id, u.id)).get()!) });
  });

  return r;
}

import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { first, isUniqueViolation, type DB } from '../db/client.js';
import { users, type UserRow } from '../db/schema.js';
import { clearSession, setSession } from '../lib/auth.js';
import { HttpError, parse } from '../lib/http.js';
import { toUser } from '../lib/serialize.js';
import { config } from '../config.js';

const credentials = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(8, 'Use at least 8 characters').max(200),
  name: z.string().trim().max(40).optional(),
});

const EMAIL_TAKEN = 'An account with this email already exists';

export function authRoutes(db: DB) {
  const r = Router();
  const limiter = rateLimit({ windowMs: 15 * 60_000, limit: config.NODE_ENV === 'test' ? 1000 : 30, standardHeaders: 'draft-7', legacyHeaders: false });

  r.get('/me', (req, res) => {
    res.json({ user: req.user ? toUser(req.user) : null });
  });

  /** "No account needed": every visitor gets a private guest profile on first visit. */
  r.post('/guest', limiter, async (req, res) => {
    if (req.user) return res.json({ user: toUser(req.user) });
    const [user] = await db.insert(users).values({ id: randomUUID(), isGuest: true, timezone: req.tz }).returning();
    setSession(res, user!.id);
    res.status(201).json({ user: toUser(user!) });
  });

  /** Creates an account. A signed-in guest is upgraded in place, so their practice carries over. */
  r.post('/register', limiter, async (req, res) => {
    const body = parse(credentials, req.body);
    if (await first(db.select({ id: users.id }).from(users).where(eq(users.email, body.email)))) throw new HttpError(409, EMAIL_TAKEN);
    const passwordHash = await bcrypt.hash(body.password, 11);
    let user: UserRow | undefined;
    try {
      [user] = req.user?.isGuest
        ? await db.update(users).set({ email: body.email, passwordHash, isGuest: false, ...(body.name ? { name: body.name } : {}) })
          .where(eq(users.id, req.user.id)).returning()
        : await db.insert(users).values({ id: randomUUID(), email: body.email, passwordHash, isGuest: false, name: body.name ?? '', timezone: req.tz }).returning();
    } catch (err) {
      // Two sign-ups with the same email at the same moment: the unique index catches the second.
      if (isUniqueViolation(err)) throw new HttpError(409, EMAIL_TAKEN);
      throw err;
    }
    setSession(res, user!.id);
    res.status(201).json({ user: toUser(user!) });
  });

  r.post('/login', limiter, async (req, res) => {
    const body = parse(credentials.pick({ email: true, password: true }), req.body);
    const user = await first(db.select().from(users).where(eq(users.email, body.email)));
    const ok = user?.passwordHash ? await bcrypt.compare(body.password, user.passwordHash) : false;
    if (!user || !ok) throw new HttpError(401, 'Email or password is incorrect');
    setSession(res, user.id);
    res.json({ user: toUser(user) });
  });

  r.post('/logout', (_req, res) => {
    clearSession(res);
    res.status(204).end();
  });

  return r;
}

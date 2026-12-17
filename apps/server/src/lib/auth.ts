import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { eq } from 'drizzle-orm';
import { config, isProd } from '../config.js';
import type { DB } from '../db/client.js';
import { users, type UserRow } from '../db/schema.js';
import { HttpError } from './http.js';
import { safeTimezone } from './dates.js';

export const COOKIE = 'shanti_session';
const MAX_AGE_MS = 1000 * 60 * 60 * 24 * 365; // guests keep their practice for a year

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request { user?: UserRow; tz: string }
  }
}

export function setSession(res: Response, userId: string) {
  const token = jwt.sign({ sub: userId }, config.JWT_SECRET, { expiresIn: '365d' });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: MAX_AGE_MS, path: '/' });
}

export function clearSession(res: Response) {
  res.clearCookie(COOKIE, { path: '/' });
}

/** Reads the session cookie (or a Bearer token, for native clients) and attaches req.user. */
export function sessionMiddleware(db: DB) {
  return (req: Request, _res: Response, next: NextFunction) => {
    req.tz = safeTimezone(req.get('x-timezone'));
    const header = req.get('authorization');
    const token = req.cookies?.[COOKIE] ?? (header?.startsWith('Bearer ') ? header.slice(7) : undefined);
    if (token) {
      try {
        const { sub } = jwt.verify(token, config.JWT_SECRET) as { sub: string };
        req.user = db.select().from(users).where(eq(users.id, sub)).get();
      } catch { /* invalid or expired token: treat as signed out */ }
    }
    next();
  };
}

export function requireUser(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(new HttpError(401, 'Not signed in'));
  next();
}

export function hasPlus(u: UserRow): boolean {
  return u.plan === 'plus' && (!u.plusUntil || u.plusUntil.getTime() > Date.now());
}

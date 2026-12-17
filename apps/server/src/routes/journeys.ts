import { Router } from 'express';
import { and, asc, eq } from 'drizzle-orm';
import type { JourneyWithProgress } from '@shanti/shared';
import type { DB } from '../db/client.js';
import { journeyProgress, journeys } from '../db/schema.js';
import { hasPlus, requireUser } from '../lib/auth.js';
import { HttpError } from '../lib/http.js';

export function journeyRoutes(db: DB) {
  const r = Router();

  r.get('/', (req, res) => {
    const plus = req.user ? hasPlus(req.user) : false;
    const progress = req.user ? db.select().from(journeyProgress).where(eq(journeyProgress.userId, req.user.id)).all() : [];
    const list: JourneyWithProgress[] = db.select().from(journeys).orderBy(asc(journeys.sortOrder)).all().map(({ sortOrder: _s, ...j }) => ({
      ...j,
      daysDone: progress.find((p) => p.journeyId === j.id)?.daysDone ?? 0,
      locked: j.isPlus && !plus,
    }));
    res.json({ journeys: list });
  });

  /** Completes the next day of a journey. Plus journeys need an active Plus plan. */
  r.post('/:id/advance', requireUser, (req, res) => {
    const user = req.user!;
    const j = db.select().from(journeys).where(eq(journeys.id, String(req.params.id))).get();
    if (!j) throw new HttpError(404, 'Journey not found');
    if (j.isPlus && !hasPlus(user)) throw new HttpError(402, 'This journey is part of Shānti Plus');
    const cur = db.select().from(journeyProgress).where(and(eq(journeyProgress.userId, user.id), eq(journeyProgress.journeyId, j.id))).get();
    const daysDone = Math.min((cur?.daysDone ?? 0) + 1, j.days.length);
    db.insert(journeyProgress).values({ userId: user.id, journeyId: j.id, daysDone, updatedAt: new Date() })
      .onConflictDoUpdate({ target: [journeyProgress.userId, journeyProgress.journeyId], set: { daysDone, updatedAt: new Date() } }).run();
    res.json({ journeyId: j.id, daysDone, total: j.days.length, complete: daysDone >= j.days.length });
  });

  return r;
}

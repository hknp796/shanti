const DEFAULT_TZ = 'Asia/Kolkata';

export function safeTimezone(tz: unknown): string {
  if (typeof tz !== 'string' || !tz) return DEFAULT_TZ;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return tz; } catch { return DEFAULT_TZ; }
}

/** YYYY-MM-DD for the given instant in a timezone. */
export function localDay(tz: string, at: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function weekday(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'narrow', timeZone: 'UTC' });
}

/** Consecutive active days ending today, or ending yesterday if today has no practice yet. */
export function computeStreak(activeDays: Set<string>, today: string): number {
  let cursor = activeDays.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (activeDays.has(cursor)) { n++; cursor = addDays(cursor, -1); }
  return n;
}

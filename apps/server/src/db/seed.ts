import { count, sql } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { JOURNEYS, VERSES } from '@shanti/shared';
import type { DB } from './client.js';
import { journeys, verses } from './schema.js';

/** `set` for an upsert: take each listed column from the row that was being inserted. */
const fromExcluded = (cols: Record<string, PgColumn>) =>
  Object.fromEntries(Object.entries(cols).map(([key, col]) => [key, sql.raw(`excluded."${col.name}"`)]));

const chunks = <T>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));

/**
 * Upserts the verses and journeys that ship with the app. Safe to run on every boot:
 * content lives in code (packages/shared/src/content.ts) and the database follows it.
 * Rows go in batches, so a remote database (Supabase) takes a few round trips, not one per verse.
 */
export async function seedContent(db: DB): Promise<number> {
  await db.transaction(async (tx) => {
    for (const batch of chunks(VERSES.map((v, i) => ({ ...v, sortOrder: i })), 250)) {
      await tx.insert(verses).values(batch).onConflictDoUpdate({
        target: verses.id,
        set: fromExcluded({
          category: verses.category, sanskrit: verses.sanskrit, translit: verses.translit, english: verses.english,
          source: verses.source, note: verses.note, moods: verses.moods, words: verses.words, isName: verses.isName, sortOrder: verses.sortOrder,
        }),
      });
    }
    await tx.insert(journeys).values(JOURNEYS.map((j, i) => ({ ...j, sortOrder: i }))).onConflictDoUpdate({
      target: journeys.id,
      set: fromExcluded({
        title: journeys.title, description: journeys.description, icon: journeys.icon, color: journeys.color,
        isPlus: journeys.isPlus, days: journeys.days, sortOrder: journeys.sortOrder,
      }),
    });
  });
  const [row] = await db.select({ n: count() }).from(verses);
  return row?.n ?? 0;
}

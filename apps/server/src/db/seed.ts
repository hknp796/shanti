import { sql } from 'drizzle-orm';
import { JOURNEYS, VERSES } from '@shanti/shared';
import type { DB } from './client.js';
import { journeys, verses } from './schema.js';

/**
 * Upserts the verses and journeys that ship with the app. Safe to run on every boot:
 * content lives in code (packages/shared/src/content.ts) and the database follows it.
 */
export function seedContent(db: DB) {
  db.transaction((tx) => {
    VERSES.forEach((v, i) => {
      const row = { ...v, sortOrder: i };
      tx.insert(verses).values(row).onConflictDoUpdate({
        target: verses.id,
        set: {
          category: row.category, sanskrit: row.sanskrit, translit: row.translit, english: row.english,
          source: row.source, note: row.note, moods: row.moods, words: row.words, isName: row.isName, sortOrder: i,
        },
      }).run();
    });
    JOURNEYS.forEach((j, i) => {
      const row = { ...j, sortOrder: i };
      tx.insert(journeys).values(row).onConflictDoUpdate({
        target: journeys.id,
        set: { title: row.title, description: row.description, icon: row.icon, color: row.color, isPlus: row.isPlus, days: row.days, sortOrder: i },
      }).run();
    });
  });
  const count = db.select({ n: sql<number>`count(*)` }).from(verses).get();
  return count?.n ?? 0;
}

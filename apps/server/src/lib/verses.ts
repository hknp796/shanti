import { asc } from 'drizzle-orm';
import type { Verse } from '@shanti/shared';
import type { DB } from '../db/client.js';
import { verses } from '../db/schema.js';

interface VerseStore { list: Verse[]; byId: Map<string, Verse> }

const stores = new WeakMap<DB, Promise<VerseStore>>();

export function toVerse(v: typeof verses.$inferSelect): Verse {
  const { sortOrder: _s, ...rest } = v;
  return rest;
}

/**
 * All verses, read from the database once per process and then served from memory, so the feed and search
 * never wait on a round trip to Supabase. Content only changes when the server starts (seed.ts), so there is
 * nothing to invalidate. If verses ever become editable at runtime (an admin page), clear this on change.
 */
export function verseStore(db: DB): Promise<VerseStore> {
  let store = stores.get(db);
  if (!store) {
    store = db.select().from(verses).orderBy(asc(verses.sortOrder)).then((rows) => {
      const list = rows.map(toVerse);
      return { list, byId: new Map(list.map((v) => [v.id, v])) };
    });
    store.catch(() => stores.delete(db)); // a failed first read is retried on the next request
    stores.set(db, store);
  }
  return store;
}

import { sql } from 'drizzle-orm';
import { integer, primaryKey, sqliteTable, text, index } from 'drizzle-orm/sqlite-core';

const createdAt = () => integer('created_at', { mode: 'timestamp_ms' }).notNull().default(sql`(unixepoch() * 1000)`);

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').unique(),
  passwordHash: text('password_hash'),
  isGuest: integer('is_guest', { mode: 'boolean' }).notNull().default(true),
  name: text('name').notNull().default(''),
  mood: text('mood').notNull().default('cinta'),
  deity: text('deity').notNull().default('shiva'),
  goal: integer('goal').notNull().default(7),
  showTranslit: integer('show_translit', { mode: 'boolean' }).notNull().default(true),
  sanskritSize: integer('sanskrit_size').notNull().default(30),
  dailyLimit: integer('daily_limit').notNull().default(0),
  sandhyaAsk: integer('sandhya_ask', { mode: 'boolean' }).notNull().default(true),
  feedFilter: text('feed_filter').notNull().default('foryou'),
  onboarded: integer('onboarded', { mode: 'boolean' }).notNull().default(false),
  timezone: text('timezone').notNull().default('Asia/Kolkata'),
  japaCount: integer('japa_count').notNull().default(0),
  plan: text('plan', { enum: ['free', 'plus'] }).notNull().default('free'),
  plusUntil: integer('plus_until', { mode: 'timestamp_ms' }),
  trialUsedAt: integer('trial_used_at', { mode: 'timestamp_ms' }),
  createdAt: createdAt(),
});

export const verses = sqliteTable('verses', {
  id: text('id').primaryKey(),
  category: text('category').notNull(),
  sanskrit: text('sanskrit').notNull(),
  translit: text('translit').notNull(),
  english: text('english').notNull(),
  source: text('source').notNull(),
  note: text('note').notNull().default(''),
  moods: text('moods', { mode: 'json' }).$type<string[]>().notNull(),
  words: text('words', { mode: 'json' }).$type<[string, string][] | null>(),
  isName: integer('is_name', { mode: 'boolean' }).notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
}, (t) => [index('verses_category_idx').on(t.category)]);

export const journeys = sqliteTable('journeys', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  icon: text('icon').notNull(),
  color: text('color').notNull(),
  isPlus: integer('is_plus', { mode: 'boolean' }).notNull().default(false),
  days: text('days', { mode: 'json' }).$type<string[]>().notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const savedVerses = sqliteTable('saved_verses', {
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  verseId: text('verse_id').notNull().references(() => verses.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.verseId] })]);

export const reflections = sqliteTable('reflections', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  verseId: text('verse_id').references(() => verses.id, { onDelete: 'set null' }),
  text: text('text').notNull(),
  createdAt: createdAt(),
}, (t) => [index('reflections_user_idx').on(t.userId)]);

export const verseViews = sqliteTable('verse_views', {
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  verseId: text('verse_id').notNull().references(() => verses.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.verseId] })]);

/** One row per user per local calendar day with any practice; drives streaks. */
export const activityDays = sqliteTable('activity_days', {
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  day: text('day').notNull(), // YYYY-MM-DD in the user's timezone
  versesRead: integer('verses_read').notNull().default(0),
  japa: integer('japa').notNull().default(0),
}, (t) => [primaryKey({ columns: [t.userId, t.day] })]);

export const sandhya = sqliteTable('sandhya', {
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  day: text('day').notNull(),
  slot: text('slot', { enum: ['pratah', 'madhya', 'sayam'] }).notNull(),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.day, t.slot] })]);

export const journeyProgress = sqliteTable('journey_progress', {
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  journeyId: text('journey_id').notNull().references(() => journeys.id, { onDelete: 'cascade' }),
  daysDone: integer('days_done').notNull().default(0),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull().default(sql`(unixepoch() * 1000)`),
}, (t) => [primaryKey({ columns: [t.userId, t.journeyId] })]);

export type UserRow = typeof users.$inferSelect;

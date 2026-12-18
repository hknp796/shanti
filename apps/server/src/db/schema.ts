import { boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';

// Every table has row level security enabled and no policies. Supabase exposes the public schema through its
// Data API to anyone holding the project's anon key; with RLS on, that API sees nothing. The server connects as
// the database owner, which RLS does not restrict.

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const createdAt = () => ts('created_at').notNull().defaultNow();

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  email: text('email').unique(),
  passwordHash: text('password_hash'),
  isGuest: boolean('is_guest').notNull().default(true),
  name: text('name').notNull().default(''),
  mood: text('mood').notNull().default('cinta'),
  deity: text('deity').notNull().default('shiva'),
  goal: integer('goal').notNull().default(7),
  showTranslit: boolean('show_translit').notNull().default(true),
  sanskritSize: integer('sanskrit_size').notNull().default(30),
  dailyLimit: integer('daily_limit').notNull().default(0),
  sandhyaAsk: boolean('sandhya_ask').notNull().default(true),
  feedFilter: text('feed_filter').notNull().default('foryou'),
  onboarded: boolean('onboarded').notNull().default(false),
  timezone: text('timezone').notNull().default('Asia/Kolkata'),
  japaCount: integer('japa_count').notNull().default(0),
  plan: text('plan', { enum: ['free', 'plus'] }).notNull().default('free'),
  plusUntil: ts('plus_until'),
  trialUsedAt: ts('trial_used_at'),
  createdAt: createdAt(),
}).enableRLS();

export const verses = pgTable('verses', {
  id: text('id').primaryKey(),
  category: text('category').notNull(),
  sanskrit: text('sanskrit').notNull(),
  translit: text('translit').notNull(),
  english: text('english').notNull(),
  source: text('source').notNull(),
  note: text('note').notNull().default(''),
  moods: jsonb('moods').$type<string[]>().notNull(),
  words: jsonb('words').$type<[string, string][] | null>(),
  isName: boolean('is_name').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
}, (t) => [index('verses_category_idx').on(t.category)]).enableRLS();

export const journeys = pgTable('journeys', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  icon: text('icon').notNull(),
  color: text('color').notNull(),
  isPlus: boolean('is_plus').notNull().default(false),
  days: jsonb('days').$type<string[]>().notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
}).enableRLS();

export const savedVerses = pgTable('saved_verses', {
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  verseId: text('verse_id').notNull().references(() => verses.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.verseId] })]).enableRLS();

export const reflections = pgTable('reflections', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  verseId: text('verse_id').references(() => verses.id, { onDelete: 'set null' }),
  text: text('text').notNull(),
  createdAt: createdAt(),
}, (t) => [index('reflections_user_idx').on(t.userId)]).enableRLS();

export const verseViews = pgTable('verse_views', {
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  verseId: text('verse_id').notNull().references(() => verses.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.verseId] })]).enableRLS();

/** One row per user per local calendar day with any practice; drives streaks. */
export const activityDays = pgTable('activity_days', {
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  day: text('day').notNull(), // YYYY-MM-DD in the user's timezone
  versesRead: integer('verses_read').notNull().default(0),
  japa: integer('japa').notNull().default(0),
}, (t) => [primaryKey({ columns: [t.userId, t.day] })]).enableRLS();

export const sandhya = pgTable('sandhya', {
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  day: text('day').notNull(),
  slot: text('slot', { enum: ['pratah', 'madhya', 'sayam'] }).notNull(),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.day, t.slot] })]).enableRLS();

export const journeyProgress = pgTable('journey_progress', {
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  journeyId: text('journey_id').notNull().references(() => journeys.id, { onDelete: 'cascade' }),
  daysDone: integer('days_done').notNull().default(0),
  updatedAt: ts('updated_at').notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.journeyId] })]).enableRLS();

export type UserRow = typeof users.$inferSelect;

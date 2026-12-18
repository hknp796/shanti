// Types shared by the API and the web client.

export interface Category { id: string; label: string; cssClass: string; mark: string }
export interface Mood { id: string; sanskrit: string; label: string; color: string }
export interface Deity { id: string; sanskrit: string; label: string; mantra: string; mantraTranslit: string }
export interface Goal { perDay: number; label: string; description: string }

export interface Verse {
  id: string;
  category: string;
  sanskrit: string;
  translit: string;
  english: string;
  source: string;
  moods: string[];
  note: string;
  /** Word-by-word gloss: [sanskrit word, meaning] */
  words: [string, string][] | null;
  /** A single divine name, rendered large */
  isName: boolean;
}

export interface Journey {
  id: string;
  title: string;
  description: string;
  icon: string;
  color: string;
  isPlus: boolean;
  days: string[];
}

export interface JourneyWithProgress extends Journey {
  daysDone: number;
  locked: boolean;
}

export type Plan = 'free' | 'plus';
export type SandhyaSlot = 'pratah' | 'madhya' | 'sayam';
export type FeedFilter = 'foryou' | string;

export interface Profile {
  name: string;
  mood: string;
  deity: string;
  goal: number;
  showTranslit: boolean;
  sanskritSize: number;
  dailyLimit: number;
  sandhyaAsk: boolean;
  filter: FeedFilter;
  onboarded: boolean;
}

export interface User {
  id: string;
  email: string | null;
  isGuest: boolean;
  plan: Plan;
  plusUntil: string | null;
  japaCount: number;
  profile: Profile;
  createdAt: string;
}

export interface Reflection {
  id: string;
  verseId: string | null;
  text: string;
  createdAt: string;
}

export interface Summary {
  streak: number;
  /** Last 7 local days, oldest first */
  week: { date: string; weekday: string; active: boolean }[];
  versesRead: number;
  todayRead: number;
  japa: { total: number; malas: number; current: number };
  sandhyaToday: Record<SandhyaSlot, boolean>;
  reflections: number;
  saved: string[];
}

export interface Meta {
  categories: Category[];
  filters: { id: string; label: string }[];
  moods: Mood[];
  deities: Deity[];
  goals: Goal[];
  plus: { priceInr: number; trialDays: number; features: string[] };
}

/** api.feed(): get_feed() in supabase/migrations */
export interface FeedResponse {
  filter: string;
  verses: Verse[];
  dailyLimit: number;
  /** Send back as `cursor` for the next page. null on the last page, or when no `limit` was sent. */
  nextCursor: string | null;
}

export interface ApiError { error: string; details?: unknown }

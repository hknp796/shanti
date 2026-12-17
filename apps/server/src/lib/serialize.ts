import type { User } from '@shanti/shared';
import type { UserRow } from '../db/schema.js';
import { hasPlus } from './auth.js';

export function toUser(u: UserRow): User {
  return {
    id: u.id,
    email: u.email,
    isGuest: u.isGuest,
    plan: hasPlus(u) ? 'plus' : 'free',
    plusUntil: u.plusUntil ? u.plusUntil.toISOString() : null,
    japaCount: u.japaCount,
    createdAt: u.createdAt.toISOString(),
    profile: {
      name: u.name,
      mood: u.mood,
      deity: u.deity,
      goal: u.goal,
      showTranslit: u.showTranslit,
      sanskritSize: u.sanskritSize,
      dailyLimit: u.dailyLimit,
      sandhyaAsk: u.sandhyaAsk,
      filter: u.feedFilter,
      onboarded: u.onboarded,
    },
  };
}

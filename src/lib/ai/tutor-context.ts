import { buildAiContext } from '@/lib/r1/context';
import { buildR1Me } from '@/lib/r1/engine';
import { buildLessonPolicyContext } from '@/lib/r1/learning-policy/db';

export interface TutorSystemContext {
  r1Block: string;
  policyBlock: string | null;
}

export const TUTOR_CONTEXT_TTL_MS = 30_000;
const MAX_TUTOR_CONTEXT_CACHE = 200;

interface CacheEntry {
  value: TutorSystemContext;
  expiresAt: number;
}

const contextCache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<TutorSystemContext>>();

export function clearTutorContextCache(): void {
  contextCache.clear();
  inFlight.clear();
}

/**
 * Resolve the learner's R1 assessment and learning-policy system prompt blocks
 * with a short per-user TTL cache and in-flight deduplication so consecutive
 * chat turns avoid repeating 6–8 Supabase lookups.
 */
export async function resolveTutorSystemContext(userId: string): Promise<TutorSystemContext> {
  const now = Date.now();
  const cached = contextCache.get(userId);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const pending = inFlight.get(userId);
  if (pending) return pending;

  const task = (async (): Promise<TutorSystemContext> => {
    const r1 = await buildR1Me(userId);
    const r1Block = buildAiContext(r1.domain, r1.placement, r1.profile, r1.strategy, r1.profile_detail);
    const policyBlock = await buildLessonPolicyContext(userId, r1);
    const value: TutorSystemContext = { r1Block, policyBlock };

    if (contextCache.size >= MAX_TUTOR_CONTEXT_CACHE) {
      const oldestKey = contextCache.keys().next().value;
      if (oldestKey !== undefined) contextCache.delete(oldestKey);
    }
    contextCache.set(userId, { value, expiresAt: Date.now() + TUTOR_CONTEXT_TTL_MS });
    return value;
  })().finally(() => {
    inFlight.delete(userId);
  });

  inFlight.set(userId, task);
  return task;
}

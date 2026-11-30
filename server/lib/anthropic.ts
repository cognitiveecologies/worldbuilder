import Anthropic from '@anthropic-ai/sdk';

/**
 * The one SDK instance — every Anthropic call in the app goes through this
 * file, so swapping models or adding a retry policy is a one-file change.
 */

export const MODEL = 'claude-opus-5';

let client: Anthropic | null = null;

export function getClient(): Anthropic | null {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  if (!client) client = new Anthropic({ apiKey: key });
  return client;
}

export function hasAi(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

/** Effort levels named for the job rather than the raw setting. */
export const EFFORT = {
  /** A quick, scoped call the user is sitting there waiting on. */
  interactive: 'low',
  /** Genuine cross-world synthesis — the one place spending more thinking
   * actually buys something, so it's worth the extra latency. */
  synthesis: 'high',
} as const;

/**
 * Wraps an AI call so a failure degrades the feature instead of failing the
 * request. Every caller needs a deterministic fallback — the app stays
 * usable with no key, an expired key, or Anthropic being down; it just does
 * less on top of what local embeddings already provide.
 */
export async function attempt<T>(label: string, fn: () => Promise<T>): Promise<T | null> {
  if (!hasAi()) return null;
  try {
    return await fn();
  } catch (err) {
    console.error(`[ai:${label}]`, (err as Error).message);
    return null;
  }
}

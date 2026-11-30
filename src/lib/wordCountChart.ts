import type { WordCountSample } from '../../shared/types.ts';

export interface TotalPoint {
  countedAt: string;
  total: number;
}

/**
 * Merges every tracked doc's independent sample history into one running
 * total over time — a step function, not an interpolation: each point is
 * "the sum of every doc's most-recently-known count as of this moment,"
 * emitted once per sample event across ALL docs (not just one), so a doc
 * sampled once and never again still contributes its last known count to
 * every later point rather than vanishing from the total.
 */
export function computeTotalOverTime(samples: readonly WordCountSample[]): TotalPoint[] {
  const sorted = [...samples].sort((a, b) => a.countedAt.localeCompare(b.countedAt));
  const latestByDoc = new Map<string, number>();
  const points: TotalPoint[] = [];
  for (const sample of sorted) {
    latestByDoc.set(sample.docId, sample.words);
    let total = 0;
    for (const words of latestByDoc.values()) total += words;
    points.push({ countedAt: sample.countedAt, total });
  }
  return points;
}

import { describe, it, expect } from 'vitest';
import { computeTotalOverTime } from './wordCountChart.ts';
import type { WordCountSample } from '../../shared/types.ts';

let counter = 0;
function sample(docId: string, countedAt: string, words: number): WordCountSample {
  counter += 1;
  return { id: `sample-${counter}`, docId, docTitle: null, countedAt, words };
}

describe('computeTotalOverTime', () => {
  it('tracks a single doc directly — total equals that doc\'s own history', () => {
    const points = computeTotalOverTime([
      sample('a', '2026-01-01T00:00:00.000Z', 1000),
      sample('a', '2026-01-08T00:00:00.000Z', 1500),
    ]);
    expect(points.map((p) => p.total)).toEqual([1000, 1500]);
  });

  it('sums two docs as of each sample event, forward-filling the other doc\'s last known count', () => {
    const points = computeTotalOverTime([
      sample('a', '2026-01-01T00:00:00.000Z', 1000),
      sample('b', '2026-01-02T00:00:00.000Z', 500),
      sample('a', '2026-01-03T00:00:00.000Z', 1200),
    ]);
    // a=1000 alone, then a=1000+b=500=1500, then a=1200+b=500(still)=1700
    expect(points.map((p) => p.total)).toEqual([1000, 1500, 1700]);
  });

  it('sorts by time even if samples arrive out of order', () => {
    const points = computeTotalOverTime([
      sample('a', '2026-01-03T00:00:00.000Z', 300),
      sample('a', '2026-01-01T00:00:00.000Z', 100),
      sample('a', '2026-01-02T00:00:00.000Z', 200),
    ]);
    expect(points.map((p) => p.total)).toEqual([100, 200, 300]);
  });

  it('a doc sampled once still contributes to later totals from other docs', () => {
    const points = computeTotalOverTime([
      sample('a', '2026-01-01T00:00:00.000Z', 5000),
      sample('b', '2026-06-01T00:00:00.000Z', 100),
      sample('b', '2026-07-01T00:00:00.000Z', 250),
    ]);
    expect(points.map((p) => p.total)).toEqual([5000, 5100, 5250]);
  });

  it('returns an empty array for no samples', () => {
    expect(computeTotalOverTime([])).toEqual([]);
  });
});

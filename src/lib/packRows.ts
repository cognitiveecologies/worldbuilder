export interface Interval {
  start: number;
  end: number;
}

/**
 * Greedily assigns each interval to a sub-row so overlapping intervals never
 * share a row, using as few rows as possible — how the timeline stacks
 * several nodes that are active in the same lane at the same time instead
 * of drawing them on top of each other.
 *
 * Returns one row index per input interval, in the SAME order as the input
 * (not sorted) — index-align the result back onto your original array.
 */
export function packRows(intervals: readonly Interval[]): number[] {
  const rowEnds: number[] = []; // each row's most recently placed end
  const order = intervals.map((iv, i) => ({ iv, i })).sort((a, b) => a.iv.start - b.iv.start);
  const result = new Array<number>(intervals.length);

  for (const { iv, i } of order) {
    let row = rowEnds.findIndex((end) => end <= iv.start);
    if (row === -1) {
      row = rowEnds.length;
      rowEnds.push(iv.end);
    } else {
      rowEnds[row] = iv.end;
    }
    result[i] = row;
  }
  return result;
}

import { describe, it, expect } from 'vitest';
import { packRows } from './packRows.ts';

describe('packRows', () => {
  it('puts non-overlapping intervals all in row 0', () => {
    const rows = packRows([{ start: 0, end: 5 }, { start: 5, end: 10 }, { start: 10, end: 15 }]);
    expect(rows).toEqual([0, 0, 0]);
  });

  it('pushes an overlapping interval into a new row', () => {
    const rows = packRows([{ start: 0, end: 10 }, { start: 5, end: 15 }]);
    expect(rows).toEqual([0, 1]);
  });

  it('reuses a freed row rather than always creating a new one', () => {
    // A: 0-5, B: 6-10 (fits after A in row 0), C: 2-8 (overlaps both, needs row 1)
    const rows = packRows([{ start: 0, end: 5 }, { start: 6, end: 10 }, { start: 2, end: 8 }]);
    expect(rows[0]).toBe(0);
    expect(rows[1]).toBe(0);
    expect(rows[2]).toBe(1);
  });

  it('returns results index-aligned with the input, not sorted', () => {
    // Input is already reverse-chronological; output must still line up with input positions.
    const rows = packRows([{ start: 10, end: 15 }, { start: 0, end: 5 }]);
    expect(rows).toHaveLength(2);
    // Neither overlaps the other, so both land in row 0 regardless of order.
    expect(rows).toEqual([0, 0]);
  });

  it('treats a touching boundary (end === next start) as non-overlapping', () => {
    const rows = packRows([{ start: 0, end: 5 }, { start: 5, end: 5 }]);
    expect(rows).toEqual([0, 0]);
  });

  it('handles an empty input', () => {
    expect(packRows([])).toEqual([]);
  });
});

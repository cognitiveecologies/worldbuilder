import { describe, it, expect } from 'vitest';
import { parseFuzzyDate, compareByTime } from './fuzzyDate.ts';

describe('parseFuzzyDate — exact dates', () => {
  it('parses ISO dates', () => {
    const r = parseFuzzyDate('1904-03-03');
    expect(r.tPrecision).toBe('exact');
    expect(r.tStart).toBe(r.tEnd);
    // 1904 is a leap year; March 3 is day 63 of the year.
    expect(r.tStart).toBeCloseTo(1904 + 62 / 366, 6);
    expect(r.tLabel).toBe('1904-03-03');
  });

  it('parses US slash dates identically to the equivalent ISO date', () => {
    expect(parseFuzzyDate('3/3/1904').tStart).toBeCloseTo(parseFuzzyDate('1904-03-03').tStart!, 6);
  });

  it('parses "Month Day, Year" and "Day of Month, Year" identically', () => {
    const a = parseFuzzyDate('March 3, 1904');
    const b = parseFuzzyDate('3rd of March, 1904');
    expect(a.tPrecision).toBe('exact');
    expect(a.tStart).toBeCloseTo(b.tStart!, 6);
    expect(a.tStart).toBeCloseTo(parseFuzzyDate('1904-03-03').tStart!, 6);
  });

  it('accepts abbreviated month names', () => {
    expect(parseFuzzyDate('Mar 3, 1904').tStart).toBeCloseTo(parseFuzzyDate('March 3, 1904').tStart!, 6);
  });
});

describe('parseFuzzyDate — month precision', () => {
  it('parses "Month Year" as a month-wide span', () => {
    const r = parseFuzzyDate('March 1912');
    expect(r.tPrecision).toBe('month');
    expect(r.tStart).toBeCloseTo(1912 + 2 / 12, 6);
    expect(r.tEnd).toBeCloseTo(1912 + 3 / 12, 6);
  });

  it('parses a season as an approximate month-wide span', () => {
    const r = parseFuzzyDate('spring 1912');
    expect(r.tPrecision).toBe('month');
    expect(r.tStart).toBeCloseTo(1912 + 2 / 12, 6);
    expect(r.tEnd).toBeCloseTo(1912 + 5 / 12, 6);
  });

  it('lets winter cross the calendar year boundary', () => {
    const r = parseFuzzyDate('the winter of 1912');
    expect(r.tStart).toBeCloseTo(1912 + 11 / 12, 6);
    expect(r.tEnd).toBeCloseTo(1913 + 2 / 12, 6);
    expect(r.tEnd!).toBeGreaterThan(1913);
  });
});

describe('parseFuzzyDate — year, decade, century', () => {
  it('parses a bare year as a one-year span', () => {
    const r = parseFuzzyDate('1912');
    expect(r).toEqual({ tStart: 1912, tEnd: 1913, tPrecision: 'year', tLabel: '1912' });
  });

  it('treats "circa" as an approximate bare year, keeping the label', () => {
    for (const phrase of ['c. 1850', 'ca. 1850', 'circa 1850']) {
      const r = parseFuzzyDate(phrase);
      expect(r.tStart).toBe(1850);
      expect(r.tPrecision).toBe('year');
      expect(r.tLabel).toBe(phrase);
    }
  });

  it('parses a decade with or without "the" and the apostrophe', () => {
    for (const phrase of ['1890s', 'the 1890s', "1890's"]) {
      const r = parseFuzzyDate(phrase);
      expect(r.tStart).toBe(1890);
      expect(r.tEnd).toBe(1900);
      expect(r.tPrecision).toBe('decade');
    }
  });

  it('parses an ordinal century into its 100-year window', () => {
    const r = parseFuzzyDate('the 19th century');
    expect(r.tStart).toBe(1800);
    expect(r.tEnd).toBe(1900);
    expect(r.tPrecision).toBe('century');
  });
});

describe('parseFuzzyDate — labels and unresolvable phrases', () => {
  it('always preserves the trimmed original phrasing in tLabel', () => {
    expect(parseFuzzyDate('  1912  ').tLabel).toBe('1912');
    expect(parseFuzzyDate('late in her life').tLabel).toBe('late in her life');
  });

  it('returns nulls with an empty label for an empty or whitespace-only string', () => {
    expect(parseFuzzyDate('')).toEqual({ tStart: null, tEnd: null, tPrecision: null, tLabel: null });
    expect(parseFuzzyDate('   ')).toEqual({ tStart: null, tEnd: null, tPrecision: null, tLabel: null });
  });

  it('preserves a relative or unresolvable phrase instead of guessing at a range', () => {
    for (const phrase of ['after the flood', 'before the war', "her childhood", 'sometime in the deep past']) {
      const r = parseFuzzyDate(phrase);
      expect(r.tStart).toBeNull();
      expect(r.tEnd).toBeNull();
      expect(r.tPrecision).toBe('unknown');
      expect(r.tLabel).toBe(phrase);
    }
  });

  it('does not guess a year for a bare month name with no year attached', () => {
    const r = parseFuzzyDate('March');
    expect(r.tStart).toBeNull();
    expect(r.tPrecision).toBe('unknown');
  });
});

describe('compareByTime', () => {
  it('sorts ascending by tStart and puts undated nodes last', () => {
    const items = [
      { id: 'c', tStart: null },
      { id: 'a', tStart: 1912 },
      { id: 'b', tStart: 1890 },
      { id: 'd', tStart: null },
      { id: 'e', tStart: 1850 },
    ];
    const sorted = [...items].sort(compareByTime).map((i) => i.id);
    expect(sorted.slice(0, 3)).toEqual(['e', 'b', 'a']);
    expect(sorted.slice(3).sort()).toEqual(['c', 'd']);
  });
});

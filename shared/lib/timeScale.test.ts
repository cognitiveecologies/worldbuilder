import { describe, it, expect } from 'vitest';
import { pickTickUnit, formatTick, generateTicks, yearToDate, worldTimeSpan } from './timeScale.ts';

describe('pickTickUnit', () => {
  it('picks coarser units as pxPerYear shrinks (zoomed way out)', () => {
    expect(pickTickUnit(0.01)).toBe('century');
    expect(pickTickUnit(10)).toBe('decade'); // decade spacing = 10*10=100px; year spacing = 1*10=10px, too cramped
  });

  it('picks finer units as pxPerYear grows (zoomed in)', () => {
    expect(pickTickUnit(100)).toBe('year');
    expect(pickTickUnit(1000)).toBe('month');
    expect(pickTickUnit(50000)).toBe('day');
  });
});

describe('yearToDate', () => {
  it('round-trips a January 1 boundary', () => {
    const d = yearToDate(1912);
    expect(d.getUTCFullYear()).toBe(1912);
    expect(d.getUTCMonth()).toBe(0);
    expect(d.getUTCDate()).toBe(1);
  });

  it('lands mid-year at roughly the right calendar date', () => {
    // July 1 is close to day 182/365 ≈ 0.4986 of the way through a non-leap year.
    const d = yearToDate(1913 + 182 / 365);
    expect(d.getUTCFullYear()).toBe(1913);
    expect(d.getUTCMonth()).toBe(6); // July
  });
});

describe('formatTick', () => {
  it('formats century/decade/year ticks as bare numbers', () => {
    expect(formatTick(1800, 'century')).toBe('1800');
    expect(formatTick(1890, 'decade')).toBe('1890');
    expect(formatTick(1912, 'year')).toBe('1912');
  });

  it('formats month and day ticks as calendar dates', () => {
    expect(formatTick(1912, 'month')).toMatch(/1912/);
    expect(formatTick(1912, 'day')).toMatch(/1912/);
  });
});

describe('generateTicks', () => {
  it('produces evenly spaced ticks at the chosen unit', () => {
    const ticks = generateTicks(1800, 1850, 10); // decade-level spacing at this zoom (see pickTickUnit tests)
    expect(ticks.map((t) => t.year)).toEqual([1800, 1810, 1820, 1830, 1840, 1850]);
  });

  it('returns nothing for a degenerate or empty domain', () => {
    expect(generateTicks(1900, 1900, 10)).toEqual([]);
    expect(generateTicks(1950, 1900, 10)).toEqual([]);
  });

  it('never produces a runaway number of ticks even for a huge domain at fine zoom', () => {
    const ticks = generateTicks(0, 100000, 100); // year-level spacing over 100k years
    expect(ticks.length).toBeLessThanOrEqual(2000);
  });
});

describe('worldTimeSpan', () => {
  it('spans from the earliest tStart to the latest resolved end, with padding', () => {
    const span = worldTimeSpan([
      { tStart: 1912, tEnd: 1913 },
      { tStart: 1847, tEnd: 1848 },
      { tStart: 1949, tEnd: 1950 },
    ]);
    expect(span).not.toBeNull();
    expect(span!.start).toBeLessThan(1847);
    expect(span!.end).toBeGreaterThan(1950);
  });

  it('treats a null tEnd as an instant at tStart', () => {
    const span = worldTimeSpan([{ tStart: 1900, tEnd: null }]);
    expect(span!.start).toBeLessThanOrEqual(1900);
    expect(span!.end).toBeGreaterThanOrEqual(1900);
  });

  it('ignores undated nodes entirely', () => {
    const span = worldTimeSpan([{ tStart: null, tEnd: null }, { tStart: 1900, tEnd: 1901 }]);
    expect(span).not.toBeNull();
  });

  it('returns null when nothing has a date', () => {
    expect(worldTimeSpan([{ tStart: null, tEnd: null }])).toBeNull();
    expect(worldTimeSpan([])).toBeNull();
  });

  it('pads a single-instant span so it has visible width', () => {
    const span = worldTimeSpan([{ tStart: 1900, tEnd: 1900 }]);
    expect(span!.end).toBeGreaterThan(span!.start);
  });
});

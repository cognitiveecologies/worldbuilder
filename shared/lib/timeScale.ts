import { daysInYear } from './fuzzyDate.ts';

/**
 * Turns a fractional-year domain into readable axis ticks for the timeline
 * — the same fractional-year representation fuzzyDate.ts produces, so a
 * node's tStart/tEnd plots directly with no conversion step.
 */
export type TickUnit = 'century' | 'decade' | 'year' | 'month' | 'day';

export interface Tick {
  year: number;
  label: string;
}

const UNIT_YEARS: Record<TickUnit, number> = {
  century: 100,
  decade: 10,
  year: 1,
  month: 1 / 12,
  day: 1 / 365,
};

// Finest to coarsest — pickTickUnit walks this looking for the finest unit
// that still leaves adequate spacing between ticks.
const UNITS_FINE_TO_COARSE: TickUnit[] = ['day', 'month', 'year', 'decade', 'century'];

/**
 * The finest tick unit whose ticks are still at least `minSpacingPx` apart
 * on screen at this zoom level — coarser as you zoom out (centuries),
 * finer as you zoom in (down to days), matching "centuries down to days."
 */
export function pickTickUnit(pxPerYear: number, minSpacingPx = 70): TickUnit {
  for (const unit of UNITS_FINE_TO_COARSE) {
    if (UNIT_YEARS[unit] * pxPerYear >= minSpacingPx) return unit;
  }
  return 'century';
}

/** Fractional year → calendar Date (UTC), the inverse of fuzzyDate.ts's exactDay. */
export function yearToDate(fractionalYear: number): Date {
  const year = Math.floor(fractionalYear);
  const frac = fractionalYear - year;
  const dayOfYear = Math.round(frac * daysInYear(year));
  const date = new Date(Date.UTC(year, 0, 1));
  date.setUTCDate(date.getUTCDate() + dayOfYear);
  return date;
}

export function formatTick(year: number, unit: TickUnit): string {
  if (unit === 'century' || unit === 'decade' || unit === 'year') {
    return String(Math.round(year));
  }
  const date = yearToDate(year);
  if (unit === 'month') {
    return date.toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' });
  }
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

/** Every tick between domainStart and domainEnd (inclusive) at the given zoom level. */
export function generateTicks(domainStart: number, domainEnd: number, pxPerYear: number): Tick[] {
  if (domainEnd <= domainStart || pxPerYear <= 0) return [];
  const unit = pickTickUnit(pxPerYear);
  const step = UNIT_YEARS[unit];
  const ticks: Tick[] = [];
  const first = Math.ceil(domainStart / step) * step;
  // A generous but finite cap — a pathological domain/step combination
  // should never be able to hang the tab computing ticks.
  const maxTicks = 2000;
  for (let y = first, i = 0; y <= domainEnd && i < maxTicks; y += step, i++) {
    ticks.push({ year: y, label: formatTick(y, unit) });
  }
  return ticks;
}

/**
 * The overall dated span across a set of nodes — the timeline's default
 * domain, and the map time scrubber's full range. Null when nothing in the
 * set has a date at all (nothing to build a timeline from).
 */
export function worldTimeSpan(
  nodes: readonly { tStart: number | null; tEnd: number | null }[],
): { start: number; end: number } | null {
  let start: number | null = null;
  let end: number | null = null;
  for (const n of nodes) {
    if (n.tStart === null) continue;
    const nodeEnd = n.tEnd ?? n.tStart;
    if (start === null || n.tStart < start) start = n.tStart;
    if (end === null || nodeEnd > end) end = nodeEnd;
  }
  if (start === null || end === null) return null;
  if (start === end) {
    // A single instant (or every dated node landing on the same point) —
    // pad so the timeline has a visible span to lay out lanes across.
    return { start: start - 5, end: end + 5 };
  }
  const pad = (end - start) * 0.05;
  return { start: start - pad, end: end + pad };
}

import type { TimePrecision } from '../types.ts';

/**
 * Parses phrasing like "the 1890s", "spring 1912", "March 3, 1904", or
 * "after the flood" into a fractional-year span so exact and fuzzy dates
 * sort on one axis. `tLabel` always preserves the original text, even when
 * it parses cleanly — that's what a node page displays, not a re-derived
 * string, so "late in her life" never gets silently rewritten as a range.
 *
 * A phrase this can't resolve to a range (a relative anchor like "after the
 * flood", or free text with no date in it at all) comes back with
 * tStart/tEnd/tPrecision null and tLabel set to the trimmed input. Resolving
 * those against an anchor node is a separate concern (an edge in the UI),
 * not this parser's job.
 */
export interface FuzzyDate {
  tStart: number | null;
  tEnd: number | null;
  tPrecision: TimePrecision | null;
  tLabel: string | null;
}

const EMPTY: FuzzyDate = { tStart: null, tEnd: null, tPrecision: null, tLabel: null };

const MONTHS_FULL = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];
const MONTHS_ABBR = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Returns 1-12, or null if `name` isn't a recognizable month. */
function monthNumber(name: string): number | null {
  const normalized = name.toLowerCase().replace(/\.$/, '');
  const full = MONTHS_FULL.indexOf(normalized);
  if (full !== -1) return full + 1;
  const abbr = MONTHS_ABBR.indexOf(normalized.slice(0, 3));
  return abbr === -1 ? null : abbr + 1;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInYear(year: number): number {
  return isLeapYear(year) ? 366 : 365;
}

/** Fractional year for a specific calendar day, e.g. 1904-03-03 → ~1904.17. */
function exactDay(year: number, month: number, day: number): number {
  const dayOfYear = Math.round(
    (Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / 86_400_000,
  ) + 1;
  return year + (dayOfYear - 1) / daysInYear(year);
}

/** Fractional-year span covering a whole month. */
function monthSpan(year: number, month: number): [number, number] {
  return [year + (month - 1) / 12, year + month / 12];
}

const SEASON_MONTHS: Record<string, [number, number]> = {
  // [startMonth, endMonth] — winter wraps into the following calendar year.
  spring: [3, 5],
  summer: [6, 8],
  fall: [9, 11],
  autumn: [9, 11],
  winter: [12, 2],
};

function seasonSpan(season: string, year: number): [number, number] {
  const [startMonth, endMonth] = SEASON_MONTHS[season];
  const start = year + (startMonth - 1) / 12;
  const end = startMonth > endMonth ? year + 1 + endMonth / 12 : year + endMonth / 12;
  return [start, end];
}

const ORDINAL = /(?:st|nd|rd|th)$/i;

export function parseFuzzyDate(raw: string): FuzzyDate {
  const input = raw.trim();
  if (!input) return EMPTY;

  // ISO date — 1904-03-03
  let m = /^(\d{3,4})-(\d{1,2})-(\d{1,2})$/.exec(input);
  if (m) {
    const [, y, mo, d] = m;
    const t = exactDay(Number(y), Number(mo), Number(d));
    return { tStart: t, tEnd: t, tPrecision: 'exact', tLabel: input };
  }

  // US slash date — 3/3/1904
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{3,4})$/.exec(input);
  if (m) {
    const [, mo, d, y] = m;
    const t = exactDay(Number(y), Number(mo), Number(d));
    return { tStart: t, tEnd: t, tPrecision: 'exact', tLabel: input };
  }

  // "March 3, 1904" / "March 3rd 1904"
  m = /^([A-Za-z]+\.?)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{3,4})$/.exec(input);
  if (m) {
    const [, monthName, d, y] = m;
    const month = monthNumber(monthName);
    if (month) {
      const t = exactDay(Number(y), month, Number(d));
      return { tStart: t, tEnd: t, tPrecision: 'exact', tLabel: input };
    }
  }

  // "3rd of March, 1904" / "3 March 1904"
  m = /^(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([A-Za-z]+\.?),?\s+(\d{3,4})$/.exec(input);
  if (m) {
    const [, d, monthName, y] = m;
    const month = monthNumber(monthName);
    if (month) {
      const t = exactDay(Number(y), month, Number(d));
      return { tStart: t, tEnd: t, tPrecision: 'exact', tLabel: input };
    }
  }

  // "spring 1912" / "the winter of 1912"
  m = /^(?:the\s+)?(spring|summer|fall|autumn|winter)\s+(?:of\s+)?(\d{3,4})$/i.exec(input);
  if (m) {
    const [, season, y] = m;
    const [start, end] = seasonSpan(season.toLowerCase(), Number(y));
    return { tStart: start, tEnd: end, tPrecision: 'month', tLabel: input };
  }

  // "March 1912"
  m = /^([A-Za-z]+\.?)\s+(\d{3,4})$/.exec(input);
  if (m && !ORDINAL.test(m[1])) {
    const month = monthNumber(m[1]);
    const y = Number(m[2]);
    if (month) {
      const [start, end] = monthSpan(y, month);
      return { tStart: start, tEnd: end, tPrecision: 'month', tLabel: input };
    }
  }

  // "the 1890s" / "1890's"
  m = /^(?:the\s+)?(\d{4})['’]?s$/i.exec(input);
  if (m) {
    const start = Number(m[1]);
    return { tStart: start, tEnd: start + 10, tPrecision: 'decade', tLabel: input };
  }

  // "the 19th century"
  m = /^(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)\s+century$/i.exec(input);
  if (m) {
    const century = Number(m[1]);
    const start = (century - 1) * 100;
    return { tStart: start, tEnd: start + 100, tPrecision: 'century', tLabel: input };
  }

  // "c. 1850" / "circa 1850" / "ca. 1850" — treated as a bare year; the
  // approximation lives only in tLabel, since there's no dedicated
  // precision tier for "approximately."
  m = /^(?:c\.?|ca\.?|circa)\s*(\d{3,4})$/i.exec(input);
  if (m) {
    const y = Number(m[1]);
    return { tStart: y, tEnd: y + 1, tPrecision: 'year', tLabel: input };
  }

  // Bare year — "1912"
  m = /^(\d{3,4})$/.exec(input);
  if (m) {
    const y = Number(m[1]);
    return { tStart: y, tEnd: y + 1, tPrecision: 'year', tLabel: input };
  }

  // Everything else — a relative or unresolvable phrase ("after the flood",
  // "late in her life"). Preserve it as a label; no range to sort by yet.
  return { tStart: null, tEnd: null, tPrecision: 'unknown', tLabel: input };
}

/**
 * Sorts by tStart ascending. Undated nodes (tStart === null) sort last —
 * "unknown when" reads more naturally at the end of a timeline than
 * squeezed in at year zero.
 */
export function compareByTime(
  a: { tStart: number | null },
  b: { tStart: number | null },
): number {
  if (a.tStart === null && b.tStart === null) return 0;
  if (a.tStart === null) return 1;
  if (b.tStart === null) return -1;
  return a.tStart - b.tStart;
}

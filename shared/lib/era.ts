import type { Era } from '../types.ts';

/**
 * Era membership is derived from a node's date range, not stored — an era
 * is just a named window on the one main timeline (never a branching
 * alternate), so a node "belongs" to whichever era its dates fall inside.
 * node.eraId exists only as an explicit override, for an undated note you
 * already know belongs to "Cable Days."
 */
export interface TimedNode {
  eraId: string | null;
  tStart: number | null;
  tEnd: number | null;
}

/** Treats an undated end as a single instant at tStart, for overlap math. */
function span(node: TimedNode): [number, number] | null {
  if (node.tStart === null) return null;
  const end = node.tEnd ?? node.tStart;
  // Guard against a malformed range (end before start) rather than
  // reporting overlaps that don't make sense.
  return end >= node.tStart ? [node.tStart, end] : [node.tStart, node.tStart];
}

function overlapAmount(nodeSpan: [number, number], era: Era): number {
  const [nStart, nEnd] = nodeSpan;
  return Math.min(nEnd, era.tEnd) - Math.max(nStart, era.tStart);
}

/**
 * Every era the node's date range overlaps at all, earliest first. This is
 * what NodeFilter's era filter uses — a node matches an era if any part of
 * it falls inside that window, not just its best-fit era. An explicit
 * eraId override always returns exactly that one era (or none, if the id
 * doesn't match any given era — the caller decides how to handle that).
 */
export function erasOverlapping(node: TimedNode, eras: readonly Era[]): Era[] {
  if (node.eraId) {
    const overridden = eras.find((e) => e.id === node.eraId);
    return overridden ? [overridden] : [];
  }
  const nodeSpan = span(node);
  if (!nodeSpan) return [];
  return eras
    .filter((era) => overlapAmount(nodeSpan, era) >= 0)
    .sort((a, b) => a.tStart - b.tStart);
}

/**
 * The single era that best represents this node — greatest overlap,
 * earliest-starting era as the tiebreak. Use this for "which era's color
 * should this node's dot be," where erasOverlapping's full list would be
 * ambiguous. Explicit eraId still wins outright.
 */
export function primaryEra(node: TimedNode, eras: readonly Era[]): Era | null {
  if (node.eraId) return eras.find((e) => e.id === node.eraId) ?? null;
  const nodeSpan = span(node);
  if (!nodeSpan) return null;

  let best: Era | null = null;
  let bestOverlap = -Infinity;
  for (const era of eras) {
    const overlap = overlapAmount(nodeSpan, era);
    if (overlap < 0) continue;
    if (overlap > bestOverlap || (overlap === bestOverlap && best && era.tStart < best.tStart)) {
      best = era;
      bestOverlap = overlap;
    }
  }
  return best;
}

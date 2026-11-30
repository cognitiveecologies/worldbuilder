import type { Edge, Era, NodeFilter, WorldNode } from '../../shared/types.ts';
import { erasOverlapping } from '../../shared/lib/era.ts';

/**
 * Client-side mirror of server/store.ts's listNodes filter, for views that
 * already have a full node list in memory (the board canvas, the graph) and
 * want to dim non-matching nodes rather than round-trip a new query — the
 * same NodeFilter drives both, so "everything touching the Tram Depot"
 * behaves the same way here as it does in the table.
 *
 * One deliberate difference: `q` here is a plain case-insensitive substring
 * match, not the server's tokenized FTS5 AND-match — good enough for
 * highlighting on a canvas, not a replacement for the table's search.
 */
export function nodeMatchesFilter(
  node: WorldNode,
  filter: NodeFilter,
  context: { eras?: Era[]; edges?: Edge[] } = {},
): boolean {
  if (!filter.includeArchived && node.archivedAt) return false;
  if (filter.type && node.type !== filter.type) return false;
  if (filter.tag && !node.tags.includes(filter.tag)) return false;
  if (filter.layerId && node.layerId !== filter.layerId) return false;

  if (filter.eraId) {
    if (!erasOverlapping(node, context.eras ?? []).some((e) => e.id === filter.eraId)) return false;
  }

  if (filter.tFrom !== undefined) {
    if (node.tStart === null) return false;
    if ((node.tEnd ?? node.tStart) < filter.tFrom) return false;
  }
  if (filter.tTo !== undefined) {
    if (node.tStart === null || node.tStart > filter.tTo) return false;
  }

  if (filter.linkedTo) {
    const linked = (context.edges ?? []).some(
      (e) =>
        (e.fromNode === filter.linkedTo && e.toNode === node.id) ||
        (e.toNode === filter.linkedTo && e.fromNode === node.id),
    );
    if (!linked) return false;
  }

  if (filter.q?.trim()) {
    const q = filter.q.trim().toLowerCase();
    if (!node.title.toLowerCase().includes(q) && !node.body.toLowerCase().includes(q)) return false;
  }

  return true;
}

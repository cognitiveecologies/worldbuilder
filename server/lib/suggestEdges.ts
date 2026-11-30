import * as store from '../store.ts';
import { cosine } from './embeddings.ts';
import { TopK } from './topK.ts';
import type { SuggestEdgesResult } from '../../shared/types.ts';

/**
 * Proposes edges between nodes that are semantically close but not already
 * connected — purely local (no Anthropic call, no key required), since it's
 * just brute-force pairwise cosine over what's already embedded. Written as
 * origin:'suggested', confirmed:false rows — ghost edges the board and
 * graph already render dashed and dim (see EdgeLayer.tsx) — nothing is
 * silently added to the world until the author accepts one via the
 * existing PATCH /api/edges/:id {confirmed:true}.
 *
 * Calibrated against this project's own seeded data: 0.6 reliably separates
 * "these two are actually about the same thing" from merely-similar-topic
 * noise (empirically checked against real cosine scores across the seed set
 * — see the phase's task history for the actual numbers).
 */
const SIMILARITY_THRESHOLD = 0.6;

/** A hard cap per run — proposing everything above threshold on a big,
 * richly-connected world could dump dozens of ghost edges on the graph at
 * once. One run, review, run again if you want more is a gentler flow. */
const MAX_SUGGESTIONS_PER_RUN = 20;

const REL_LABEL = 'echoes'; // non-directed, already in REL_SUGGESTIONS — the honest label for "these resonate" without claiming to know a specific causal/hierarchical relationship.

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function suggestEdges(): SuggestEdgesResult {
  const records = store.listEmbeddedNodes();
  const connected = new Set(store.listEdges().map((e) => pairKey(e.fromNode, e.toNode)));

  const top = new TopK<{ a: string; b: string }>(MAX_SUGGESTIONS_PER_RUN);
  let consideredPairs = 0;

  for (let i = 0; i < records.length; i++) {
    for (let j = i + 1; j < records.length; j++) {
      const a = records[i];
      const b = records[j];
      if (connected.has(pairKey(a.nodeId, b.nodeId))) continue;
      consideredPairs += 1;
      const score = cosine(a.vector, b.vector);
      if (score >= SIMILARITY_THRESHOLD) top.consider({ a: a.nodeId, b: b.nodeId }, score);
    }
  }

  let suggested = 0;
  for (const { item, score } of top.results()) {
    store.createEdge({
      fromNode: item.a,
      toNode: item.b,
      rel: REL_LABEL,
      weight: score,
      origin: 'suggested',
      confirmed: false,
    });
    suggested += 1;
  }

  return { suggested, consideredPairs };
}

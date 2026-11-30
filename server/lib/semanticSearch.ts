import * as store from '../store.ts';
import { cosine, embedQuery } from './embeddings.ts';
import { TopK } from './topK.ts';
import type { WorldNode } from '../../shared/types.ts';

export interface SemanticHit {
  node: WorldNode;
  score: number;
}

/**
 * Embeds the query and brute-force-ranks it against every node's stored
 * vector. A floor (`minScore`) rather than always padding out to `limit` —
 * below it, hits are noise, and three good results beat twelve where nine
 * are unrelated.
 */
export async function semanticSearch(
  query: string,
  options: { limit?: number; minScore?: number } = {},
): Promise<SemanticHit[]> {
  const limit = options.limit ?? 12;
  const minScore = options.minScore ?? 0.4;

  const queryVector = await embedQuery(query);
  const records = store.listEmbeddedNodes();

  const top = new TopK<string>(limit);
  for (const record of records) {
    const score = cosine(queryVector, record.vector);
    if (score >= minScore) top.consider(record.nodeId, score);
  }

  return top
    .results()
    .map(({ item: nodeId, score }) => ({ node: store.getNode(nodeId), score }))
    .filter((hit): hit is SemanticHit => hit.node !== null);
}

import { EMBEDDING_MODEL, embedNodeText } from './embeddings.ts';
import * as store from '../store.ts';
import type { WorldNode } from '../../shared/types.ts';

/**
 * The text a node contributes to its own embedding — title, body, and tags
 * (tags carry real signal: "#tram-depot" on a note that never says the
 * words is exactly the kind of thing semantic search exists to surface).
 */
function nodeEmbeddingText(node: WorldNode): string {
  const parts = [node.title, node.body, node.tags.map((t) => `#${t}`).join(' ')].filter((s) => s.trim());
  return parts.join('\n\n');
}

/**
 * Fire-and-forget from a route after create/update — never awaited by the
 * request, so a slow or failing embed never holds up saving a node. Errors
 * are logged, not thrown; a node missing its embedding just doesn't surface
 * in semantic search or suggested edges until the next successful save.
 */
export async function embedAndStoreNode(node: WorldNode): Promise<void> {
  const text = nodeEmbeddingText(node);
  if (!text.trim()) return;
  try {
    const vector = await embedNodeText(text);
    store.upsertEmbedding(node.id, vector, EMBEDDING_MODEL);
  } catch (err) {
    console.error(`[embeddings] failed to embed node ${node.id}:`, (err as Error).message);
  }
}

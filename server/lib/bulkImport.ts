import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { EFFORT, MODEL, attempt, getClient } from './anthropic.ts';
import { cosine, embedNodeText } from './embeddings.ts';
import { TopK } from './topK.ts';
import * as store from '../store.ts';
import { NODE_TYPE_META, NODE_TYPES, type BulkImportCandidate, type BulkImportResult, type WorldNode } from '../../shared/types.ts';

/**
 * "Paste a big list of stuff and it sorts itself" — one claude-opus-5 call
 * splits a pasted blob into discrete items and classifies each into the
 * app's own NodeType vocabulary, grounded in NODE_TYPE_META's own
 * descriptions so the prompt can't drift out of sync with what each type
 * means elsewhere in the app.
 *
 * Nothing here writes to the database. Duplicate/parent detection below is
 * purely local embedding similarity (same approach as suggestEdges.ts) —
 * no second AI call needed, since it's just "does this candidate's text
 * look like an existing node's text." Every candidate is reviewed and
 * created through the ordinary POST /api/nodes (and, for a thought's parent
 * link, POST /api/edges) from the client, same as any other node.
 */

// Matches suggestEdges' calibrated "these are actually the same thing" floor.
const DUPLICATE_FLOOR = 0.6;
// A looser bar for "plausibly about this" — matches semanticSearch's default floor.
const PARENT_FLOOR = 0.4;
const MAX_PARENT_SUGGESTIONS = 5;

const itemSchema = z.object({
  type: z.enum(NODE_TYPES),
  title: z.string().min(1).max(200).describe('A short, specific title — never a generic label like "Note 1".'),
  body: z
    .string()
    .describe(
      "The item's content, lightly cleaned up for grammar and punctuation. Never add facts, " +
        'names, or details that were not present in the pasted text.',
    ),
});

const bulkImportSchema = z.object({ items: z.array(itemSchema) });

function typeGuide(): string {
  return NODE_TYPES.map((t) => `- ${t}: ${NODE_TYPE_META[t].description}`).join('\n');
}

const SYSTEM_PROMPT = `You are helping sort a pasted block of scattered notes for a work of
worldbuilding fiction into the app's own note types. The author has pasted a mix of loose
thoughts, character notes, event ideas, place descriptions, and worldbuilding concepts — planning
that used to be scattered across notebooks, docs, and Pinterest boards with no way to see how any
of it connects.

Split the pasted text into separate, self-contained items — a paragraph, a bullet point, or even a
single sentence can each be their own item if they describe genuinely different things. Do not
merge unrelated ideas into one item, and do not split a single coherent idea into fragments.

Classify every item into exactly one of these types:
${typeGuide()}

When an item is genuinely ambiguous, or is just a stray reaction or open question rather than a
fully formed character, place, event, or concept, prefer 'thought' — it is the deliberately
provisional bucket, one order below the others, for material that has not been promoted into
something more definite yet.

Give each item a short, specific title and a body that preserves the actual content, lightly
cleaned up for grammar and punctuation. Never invent names, facts, or details that were not present
in the pasted text — the author needs to know what they actually wrote down, not read back
something that sounds plausible but isn't theirs.`;

export async function bulkClassify(text: string): Promise<BulkImportResult | null> {
  return attempt('bulk-classify', async () => {
    const client = getClient()!;
    const message = await client.messages.parse({
      model: MODEL,
      max_tokens: 8000,
      system: SYSTEM_PROMPT,
      thinking: { type: 'adaptive' },
      output_config: { effort: EFFORT.synthesis, format: zodOutputFormat(bulkImportSchema) },
      messages: [{ role: 'user', content: text }],
    });

    const parsed = message.parsed_output;
    if (!parsed) return null;

    // Hydrated once up front and reused for every candidate below, rather
    // than a getNode() call per (candidate, embedded-node) pair.
    const embeddedNodes = store
      .listEmbeddedNodes()
      .map((r) => ({ vector: r.vector, node: store.getNode(r.nodeId) }))
      .filter((r): r is { vector: Float32Array; node: WorldNode } => r.node !== null);

    const candidates: BulkImportCandidate[] = [];
    for (const item of parsed.items) {
      const vector = await embedNodeText(`${item.title}\n\n${item.body}`);

      let possibleDuplicate: BulkImportCandidate['possibleDuplicate'] = null;
      let bestDupScore = DUPLICATE_FLOOR;
      const parents = new TopK<WorldNode>(MAX_PARENT_SUGGESTIONS);

      for (const { vector: nodeVector, node } of embeddedNodes) {
        const score = cosine(vector, nodeVector);
        if (score > bestDupScore) {
          possibleDuplicate = { nodeId: node.id, title: node.title, type: node.type, score };
          bestDupScore = score;
        }
        // A thought's parent is one of the higher-order types — an existing
        // thought is never a plausible parent for a new one.
        if (item.type === 'thought' && node.type !== 'thought' && score >= PARENT_FLOOR) {
          parents.consider(node, score);
        }
      }

      candidates.push({
        type: item.type,
        title: item.title,
        body: item.body,
        suggestedParents: parents.results().map(({ item: node }) => ({ nodeId: node.id, title: node.title, type: node.type })),
        possibleDuplicate,
      });
    }

    return { candidates };
  });
}

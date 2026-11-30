import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { EFFORT, MODEL, attempt, getClient } from './anthropic.ts';
import { semanticSearch } from './semanticSearch.ts';
import type { AskResult, WorldNode } from '../../shared/types.ts';

/**
 * "Ask the world": retrieves the most relevant notes for a free-text
 * question, then asks claude-opus-5 to synthesize an answer grounded in
 * only that material — every claim traceable back to a real node.
 *
 * Citations are resolved server-side by INDEX into the numbered candidate
 * list, not by asking the model to echo a node's id back exactly (which it
 * could get subtly wrong). An out-of-range index is simply dropped, so a
 * citation the client renders is always a real node — never a hallucinated
 * one presented as if it were.
 */

const askSchema = z.object({
  answer: z
    .string()
    .describe(
      'The answer, in prose. Cite every claim inline with the bracketed candidate index it came ' +
        'from, e.g. "the flood took everyone\'s names first [3]." Cite a candidate only when you ' +
        'actually drew from it.',
    ),
});

const SYSTEM_PROMPT = `You are answering a question about a fictional world's planning notes, as
a worldbuilding assistant helping the author see how their own material connects,
not a general chatbot and not a co-writer inventing new material.

You'll get a numbered list of candidate notes (characters, events, places, concepts, narrative
strands), already ranked by relevance to the question. Answer ONLY from what's actually in that
material. If the notes don't contain enough to answer, say so plainly rather than inventing
worldbuilding that isn't there — the author needs to know what they haven't written yet, not read
something they never wrote presented back as if they had.

Cite every substantive claim inline with the candidate's bracketed index, e.g. "[2]". Do not cite
a candidate you didn't actually draw from just because it was in the list.`;

function candidateBlock(node: WorldNode, index: number): string {
  const body = node.body.trim() || '(no body text)';
  return `[${index}] (${node.type}) ${node.title}\n${body}`;
}

export async function askWorld(question: string): Promise<AskResult | null> {
  return attempt('ask', async () => {
    const client = getClient()!;
    // Lower floor than the standalone semantic-search UI — synthesis benefits
    // from a bit of loosely-related context the model can rule in or out,
    // where a search box showing the same loose match would just look wrong.
    const hits = await semanticSearch(question, { limit: 12, minScore: 0.25 });

    if (hits.length === 0) {
      return { answer: "Nothing in the world seems related to that yet — there may not be enough written down.", citedNodes: [], consideredNodes: [] };
    }

    const message = await client.messages.parse({
      model: MODEL,
      max_tokens: 2000,
      system: SYSTEM_PROMPT,
      thinking: { type: 'adaptive' },
      output_config: { effort: EFFORT.synthesis, format: zodOutputFormat(askSchema) },
      messages: [
        {
          role: 'user',
          content: `Question: ${question}\n\nCandidates:\n\n${hits.map((h, i) => candidateBlock(h.node, i)).join('\n\n---\n\n')}`,
        },
      ],
    });

    const parsed = message.parsed_output;
    if (!parsed) return null;

    const consideredNodes = hits.map((h) => h.node);
    const citedIndices = [...parsed.answer.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]));
    const citedNodes: WorldNode[] = [];
    for (const idx of citedIndices) {
      const node = consideredNodes[idx];
      if (node && !citedNodes.some((n) => n.id === node.id)) citedNodes.push(node);
    }

    return { answer: parsed.answer, citedNodes, consideredNodes };
  });
}

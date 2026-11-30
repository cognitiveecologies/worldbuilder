import { Router } from 'express';
import { z } from 'zod';
import { hasAi } from '../lib/anthropic.ts';
import { askWorld } from '../lib/askWorld.ts';
import { bulkClassify } from '../lib/bulkImport.ts';
import { suggestEdges } from '../lib/suggestEdges.ts';

export const aiRouter = Router();

// No API key needed — purely local embedding similarity.
aiRouter.post('/suggest-edges', (_req, res) => {
  res.json(suggestEdges());
});

const askSchema = z.object({ question: z.string().min(1).max(1000) });

aiRouter.post('/ask', async (req, res, next) => {
  if (!hasAi()) {
    res.status(400).json({ error: 'ANTHROPIC_API_KEY is not set — see .env.example. Semantic search still works without it.' });
    return;
  }
  const parsed = askSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid question', issues: parsed.error.issues }); return; }

  try {
    const result = await askWorld(parsed.data.question);
    if (!result) { res.status(502).json({ error: 'Claude did not return an answer — try again.' }); return; }
    res.json(result);
  } catch (err) {
    next(err);
  }
});

const bulkClassifySchema = z.object({ text: z.string().min(1).max(50000) });

aiRouter.post('/bulk-classify', async (req, res, next) => {
  if (!hasAi()) {
    res.status(400).json({ error: 'ANTHROPIC_API_KEY is not set — see .env.example.' });
    return;
  }
  const parsed = bulkClassifySchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid text', issues: parsed.error.issues }); return; }

  try {
    const result = await bulkClassify(parsed.data.text);
    if (!result) { res.status(502).json({ error: 'Claude did not return a classification — try again.' }); return; }
    res.json(result);
  } catch (err) {
    next(err);
  }
});

import { Router } from 'express';
import { z } from 'zod';
import { semanticSearch } from '../lib/semanticSearch.ts';

export const searchRouter = Router();

// A distinct path from GET /api/nodes?q=, deliberately — that's tokenized
// FTS5 substring/prefix matching on title+body (see routes/nodes.ts), a
// completely different retrieval mechanism from ranking by embedding
// similarity. Keeping them separate means neither has to pretend to be the
// other.
const searchSchema = z.object({
  q: z.string().min(1).max(500),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

searchRouter.get('/semantic', async (req, res, next) => {
  const parsed = searchSchema.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid search', issues: parsed.error.issues }); return; }
  try {
    const hits = await semanticSearch(parsed.data.q, { limit: parsed.data.limit ?? 12 });
    res.json(hits);
  } catch (err) {
    next(err);
  }
});

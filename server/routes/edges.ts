import { Router } from 'express';
import { z } from 'zod';
import * as store from '../store.ts';

export const edgesRouter = Router();

const createSchema = z.object({
  fromNode: z.string(),
  toNode: z.string(),
  rel: z.string().min(1),
  weight: z.number().optional(),
  note: z.string().nullable().optional(),
  origin: z.enum(['human', 'suggested']).optional(),
  confirmed: z.boolean().optional(),
});

const updateSchema = z.object({
  rel: z.string().min(1).optional(),
  weight: z.number().optional(),
  note: z.string().nullable().optional(),
  confirmed: z.boolean().optional(),
});

const listQuerySchema = z.object({
  confirmed: z.union([z.literal('true'), z.literal('false')]).optional(),
});

// The graph view's data source — every edge in the world. It cross-references
// this against whichever nodes GET /api/nodes currently returns, rather than
// this endpoint taking its own parallel set of node filters.
edgesRouter.get('/', (req, res) => {
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid query', issues: parsed.error.issues }); return; }
  const confirmed = parsed.data.confirmed === undefined ? undefined : parsed.data.confirmed === 'true';
  res.json(store.listEdges({ confirmed }));
});

edgesRouter.post('/', (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid edge', issues: parsed.error.issues }); return; }
  if (!store.getNode(parsed.data.fromNode)) { res.status(404).json({ error: 'fromNode not found' }); return; }
  if (!store.getNode(parsed.data.toNode)) { res.status(404).json({ error: 'toNode not found' }); return; }
  res.status(201).json(store.createEdge(parsed.data));
});

edgesRouter.patch('/:id', (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid edge update', issues: parsed.error.issues }); return; }
  const edge = store.updateEdge(req.params.id, parsed.data);
  if (!edge) { res.status(404).json({ error: 'Edge not found' }); return; }
  res.json(edge);
});

edgesRouter.delete('/:id', (req, res) => {
  if (!store.deleteEdge(req.params.id)) { res.status(404).json({ error: 'Edge not found' }); return; }
  res.status(204).end();
});

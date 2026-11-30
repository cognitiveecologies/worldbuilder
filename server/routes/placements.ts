import { Router } from 'express';
import { z } from 'zod';
import * as store from '../store.ts';

export const placementsRouter = Router();

const createSchema = z.object({
  boardId: z.string(),
  nodeId: z.string(),
  x: z.number(),
  y: z.number(),
  w: z.number().optional(),
  h: z.number().optional(),
  z: z.number().int().optional(),
});

const updateSchema = z.object({
  x: z.number().optional(),
  y: z.number().optional(),
  w: z.number().optional(),
  h: z.number().optional(),
  z: z.number().int().optional(),
});

placementsRouter.post('/', (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid placement', issues: parsed.error.issues }); return; }
  if (!store.getBoard(parsed.data.boardId)) { res.status(404).json({ error: 'Board not found' }); return; }
  if (!store.getNode(parsed.data.nodeId)) { res.status(404).json({ error: 'Node not found' }); return; }
  try {
    res.status(201).json(store.createPlacement(parsed.data));
  } catch (err) {
    // UNIQUE(board_id, node_id) — the node is already placed on this board.
    if ((err as Error).message.includes('UNIQUE constraint failed')) {
      res.status(409).json({ error: 'This node is already placed on this board' });
      return;
    }
    throw err;
  }
});

placementsRouter.patch('/:id', (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid placement update', issues: parsed.error.issues }); return; }
  const placement = store.updatePlacement(req.params.id, parsed.data);
  if (!placement) { res.status(404).json({ error: 'Placement not found' }); return; }
  res.json(placement);
});

placementsRouter.delete('/:id', (req, res) => {
  if (!store.deletePlacement(req.params.id)) { res.status(404).json({ error: 'Placement not found' }); return; }
  res.status(204).end();
});

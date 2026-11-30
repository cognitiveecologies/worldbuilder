import { Router } from 'express';
import { z } from 'zod';
import * as store from '../store.ts';

export const boardsRouter = Router();

const createSchema = z.object({ name: z.string().min(1) });
const updateSchema = z.object({ name: z.string().min(1).optional() });

boardsRouter.get('/', (_req, res) => {
  res.json(store.listBoards());
});

// Returns the full render payload (board + placed nodes + edges among
// them), not the bare board row — every caller needs the detail, and a
// bare-board endpoint would just be dead weight.
boardsRouter.get('/:id', (req, res) => {
  const detail = store.getBoardDetail(req.params.id);
  if (!detail) { res.status(404).json({ error: 'Board not found' }); return; }
  res.json(detail);
});

boardsRouter.post('/', (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid board', issues: parsed.error.issues }); return; }
  res.status(201).json(store.createBoard(parsed.data));
});

boardsRouter.patch('/:id', (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid board update', issues: parsed.error.issues }); return; }
  const board = store.updateBoard(req.params.id, parsed.data);
  if (!board) { res.status(404).json({ error: 'Board not found' }); return; }
  res.json(board);
});

boardsRouter.delete('/:id', (req, res) => {
  if (!store.deleteBoard(req.params.id)) { res.status(404).json({ error: 'Board not found' }); return; }
  res.status(204).end();
});

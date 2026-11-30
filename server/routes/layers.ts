import { Router } from 'express';
import { z } from 'zod';
import * as store from '../store.ts';

export const layersRouter = Router();

const createSchema = z.object({
  name: z.string().min(1),
  parentId: z.string().nullable().optional(),
  color: z.string().nullable().optional(),
});

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  parentId: z.string().nullable().optional(),
  color: z.string().nullable().optional(),
});

layersRouter.get('/', (_req, res) => {
  res.json(store.listLayers());
});

layersRouter.post('/', (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid layer', issues: parsed.error.issues }); return; }
  res.status(201).json(store.createLayer(parsed.data));
});

layersRouter.patch('/:id', (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid layer update', issues: parsed.error.issues }); return; }
  const layer = store.updateLayer(req.params.id, parsed.data);
  if (!layer) { res.status(404).json({ error: 'Layer not found' }); return; }
  res.json(layer);
});

layersRouter.delete('/:id', (req, res) => {
  if (!store.deleteLayer(req.params.id)) { res.status(404).json({ error: 'Layer not found' }); return; }
  res.status(204).end();
});

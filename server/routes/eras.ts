import { Router } from 'express';
import { z } from 'zod';
import * as store from '../store.ts';

export const erasRouter = Router();

const createSchema = z
  .object({
    name: z.string().min(1),
    tStart: z.number(),
    tEnd: z.number(),
    color: z.string().nullable().optional(),
  })
  .refine((v) => v.tEnd > v.tStart, { message: 'tEnd must be after tStart', path: ['tEnd'] });

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  tStart: z.number().optional(),
  tEnd: z.number().optional(),
  color: z.string().nullable().optional(),
});

erasRouter.get('/', (_req, res) => {
  res.json(store.listEras());
});

erasRouter.post('/', (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid era', issues: parsed.error.issues }); return; }
  res.status(201).json(store.createEra(parsed.data));
});

erasRouter.patch('/:id', (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid era update', issues: parsed.error.issues }); return; }
  const era = store.updateEra(req.params.id, parsed.data);
  if (!era) { res.status(404).json({ error: 'Era not found' }); return; }
  res.json(era);
});

erasRouter.delete('/:id', (req, res) => {
  if (!store.deleteEra(req.params.id)) { res.status(404).json({ error: 'Era not found' }); return; }
  res.status(204).end();
});

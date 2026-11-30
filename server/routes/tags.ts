import { Router } from 'express';
import { z } from 'zod';
import * as store from '../store.ts';

export const tagsRouter = Router();

const createSchema = z.object({ name: z.string().min(1), color: z.string().nullable().optional() });
const updateSchema = z.object({ name: z.string().min(1).optional(), color: z.string().nullable().optional() });

tagsRouter.get('/', (_req, res) => {
  res.json(store.listTags());
});

tagsRouter.post('/', (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid tag', issues: parsed.error.issues }); return; }
  res.status(201).json(store.createTag(parsed.data));
});

tagsRouter.patch('/:id', (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid tag update', issues: parsed.error.issues }); return; }
  const tag = store.updateTag(req.params.id, parsed.data);
  if (!tag) { res.status(404).json({ error: 'Tag not found' }); return; }
  res.json(tag);
});

tagsRouter.delete('/:id', (req, res) => {
  if (!store.deleteTag(req.params.id)) { res.status(404).json({ error: 'Tag not found' }); return; }
  res.status(204).end();
});

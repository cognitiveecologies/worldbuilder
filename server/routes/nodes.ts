import { Router } from 'express';
import { z } from 'zod';
import * as store from '../store.ts';
import { embedAndStoreNode } from '../lib/nodeEmbeddings.ts';
import { NODE_TYPES } from '../../shared/types.ts';

export const nodesRouter = Router();

const TIME_PRECISIONS = ['exact', 'month', 'year', 'decade', 'century', 'unknown'] as const;

const placementSchema = z.object({
  boardId: z.string(),
  x: z.number(),
  y: z.number(),
  w: z.number().optional(),
  h: z.number().optional(),
});

const createSchema = z.object({
  type: z.enum(NODE_TYPES),
  title: z.string().min(1),
  body: z.string().optional(),
  layerId: z.string().nullable().optional(),
  eraId: z.string().nullable().optional(),
  tStart: z.number().nullable().optional(),
  tEnd: z.number().nullable().optional(),
  tPrecision: z.enum(TIME_PRECISIONS).nullable().optional(),
  tLabel: z.string().nullable().optional(),
  placeId: z.string().nullable().optional(),
  lat: z.number().nullable().optional(),
  lng: z.number().nullable().optional(),
  color: z.string().nullable().optional(),
  pinned: z.boolean().optional(),
  tags: z.array(z.string()).optional(),
  placement: placementSchema.optional(),
});

const updateSchema = z.object({
  title: z.string().min(1).optional(),
  body: z.string().optional(),
  layerId: z.string().nullable().optional(),
  eraId: z.string().nullable().optional(),
  tStart: z.number().nullable().optional(),
  tEnd: z.number().nullable().optional(),
  tPrecision: z.enum(TIME_PRECISIONS).nullable().optional(),
  tLabel: z.string().nullable().optional(),
  placeId: z.string().nullable().optional(),
  lat: z.number().nullable().optional(),
  lng: z.number().nullable().optional(),
  color: z.string().nullable().optional(),
  pinned: z.boolean().optional(),
  tags: z.array(z.string()).optional(),
  archived: z.boolean().optional(),
});

// Query params arrive as strings — z.coerce for numbers, and an explicit
// 'true'/'false' literal check for the boolean rather than z.coerce.boolean(),
// which treats any non-empty string (including the literal string "false")
// as true.
const listQuerySchema = z.object({
  type: z.enum(NODE_TYPES).optional(),
  tag: z.string().optional(),
  layerId: z.string().optional(),
  eraId: z.string().optional(),
  tFrom: z.coerce.number().optional(),
  tTo: z.coerce.number().optional(),
  linkedTo: z.string().optional(),
  q: z.string().min(1).max(500).optional(),
  includeArchived: z.union([z.literal('true'), z.literal('false')]).optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
});

const attachImageSchema = z.object({
  imageId: z.string(),
  sort: z.number().int().optional(),
});

const reorderImagesSchema = z.object({
  imageIds: z.array(z.string()),
});

nodesRouter.get('/', (req, res) => {
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid query', issues: parsed.error.issues }); return; }
  const { includeArchived, ...rest } = parsed.data;
  res.json(store.listNodes({ ...rest, includeArchived: includeArchived === 'true' }));
});

nodesRouter.get('/:id', (req, res) => {
  const node = store.getNode(req.params.id);
  if (!node) { res.status(404).json({ error: 'Node not found' }); return; }
  res.json(node);
});

nodesRouter.get('/:id/appearances', (req, res) => {
  const result = store.getNodeAppearances(req.params.id);
  if (!result) { res.status(404).json({ error: 'Node not found' }); return; }
  res.json(result);
});

nodesRouter.get('/:id/backlinks', (req, res) => {
  if (!store.getNode(req.params.id)) { res.status(404).json({ error: 'Node not found' }); return; }
  res.json(store.getNodeBacklinks(req.params.id));
});

nodesRouter.post('/', (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid node', issues: parsed.error.issues }); return; }
  const node = store.createNode(parsed.data);
  void embedAndStoreNode(node);
  res.status(201).json(node);
});

nodesRouter.patch('/:id', (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid node update', issues: parsed.error.issues }); return; }
  const node = store.updateNode(req.params.id, parsed.data);
  if (!node) { res.status(404).json({ error: 'Node not found' }); return; }
  // Fire-and-forget — re-embedding on every field edit (including a pure
  // position/pin toggle) is wasteful, but title/body changes are exactly
  // what needs to be caught, and there's no cheap way to tell which changed
  // from here without duplicating updateNode's diffing logic.
  void embedAndStoreNode(node);
  res.json(node);
});

nodesRouter.delete('/:id', (req, res) => {
  if (!store.deleteNode(req.params.id)) { res.status(404).json({ error: 'Node not found' }); return; }
  res.status(204).end();
});

nodesRouter.post('/:id/images', (req, res) => {
  const parsed = attachImageSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid image attachment', issues: parsed.error.issues }); return; }
  if (!store.getNode(req.params.id)) { res.status(404).json({ error: 'Node not found' }); return; }
  if (!store.getImage(parsed.data.imageId)) { res.status(404).json({ error: 'Image not found' }); return; }
  store.attachImageToNode(req.params.id, parsed.data.imageId, parsed.data.sort);
  res.status(204).end();
});

nodesRouter.delete('/:id/images/:imageId', (req, res) => {
  if (!store.detachImageFromNode(req.params.id, req.params.imageId)) {
    res.status(404).json({ error: 'That image is not attached to this node' });
    return;
  }
  res.status(204).end();
});

nodesRouter.put('/:id/images/order', (req, res) => {
  const parsed = reorderImagesSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid reorder', issues: parsed.error.issues }); return; }
  if (!store.getNode(req.params.id)) { res.status(404).json({ error: 'Node not found' }); return; }
  store.reorderNodeImages(req.params.id, parsed.data.imageIds);
  res.status(204).end();
});

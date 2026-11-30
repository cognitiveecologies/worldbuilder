import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import * as store from '../store.ts';
import { saveImage } from '../lib/imageStorage.ts';

export const imagesRouter = Router();

// Memory storage — files are small (worldbuilding reference images, not
// video) and saveImage() needs the whole buffer anyway to hash it before
// deciding where (or whether) to write it to disk.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

// Manual/seed creation only — Pinterest sync, drag-and-drop upload, and the
// watched-folder importer all call lib/imageStorage.ts's saveImage() from
// their own ingest code paths instead, since they also have to write the
// file to data/images/ first (and dedupe by hash before ever reaching SQL).
const createSchema = z.object({
  path: z.string().min(1),
  hash: z.string().min(1),
  source: z.enum(['pinterest', 'upload', 'ai']),
  sourceUrl: z.string().nullable().optional(),
  pinterestPinId: z.string().nullable().optional(),
  boardName: z.string().nullable().optional(),
  w: z.number().int().nullable().optional(),
  h: z.number().int().nullable().optional(),
});

const listQuerySchema = z.object({
  source: z.enum(['pinterest', 'upload', 'ai']).optional(),
});

imagesRouter.get('/', (req, res) => {
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid query', issues: parsed.error.issues }); return; }
  res.json(store.listImages(parsed.data));
});

imagesRouter.get('/:id', (req, res) => {
  const image = store.getImage(req.params.id);
  if (!image) { res.status(404).json({ error: 'Image not found' }); return; }
  res.json(image);
});

imagesRouter.post('/', (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid image', issues: parsed.error.issues }); return; }
  res.status(201).json(store.createImage(parsed.data));
});

imagesRouter.post('/upload', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) { res.status(400).json({ error: 'No file uploaded (expected multipart field "file")' }); return; }
    const nodeId = typeof req.body.nodeId === 'string' && req.body.nodeId ? req.body.nodeId : undefined;
    if (nodeId && !store.getNode(nodeId)) { res.status(404).json({ error: 'Node not found' }); return; }

    const image = await saveImage({ buffer: req.file.buffer, source: 'upload' });
    if (nodeId) store.attachImageToNode(nodeId, image.id);
    res.status(201).json(image);
  } catch (err) {
    next(err);
  }
});

imagesRouter.delete('/:id', (req, res) => {
  if (!store.deleteImage(req.params.id)) { res.status(404).json({ error: 'Image not found' }); return; }
  res.status(204).end();
});

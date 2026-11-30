import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import { z } from 'zod';
import * as google from '../lib/google.ts';
import * as googleDocs from '../lib/googleDocs.ts';
import * as store from '../store.ts';
import { NODE_TYPES } from '../../shared/types.ts';
import type { TrackedDocWithCount } from '../../shared/types.ts';

export const googleRouter = Router();

const HERE = dirname(fileURLToPath(import.meta.url));
const DIST = resolve(HERE, '..', '..', 'dist');

/** Same dev/prod split as routes/pinterest.ts — see the comment there. */
function clientOrigin(): string {
  return existsSync(DIST) ? '' : `http://localhost:${process.env.PORT ?? 5473}`;
}

googleRouter.get('/status', (_req, res) => {
  if (!google.isConfigured()) { res.json({ connected: false, email: null, configured: false }); return; }
  res.json({ connected: google.isConnected(), email: google.isConnected() ? google.storedEmail() : null, configured: true });
});

googleRouter.get('/auth', (_req, res) => {
  if (!google.isConfigured()) {
    res.status(400).json({ error: 'Google is not configured — set GOOGLE_CLIENT_ID/SECRET in .env.' });
    return;
  }
  res.redirect(google.buildAuthorizeUrl());
});

const callbackQuerySchema = z.object({
  code: z.string().optional(),
  state: z.string().optional(),
  error: z.string().optional(),
});

googleRouter.get('/callback', async (req, res) => {
  const parsed = callbackQuerySchema.safeParse(req.query);
  const origin = clientOrigin();
  if (!parsed.success || parsed.data.error || !parsed.data.code) {
    res.redirect(`${origin}/progress?google=error`);
    return;
  }
  if (!google.verifyState(parsed.data.state)) {
    res.redirect(`${origin}/progress?google=state_mismatch`);
    return;
  }
  try {
    await google.exchangeCodeForToken(parsed.data.code);
    res.redirect(`${origin}/progress?google=connected`);
  } catch (err) {
    console.error('[google callback]', err);
    res.redirect(`${origin}/progress?google=error`);
  }
});

googleRouter.post('/disconnect', (_req, res) => {
  google.disconnect();
  res.status(204).end();
});

googleRouter.get('/docs', (_req, res) => {
  const tracked = googleDocs.listTrackedDocs();
  const latestByDoc = new Map(store.latestWcSamplePerDoc().map((s) => [s.docId, s]));
  const result: TrackedDocWithCount[] = tracked.map((doc) => {
    const sample = latestByDoc.get(doc.id);
    return { ...doc, words: sample?.words ?? null, countedAt: sample?.countedAt ?? null };
  });
  res.json(result);
});

const addDocSchema = z.object({ url: z.string().min(1) });

googleRouter.post('/docs', async (req, res, next) => {
  const auth = google.getAuthClient();
  if (!auth) { res.status(401).json({ error: 'Google is not connected' }); return; }
  const parsed = addDocSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid doc', issues: parsed.error.issues }); return; }

  const docId = googleDocs.extractDocId(parsed.data.url);
  if (!docId) { res.status(400).json({ error: "That doesn't look like a Google Doc URL or ID." }); return; }

  try {
    const { title, words } = await googleDocs.getDocWordCount(auth, docId);
    googleDocs.addTrackedDoc({ id: docId, title, addedAt: new Date().toISOString() });
    store.createWcSample(docId, title, words);
    res.status(201).json({ id: docId, title, words });
  } catch (err) {
    next(err);
  }
});

googleRouter.delete('/docs/:id', (req, res) => {
  googleDocs.removeTrackedDoc(req.params.id);
  res.status(204).end();
});

googleRouter.post('/docs/:id/refresh', async (req, res, next) => {
  const auth = google.getAuthClient();
  if (!auth) { res.status(401).json({ error: 'Google is not connected' }); return; }
  try {
    const { title, words } = await googleDocs.getDocWordCount(auth, req.params.id);
    googleDocs.renameTrackedDoc(req.params.id, title);
    const sample = store.createWcSample(req.params.id, title, words);
    res.json(sample);
  } catch (err) {
    next(err);
  }
});

googleRouter.get('/wc-samples', (req, res) => {
  const docId = typeof req.query.docId === 'string' ? req.query.docId : undefined;
  res.json(store.listWcSamples(docId));
});

googleRouter.get('/goal', (_req, res) => {
  res.json({ goal: googleDocs.getWordCountGoal() });
});

const goalSchema = z.object({ goal: z.number().int().positive() });

googleRouter.put('/goal', (req, res) => {
  const parsed = goalSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid goal', issues: parsed.error.issues }); return; }
  googleDocs.setWordCountGoal(parsed.data.goal);
  res.status(204).end();
});

const exportSchema = z.object({
  title: z.string().min(1),
  orderBy: z.enum(['timeline', 'layer', 'alphabetical']),
  filter: z
    .object({
      type: z.enum(NODE_TYPES).optional(),
      tag: z.string().optional(),
      layerId: z.string().optional(),
      eraId: z.string().optional(),
      tFrom: z.number().optional(),
      tTo: z.number().optional(),
      linkedTo: z.string().optional(),
      q: z.string().optional(),
      includeArchived: z.boolean().optional(),
    })
    .optional(),
});

googleRouter.post('/export', async (req, res, next) => {
  const auth = google.getAuthClient();
  if (!auth) { res.status(401).json({ error: 'Google is not connected' }); return; }
  const parsed = exportSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid export request', issues: parsed.error.issues }); return; }

  try {
    const nodes = store.listNodes({ ...parsed.data.filter, limit: 100000 });
    if (nodes.length === 0) { res.status(400).json({ error: 'No nodes match that filter — nothing to export.' }); return; }
    const layers = store.listLayers();
    const result = await googleDocs.createExportDoc(auth, parsed.data.title, nodes, parsed.data.orderBy, layers);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import { z } from 'zod';
import * as pinterest from '../lib/pinterest.ts';

export const pinterestRouter = Router();

const HERE = dirname(fileURLToPath(import.meta.url));
const DIST = resolve(HERE, '..', '..', 'dist');

/** In dev, the client lives on Vite's :5473, not this server's port — the
 * server-side error/success redirect after the OAuth dance has to know
 * which origin to send the browser back to. Production serves everything
 * from one origin, so a relative path is enough there. */
function clientOrigin(): string {
  return existsSync(DIST) ? '' : `http://localhost:${process.env.PORT ?? 5473}`;
}

pinterestRouter.get('/status', async (_req, res, next) => {
  try {
    if (!pinterest.isConfigured()) { res.json({ connected: false, username: null, configured: false }); return; }
    const token = await pinterest.getValidAccessToken();
    res.json({ connected: Boolean(token), username: token ? pinterest.storedUsername() : null, configured: true });
  } catch (err) {
    next(err);
  }
});

pinterestRouter.get('/auth', (_req, res) => {
  if (!pinterest.isConfigured()) {
    res.status(400).json({ error: 'Pinterest is not configured — set PINTEREST_CLIENT_ID/SECRET in .env.' });
    return;
  }
  res.redirect(pinterest.buildAuthorizeUrl());
});

const callbackQuerySchema = z.object({
  code: z.string().optional(),
  state: z.string().optional(),
  error: z.string().optional(),
});

pinterestRouter.get('/callback', async (req, res) => {
  const parsed = callbackQuerySchema.safeParse(req.query);
  const origin = clientOrigin();
  if (!parsed.success || parsed.data.error || !parsed.data.code) {
    res.redirect(`${origin}/library?pinterest=error`);
    return;
  }
  if (!pinterest.verifyState(parsed.data.state)) {
    res.redirect(`${origin}/library?pinterest=state_mismatch`);
    return;
  }
  try {
    await pinterest.exchangeCodeForToken(parsed.data.code);
    res.redirect(`${origin}/library?pinterest=connected`);
  } catch (err) {
    console.error('[pinterest callback]', err);
    res.redirect(`${origin}/library?pinterest=error`);
  }
});

pinterestRouter.get('/boards', async (_req, res, next) => {
  try {
    const token = await pinterest.getValidAccessToken();
    if (!token) { res.status(401).json({ error: 'Pinterest is not connected' }); return; }
    res.json(await pinterest.listBoards(token));
  } catch (err) {
    next(err);
  }
});

const syncBodySchema = z.object({ boardName: z.string().min(1) });

pinterestRouter.post('/sync/:boardId', async (req, res, next) => {
  try {
    const parsed = syncBodySchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid sync request', issues: parsed.error.issues }); return; }
    const token = await pinterest.getValidAccessToken();
    if (!token) { res.status(401).json({ error: 'Pinterest is not connected' }); return; }
    res.json(await pinterest.syncBoard(token, req.params.boardId, parsed.data.boardName));
  } catch (err) {
    next(err);
  }
});

pinterestRouter.post('/disconnect', (_req, res) => {
  pinterest.disconnect();
  res.status(204).end();
});

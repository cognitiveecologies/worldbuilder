import express from 'express';
import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';

import { openDb, IMAGES_DIR } from './db.ts';
import { nodesRouter } from './routes/nodes.ts';
import { edgesRouter } from './routes/edges.ts';
import { boardsRouter } from './routes/boards.ts';
import { placementsRouter } from './routes/placements.ts';
import { tagsRouter } from './routes/tags.ts';
import { layersRouter } from './routes/layers.ts';
import { erasRouter } from './routes/eras.ts';
import { imagesRouter } from './routes/images.ts';
import { pinterestRouter } from './routes/pinterest.ts';
import { searchRouter } from './routes/search.ts';
import { aiRouter } from './routes/ai.ts';
import { googleRouter } from './routes/google.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
// Deliberately NOT `PORT`: dev harnesses and hosts set that for the *front
// end*, and the API silently binding to the same port is a maddening thing
// to debug.
const PORT = Number(process.env.API_PORT ?? 5478);

openDb();

const app = express();
app.use(express.json({ limit: '20mb' }));

/* ---------------------------------------------------------------- *
 * API
 *
 * Keyword search lives on GET /api/nodes?q=... (NodeFilter.q) rather than a
 * separate /api/search — one query path for every filter combination, so
 * the filter bar behaves identically whether or not text search is active.
 * ---------------------------------------------------------------- */

app.use('/images', express.static(IMAGES_DIR));

app.use('/api/nodes', nodesRouter);
app.use('/api/edges', edgesRouter);
app.use('/api/boards', boardsRouter);
app.use('/api/placements', placementsRouter);
app.use('/api/tags', tagsRouter);
app.use('/api/layers', layersRouter);
app.use('/api/eras', erasRouter);
app.use('/api/images', imagesRouter);
app.use('/api/pinterest', pinterestRouter);
app.use('/api/search', searchRouter);
app.use('/api/ai', aiRouter);
app.use('/api/google', googleRouter);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, hasApiKey: Boolean(process.env.ANTHROPIC_API_KEY) });
});

/* ---------------------------------------------------------------- *
 * Client
 * ---------------------------------------------------------------- */

const DIST = resolve(ROOT, 'dist');
if (existsSync(DIST)) {
  app.use(express.static(DIST));
  // SPA fallback — anything not an API route renders the app.
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/images/')) { next(); return; }
    res.sendFile(resolve(DIST, 'index.html'));
  });
}

/* ---------------------------------------------------------------- *
 * Errors
 * ---------------------------------------------------------------- */

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[error]', err);
  res.status(500).json({ error: err.message });
});

/** The address to open on an iPad while it's on the same Wi-Fi. */
function lanAddress(): string | null {
  for (const addresses of Object.values(networkInterfaces())) {
    for (const address of addresses ?? []) {
      if (address.family === 'IPv4' && !address.internal) return address.address;
    }
  }
  return null;
}

const server = app.listen(PORT, '0.0.0.0', () => {
  const lan = lanAddress();
  console.log(`\n  World Builder is open.\n`);
  console.log(`    on this Mac  http://localhost:${PORT}`);
  if (lan) console.log(`    on your iPad http://${lan}:${PORT}   (same Wi-Fi, Mac awake)`);
  if (!existsSync(DIST)) console.log(`\n    dev mode — the UI is served by Vite on :5473`);
  console.log('');
});

/**
 * Without this, a second copy of the app dies quietly into a log and the UI
 * silently talks to the older server instead — which looks exactly like
 * your changes not taking effect.
 */
server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(
      `\n  Port ${PORT} is already in use — World Builder is probably already running.\n` +
        `  Close the other copy, or start this one with a different port:\n\n` +
        `      API_PORT=5479 npm run dev\n`,
    );
    process.exit(1);
  }
  throw err;
});

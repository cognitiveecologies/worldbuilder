import { existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { watch } from 'chokidar';
import { DATA_DIR, openDb } from '../server/db.ts';
import { saveImage } from '../server/lib/imageStorage.ts';

/**
 * Watches data/inbox/ for anything dropped in from outside the app — AI
 * renders, screenshots, reference images pulled from somewhere that isn't
 * Pinterest — and imports each one the same way an upload does: hashed,
 * deduped, written under data/images/, and recorded as an unattached
 * `image` row (source: 'ai') available from the library to attach to
 * whichever node it belongs to.
 *
 * A separate process from `npm run dev`, its own DB connection — same
 * pattern as scripts/seed.ts. SQLite's WAL mode is what makes that safe to
 * run alongside the server.
 */

openDb();

const INBOX_DIR = resolve(DATA_DIR, 'inbox');
const IMPORTED_DIR = resolve(INBOX_DIR, 'imported');
const FAILED_DIR = resolve(INBOX_DIR, 'failed');
mkdirSync(IMPORTED_DIR, { recursive: true });
mkdirSync(FAILED_DIR, { recursive: true });

const IMAGE_EXT = /\.(jpe?g|png|gif|webp|avif|bmp|tiff?)$/i;

function uniqueDestination(dir: string, filename: string): string {
  let dest = resolve(dir, filename);
  let n = 1;
  while (existsSync(dest)) {
    const dot = filename.lastIndexOf('.');
    const stem = dot === -1 ? filename : filename.slice(0, dot);
    const ext = dot === -1 ? '' : filename.slice(dot);
    dest = resolve(dir, `${stem}-${n}${ext}`);
    n += 1;
  }
  return dest;
}

// chokidar has been observed to fire 'add' twice for a single file drop
// (e.g. once from the initial directory scan's race with the live watcher,
// once from the live event) — without this guard, both calls read the file
// before either has renamed it away, so saveImage's hash dedup keeps the DB
// clean but two copies still land in imported/. Track in-flight and
// already-claimed paths so only the first call ever does the work.
const claimed = new Set<string>();

async function importFile(path: string): Promise<void> {
  const name = basename(path);
  if (!IMAGE_EXT.test(name)) return;
  if (claimed.has(path)) return;
  claimed.add(path);

  try {
    const buffer = readFileSync(path);
    const image = await saveImage({ buffer, source: 'ai' });
    renameSync(path, uniqueDestination(IMPORTED_DIR, name));
    console.log(`  imported  ${name}  →  image ${image.id}`);
  } catch (err) {
    console.error(`  failed    ${name}  —  ${(err as Error).message}`);
    try { renameSync(path, uniqueDestination(FAILED_DIR, name)); } catch { /* leave it in place */ }
  } finally {
    // Release the claim once the file has actually moved out of `path` —
    // a later, genuinely new file dropped at this same path should still
    // be picked up, not permanently ignored.
    claimed.delete(path);
  }
}

console.log(`\n  Watching ${INBOX_DIR}\n`);
console.log('  Drop image files in and they\'ll be imported automatically, then moved to');
console.log('  inbox/imported/ (or inbox/failed/ if something went wrong). Ctrl+C to stop.\n');

// depth: 0 — only the inbox's own top level, so imported/ and failed/ are
// never themselves watched (and their contents never re-trigger an import).
watch(INBOX_DIR, {
  ignoreInitial: false,
  depth: 0,
  awaitWriteFinish: { stabilityThreshold: 500, pollInterval: 100 },
}).on('add', (path) => { void importFile(path); });

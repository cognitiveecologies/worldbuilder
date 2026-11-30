import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { IMAGES_DIR } from '../db.ts';
import * as store from '../store.ts';
import type { CreateImageInput, Image } from '../../shared/types.ts';

/**
 * Content hash is the dedup key end to end: the filename on disk, and the
 * UNIQUE(hash) constraint store.createImage() checks before inserting. Two
 * different pins (or a Pinterest pin and a manual upload) that happen to be
 * the same bytes collapse to one file and one `image` row, referenced by as
 * many nodes as need it.
 */
function hashBuffer(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

/** Sniffed from the image bytes (via sharp's format detection), not a
 * client-supplied filename — a browser or Pinterest's CDN reporting the
 * wrong extension shouldn't corrupt storage. */
function extensionFor(format: string | undefined): string {
  switch (format) {
    case 'jpeg': return 'jpg';
    case 'png': return 'png';
    case 'webp': return 'webp';
    case 'gif': return 'gif';
    case 'avif': return 'avif';
    case 'svg': return 'svg';
    default: return 'jpg';
  }
}

export interface SaveImageInput {
  buffer: Buffer;
  source: Image['source'];
  sourceUrl?: string | null;
  pinterestPinId?: string | null;
  boardName?: string | null;
}

/**
 * Writes a downloaded/uploaded image's bytes to data/images/ (skipping the
 * write entirely if that content hash is already on disk) and records it in
 * the `image` table. Safe to call repeatedly with the same bytes — that's
 * what makes Pinterest re-sync and drag-and-drop-the-same-file-twice both
 * dedup for free rather than needing a pre-check.
 */
export async function saveImage(input: SaveImageInput): Promise<Image> {
  const hash = hashBuffer(input.buffer);

  // Same content already stored under a different attempt (or a previous
  // sync) — resolve dimensions from the DB row rather than re-probing.
  const already = store.getImageByHash(hash);
  if (already) return already;

  let w: number | null = null;
  let h: number | null = null;
  let format: string | undefined;
  try {
    const meta = await sharp(input.buffer).metadata();
    w = meta.width ?? null;
    h = meta.height ?? null;
    format = meta.format;
  } catch {
    // Not a format sharp recognizes — still store it (e.g. some Pinterest
    // GIFs, or a file a watched-folder pass shouldn't silently drop), just
    // without dimensions.
  }

  const ext = extensionFor(format);
  const filename = `${hash}.${ext}`;
  const fullPath = resolve(IMAGES_DIR, filename);
  if (!existsSync(fullPath)) {
    await writeFile(fullPath, input.buffer);
  }

  const createInput: CreateImageInput = {
    path: filename,
    hash,
    source: input.source,
    sourceUrl: input.sourceUrl ?? null,
    pinterestPinId: input.pinterestPinId ?? null,
    boardName: input.boardName ?? null,
    w,
    h,
  };
  return store.createImage(createInput);
}

export async function downloadImage(url: string): Promise<Buffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to download image (${res.status}): ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

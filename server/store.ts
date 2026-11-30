import type { DatabaseSync } from 'node:sqlite';
import { getDb, newId, now, packEmbedding, plainAll, tx, unpackEmbedding } from './db.ts';
import type {
  Board,
  BoardDetail,
  CreateBoardInput,
  CreateEdgeInput,
  CreateEraInput,
  CreateImageInput,
  CreateLayerInput,
  CreateNodeInput,
  CreatePlacementInput,
  CreateTagInput,
  Edge,
  Era,
  Image,
  Layer,
  NodeAppearances,
  NodeBacklink,
  NodeFilter,
  Placement,
  PlacedNode,
  Tag,
  UpdateBoardInput,
  UpdateEdgeInput,
  UpdateEraInput,
  UpdateLayerInput,
  UpdateNodeInput,
  UpdatePlacementInput,
  UpdateTagInput,
  WordCountSample,
  WorldNode,
} from '../shared/types.ts';

/* ------------------------------------------------------------------ *
 * Row shapes (snake_case, as SQLite returns them) and their mapping to
 * the camelCase shared types.
 * ------------------------------------------------------------------ */

interface NodeRow {
  id: string;
  type: WorldNode['type'];
  title: string;
  body: string;
  layer_id: string | null;
  era_id: string | null;
  t_start: number | null;
  t_end: number | null;
  t_precision: WorldNode['tPrecision'];
  t_label: string | null;
  place_id: string | null;
  lat: number | null;
  lng: number | null;
  color: string | null;
  pinned: 0 | 1;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

interface EdgeRow {
  id: string;
  from_node: string;
  to_node: string;
  rel: string;
  weight: number;
  note: string | null;
  origin: Edge['origin'];
  confirmed: 0 | 1;
  created_at: string;
}

interface BoardRow {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

interface PlacementRow {
  id: string;
  board_id: string;
  node_id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  created_at: string;
}

interface LayerRow {
  id: string;
  name: string;
  parent_id: string | null;
  color: string | null;
}

interface EraRow {
  id: string;
  name: string;
  t_start: number;
  t_end: number;
  color: string | null;
}

interface TagRow {
  id: string;
  name: string;
  color: string | null;
}

interface ImageRow {
  id: string;
  path: string;
  hash: string;
  source: Image['source'];
  source_url: string | null;
  pinterest_pin_id: string | null;
  board_name: string | null;
  w: number | null;
  h: number | null;
  created_at: string;
}

function toEdge(row: EdgeRow): Edge {
  return {
    id: row.id,
    fromNode: row.from_node,
    toNode: row.to_node,
    rel: row.rel,
    weight: row.weight,
    note: row.note,
    origin: row.origin,
    confirmed: row.confirmed === 1,
    createdAt: row.created_at,
  };
}

function toBoard(row: BoardRow): Board {
  return { id: row.id, name: row.name, createdAt: row.created_at, updatedAt: row.updated_at };
}

function toPlacement(row: PlacementRow): Placement {
  return {
    id: row.id,
    boardId: row.board_id,
    nodeId: row.node_id,
    x: row.x,
    y: row.y,
    w: row.w,
    h: row.h,
    z: row.z,
    createdAt: row.created_at,
  };
}

function toLayer(row: LayerRow): Layer {
  return { id: row.id, name: row.name, parentId: row.parent_id, color: row.color };
}

function toEra(row: EraRow): Era {
  return { id: row.id, name: row.name, tStart: row.t_start, tEnd: row.t_end, color: row.color };
}

function toTag(row: TagRow): Tag {
  return { id: row.id, name: row.name, color: row.color };
}

function toImage(row: ImageRow): Image {
  return {
    id: row.id,
    path: row.path,
    hash: row.hash,
    source: row.source,
    sourceUrl: row.source_url,
    pinterestPinId: row.pinterest_pin_id,
    boardName: row.board_name,
    w: row.w,
    h: row.h,
    createdAt: row.created_at,
  };
}

function tagsForNode(database: DatabaseSync, nodeId: string): string[] {
  return plainAll<{ name: string }>(
    database
      .prepare(
        `SELECT t.name FROM tag t
         JOIN node_tag nt ON nt.tag_id = t.id
         WHERE nt.node_id = ? ORDER BY t.name`,
      )
      .all(nodeId),
  ).map((r) => r.name);
}

function imagesForNode(database: DatabaseSync, nodeId: string): Image[] {
  return plainAll<ImageRow>(
    database
      .prepare(
        `SELECT i.* FROM image i
         JOIN node_image ni ON ni.image_id = i.id
         WHERE ni.node_id = ? ORDER BY ni.sort, i.created_at`,
      )
      .all(nodeId),
  ).map(toImage);
}

function toNode(database: DatabaseSync, row: NodeRow): WorldNode {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    layerId: row.layer_id,
    eraId: row.era_id,
    tStart: row.t_start,
    tEnd: row.t_end,
    tPrecision: row.t_precision,
    tLabel: row.t_label,
    placeId: row.place_id,
    lat: row.lat,
    lng: row.lng,
    color: row.color,
    pinned: row.pinned === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    archivedAt: row.archived_at,
    tags: tagsForNode(database, row.id),
    images: imagesForNode(database, row.id),
  };
}

/* ------------------------------------------------------------------ *
 * Tags
 * ------------------------------------------------------------------ */

function findOrCreateTag(database: DatabaseSync, name: string, color?: string | null): string {
  const trimmed = name.trim();
  const existing = database.prepare('SELECT id FROM tag WHERE name = ?').get(trimmed) as
    | { id: string }
    | undefined;
  if (existing) return existing.id;
  const id = newId();
  database.prepare('INSERT INTO tag (id, name, color) VALUES (?, ?, ?)').run(id, trimmed, color ?? null);
  return id;
}

function setNodeTags(database: DatabaseSync, nodeId: string, tags: string[]): void {
  database.prepare('DELETE FROM node_tag WHERE node_id = ?').run(nodeId);
  const insert = database.prepare('INSERT OR IGNORE INTO node_tag (node_id, tag_id) VALUES (?, ?)');
  for (const name of tags) {
    if (!name.trim()) continue;
    insert.run(nodeId, findOrCreateTag(database, name));
  }
}

export function listTags(): Tag[] {
  return plainAll<TagRow>(getDb().prepare('SELECT * FROM tag ORDER BY name').all()).map(toTag);
}

export function createTag(input: CreateTagInput): Tag {
  const database = getDb();
  const id = findOrCreateTag(database, input.name, input.color);
  const row = database.prepare('SELECT * FROM tag WHERE id = ?').get(id) as unknown as TagRow;
  return toTag(row);
}

export function updateTag(id: string, patch: UpdateTagInput): Tag | null {
  const database = getDb();
  const existing = database.prepare('SELECT * FROM tag WHERE id = ?').get(id) as unknown as TagRow | undefined;
  if (!existing) return null;
  const name = patch.name ?? existing.name;
  const color = patch.color !== undefined ? patch.color : existing.color;
  database.prepare('UPDATE tag SET name = ?, color = ? WHERE id = ?').run(name, color, id);
  const row = database.prepare('SELECT * FROM tag WHERE id = ?').get(id) as unknown as TagRow;
  return toTag(row);
}

export function deleteTag(id: string): boolean {
  return getDb().prepare('DELETE FROM tag WHERE id = ?').run(id).changes > 0;
}

/* ------------------------------------------------------------------ *
 * Images
 * ------------------------------------------------------------------ */

/**
 * Find-or-create by content hash — Pinterest re-sync (Phase 4) calls this
 * for every pin every time, so a pin already downloaded must resolve to its
 * existing row rather than erroring on the UNIQUE(hash) constraint or
 * writing a duplicate file reference.
 */
export function createImage(input: CreateImageInput): Image {
  const database = getDb();
  const existing = database.prepare('SELECT * FROM image WHERE hash = ?').get(input.hash) as
    | ImageRow
    | undefined;
  if (existing) return toImage(existing);

  const id = newId();
  database
    .prepare(
      `INSERT INTO image (id, path, hash, source, source_url, pinterest_pin_id, board_name, w, h, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      input.path,
      input.hash,
      input.source,
      input.sourceUrl ?? null,
      input.pinterestPinId ?? null,
      input.boardName ?? null,
      input.w ?? null,
      input.h ?? null,
      now(),
    );
  const row = database.prepare('SELECT * FROM image WHERE id = ?').get(id) as unknown as ImageRow;
  return toImage(row);
}

export function getImage(id: string): Image | null {
  const row = getDb().prepare('SELECT * FROM image WHERE id = ?').get(id) as unknown as ImageRow | undefined;
  return row ? toImage(row) : null;
}

export function getImageByHash(hash: string): Image | null {
  const row = getDb().prepare('SELECT * FROM image WHERE hash = ?').get(hash) as unknown as ImageRow | undefined;
  return row ? toImage(row) : null;
}

/** Lets Pinterest re-sync skip already-downloaded pins without even
 * fetching the image bytes — uses idx_image_pin, the index db.ts created
 * for exactly this lookup. */
export function getImageByPinterestPinId(pinId: string): Image | null {
  const row = getDb().prepare('SELECT * FROM image WHERE pinterest_pin_id = ?').get(pinId) as
    | ImageRow
    | undefined;
  return row ? toImage(row) : null;
}

export function listImages(filter: { source?: Image['source'] } = {}): Image[] {
  const database = getDb();
  const where = filter.source ? 'WHERE source = ?' : '';
  const params = filter.source ? [filter.source] : [];
  return plainAll<ImageRow>(
    database.prepare(`SELECT * FROM image ${where} ORDER BY created_at DESC`).all(...params),
  ).map(toImage);
}

export function deleteImage(id: string): boolean {
  return getDb().prepare('DELETE FROM image WHERE id = ?').run(id).changes > 0;
}

export function attachImageToNode(nodeId: string, imageId: string, sort = 0): void {
  getDb()
    .prepare('INSERT OR IGNORE INTO node_image (node_id, image_id, sort) VALUES (?, ?, ?)')
    .run(nodeId, imageId, sort);
}

export function detachImageFromNode(nodeId: string, imageId: string): boolean {
  return getDb().prepare('DELETE FROM node_image WHERE node_id = ? AND image_id = ?').run(nodeId, imageId).changes > 0;
}

/** Rewrites every attached image's sort to match its index in `imageIds` —
 * simpler and less error-prone than one-off swaps for a collage reorder. */
export function reorderNodeImages(nodeId: string, imageIds: string[]): void {
  const database = getDb();
  tx(() => {
    const stmt = database.prepare('UPDATE node_image SET sort = ? WHERE node_id = ? AND image_id = ?');
    imageIds.forEach((imageId, i) => stmt.run(i, nodeId, imageId));
  });
}

/* ------------------------------------------------------------------ *
 * Embeddings — one local vector per node (Phase 5 semantic search).
 * store.ts only ever handles the packed bytes; the ML model itself lives in
 * lib/embeddings.ts and never gets imported here, so this file stays plain
 * synchronous SQL like everywhere else in it.
 * ------------------------------------------------------------------ */

export function upsertEmbedding(nodeId: string, vector: Float32Array, model: string): void {
  getDb()
    .prepare(
      `INSERT INTO embedding (node_id, vec, model, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(node_id) DO UPDATE SET vec = excluded.vec, model = excluded.model, updated_at = excluded.updated_at`,
    )
    .run(nodeId, packEmbedding(vector), model, now());
}

export function hasEmbedding(nodeId: string): boolean {
  return Boolean(getDb().prepare('SELECT 1 FROM embedding WHERE node_id = ?').get(nodeId));
}

export interface EmbeddingRecord {
  nodeId: string;
  vector: Float32Array;
}

/**
 * Every non-archived node's id + unpacked vector, in one JOIN — the raw
 * material both semantic search and AI-suggested edges rank over. Brute-
 * force cosine over this list is sub-10ms for a personal world's worth of
 * nodes (same reasoning as the plan's Phase 5 note), so there's no vector
 * DB or ANN index here. Deliberately NOT the full WorldNode per row (that
 * would mean a tags/images sub-query per embedded node just to rank them);
 * callers hydrate the handful of ids that actually make it into a result
 * with getNode() afterward.
 */
export function listEmbeddedNodes(): EmbeddingRecord[] {
  const database = getDb();
  const rows = plainAll<{ node_id: string; vec: Uint8Array }>(
    database
      .prepare('SELECT e.node_id, e.vec FROM embedding e JOIN node n ON n.id = e.node_id WHERE n.archived_at IS NULL')
      .all(),
  );
  return rows.map((row) => ({ nodeId: row.node_id, vector: unpackEmbedding(row.vec) }));
}

/* ------------------------------------------------------------------ *
 * Layers
 * ------------------------------------------------------------------ */

export function createLayer(input: CreateLayerInput): Layer {
  const database = getDb();
  const id = newId();
  database
    .prepare('INSERT INTO layer (id, name, parent_id, color) VALUES (?, ?, ?, ?)')
    .run(id, input.name, input.parentId ?? null, input.color ?? null);
  const row = database.prepare('SELECT * FROM layer WHERE id = ?').get(id) as unknown as LayerRow;
  return toLayer(row);
}

export function listLayers(): Layer[] {
  return plainAll<LayerRow>(getDb().prepare('SELECT * FROM layer ORDER BY name').all()).map(toLayer);
}

export function getLayer(id: string): Layer | null {
  const row = getDb().prepare('SELECT * FROM layer WHERE id = ?').get(id) as unknown as LayerRow | undefined;
  return row ? toLayer(row) : null;
}

export function updateLayer(id: string, patch: UpdateLayerInput): Layer | null {
  const database = getDb();
  const existing = database.prepare('SELECT * FROM layer WHERE id = ?').get(id) as unknown as LayerRow | undefined;
  if (!existing) return null;
  const merged = {
    name: patch.name ?? existing.name,
    parent_id: patch.parentId !== undefined ? patch.parentId : existing.parent_id,
    color: patch.color !== undefined ? patch.color : existing.color,
  };
  database.prepare('UPDATE layer SET name = ?, parent_id = ?, color = ? WHERE id = ?').run(
    merged.name,
    merged.parent_id,
    merged.color,
    id,
  );
  const row = database.prepare('SELECT * FROM layer WHERE id = ?').get(id) as unknown as LayerRow;
  return toLayer(row);
}

/** Child layers and nodes are preserved — layer_id/parent_id fall back to NULL via ON DELETE SET NULL. */
export function deleteLayer(id: string): boolean {
  return getDb().prepare('DELETE FROM layer WHERE id = ?').run(id).changes > 0;
}

/* ------------------------------------------------------------------ *
 * Eras
 * ------------------------------------------------------------------ */

export function createEra(input: CreateEraInput): Era {
  const database = getDb();
  const id = newId();
  database
    .prepare('INSERT INTO era (id, name, t_start, t_end, color) VALUES (?, ?, ?, ?, ?)')
    .run(id, input.name, input.tStart, input.tEnd, input.color ?? null);
  const row = database.prepare('SELECT * FROM era WHERE id = ?').get(id) as unknown as EraRow;
  return toEra(row);
}

export function listEras(): Era[] {
  return plainAll<EraRow>(getDb().prepare('SELECT * FROM era ORDER BY t_start').all()).map(toEra);
}

export function getEra(id: string): Era | null {
  const row = getDb().prepare('SELECT * FROM era WHERE id = ?').get(id) as unknown as EraRow | undefined;
  return row ? toEra(row) : null;
}

export function updateEra(id: string, patch: UpdateEraInput): Era | null {
  const database = getDb();
  const existing = database.prepare('SELECT * FROM era WHERE id = ?').get(id) as unknown as EraRow | undefined;
  if (!existing) return null;
  const merged = {
    name: patch.name ?? existing.name,
    t_start: patch.tStart ?? existing.t_start,
    t_end: patch.tEnd ?? existing.t_end,
    color: patch.color !== undefined ? patch.color : existing.color,
  };
  database
    .prepare('UPDATE era SET name = ?, t_start = ?, t_end = ?, color = ? WHERE id = ?')
    .run(merged.name, merged.t_start, merged.t_end, merged.color, id);
  const row = database.prepare('SELECT * FROM era WHERE id = ?').get(id) as unknown as EraRow;
  return toEra(row);
}

/** Nodes explicitly overriding into this era fall back to derived membership — era_id becomes NULL. */
export function deleteEra(id: string): boolean {
  return getDb().prepare('DELETE FROM era WHERE id = ?').run(id).changes > 0;
}

/* ------------------------------------------------------------------ *
 * Nodes
 * ------------------------------------------------------------------ */

export function createNode(input: CreateNodeInput): WorldNode {
  return tx(() => {
    const database = getDb();
    const id = newId();
    const t = now();
    database
      .prepare(
        `INSERT INTO node
           (id, type, title, body, layer_id, era_id, t_start, t_end, t_precision, t_label,
            place_id, lat, lng, color, pinned, created_at, updated_at, archived_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      )
      .run(
        id,
        input.type,
        input.title,
        input.body ?? '',
        input.layerId ?? null,
        input.eraId ?? null,
        input.tStart ?? null,
        input.tEnd ?? null,
        input.tPrecision ?? null,
        input.tLabel ?? null,
        input.placeId ?? null,
        input.lat ?? null,
        input.lng ?? null,
        input.color ?? null,
        input.pinned ? 1 : 0,
        t,
        t,
      );

    if (input.tags?.length) setNodeTags(database, id, input.tags);

    if (input.placement) {
      const p = input.placement;
      database
        .prepare(
          `INSERT INTO placement (id, board_id, node_id, x, y, w, h, z, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
        )
        .run(newId(), p.boardId, id, p.x, p.y, p.w ?? 220, p.h ?? 100, t);
    }

    const row = database.prepare('SELECT * FROM node WHERE id = ?').get(id) as unknown as NodeRow;
    return toNode(database, row);
  });
}

export function getNode(id: string): WorldNode | null {
  const database = getDb();
  const row = database.prepare('SELECT * FROM node WHERE id = ?').get(id) as unknown as NodeRow | undefined;
  return row ? toNode(database, row) : null;
}

/** Escapes a single token for a safe FTS5 phrase match — wraps it in quotes so symbols can't break the query syntax. */
function ftsToken(token: string): string {
  return `"${token.replace(/"/g, '""')}"`;
}

/**
 * The one query every view (canvas, map, timeline, graph, table) builds
 * from — see NodeFilter in shared/types.ts. Adding a filter a new view
 * needs belongs here, not in a one-off query somewhere else.
 */
export function listNodes(filter: NodeFilter = {}): WorldNode[] {
  const database = getDb();
  const conditions: string[] = [filter.includeArchived ? '1=1' : 'archived_at IS NULL'];
  const params: (string | number)[] = [];

  if (filter.type) {
    conditions.push('type = ?');
    params.push(filter.type);
  }

  if (filter.tag) {
    conditions.push(
      'id IN (SELECT nt.node_id FROM node_tag nt JOIN tag t ON t.id = nt.tag_id WHERE t.name = ?)',
    );
    params.push(filter.tag);
  }

  if (filter.layerId) {
    conditions.push('layer_id = ?');
    params.push(filter.layerId);
  }

  if (filter.eraId) {
    // Mirrors erasOverlapping's semantics: an explicit override matching
    // this era always counts; otherwise, the node's own dates must overlap
    // the era's window and it must not be overridden into a DIFFERENT era.
    const era = database.prepare('SELECT t_start, t_end FROM era WHERE id = ?').get(filter.eraId) as
      | { t_start: number; t_end: number }
      | undefined;
    if (era) {
      conditions.push(
        `(era_id = ? OR (era_id IS NULL AND t_start IS NOT NULL AND t_start <= ? AND COALESCE(t_end, t_start) >= ?))`,
      );
      params.push(filter.eraId, era.t_end, era.t_start);
    } else {
      // Referenced an era that doesn't exist — match nothing rather than
      // silently ignoring the filter.
      conditions.push('0');
    }
  }

  if (filter.tFrom !== undefined) {
    conditions.push('t_start IS NOT NULL AND COALESCE(t_end, t_start) >= ?');
    params.push(filter.tFrom);
  }
  if (filter.tTo !== undefined) {
    conditions.push('t_start IS NOT NULL AND t_start <= ?');
    params.push(filter.tTo);
  }

  if (filter.linkedTo) {
    conditions.push(
      'id IN (SELECT to_node FROM edge WHERE from_node = ? UNION SELECT from_node FROM edge WHERE to_node = ?)',
    );
    params.push(filter.linkedTo, filter.linkedTo);
  }

  if (filter.q?.trim()) {
    const ftsQuery = filter.q.trim().split(/\s+/).map(ftsToken).join(' ');
    conditions.push('rowid IN (SELECT rowid FROM node_fts WHERE node_fts MATCH ?)');
    params.push(ftsQuery);
  }

  const limit = Math.min(Math.max(filter.limit ?? 200, 1), 1000);
  const rows = database
    .prepare(`SELECT * FROM node WHERE ${conditions.join(' AND ')} ORDER BY updated_at DESC LIMIT ?`)
    .all(...params, limit) as unknown as NodeRow[];

  return rows.map((row) => toNode(database, row));
}

export function updateNode(id: string, input: UpdateNodeInput): WorldNode | null {
  return tx(() => {
    const database = getDb();
    const existing = database.prepare('SELECT * FROM node WHERE id = ?').get(id) as unknown as
      | NodeRow
      | undefined;
    if (!existing) return null;

    const merged: NodeRow = {
      ...existing,
      title: input.title ?? existing.title,
      body: input.body ?? existing.body,
      layer_id: input.layerId !== undefined ? input.layerId : existing.layer_id,
      era_id: input.eraId !== undefined ? input.eraId : existing.era_id,
      t_start: input.tStart !== undefined ? input.tStart : existing.t_start,
      t_end: input.tEnd !== undefined ? input.tEnd : existing.t_end,
      t_precision: input.tPrecision !== undefined ? input.tPrecision : existing.t_precision,
      t_label: input.tLabel !== undefined ? input.tLabel : existing.t_label,
      place_id: input.placeId !== undefined ? input.placeId : existing.place_id,
      lat: input.lat !== undefined ? input.lat : existing.lat,
      lng: input.lng !== undefined ? input.lng : existing.lng,
      color: input.color !== undefined ? input.color : existing.color,
      pinned: input.pinned === undefined ? existing.pinned : input.pinned ? 1 : 0,
      archived_at:
        input.archived === undefined ? existing.archived_at : input.archived ? now() : null,
    };

    database
      .prepare(
        `UPDATE node SET
           title = ?, body = ?, layer_id = ?, era_id = ?, t_start = ?, t_end = ?, t_precision = ?,
           t_label = ?, place_id = ?, lat = ?, lng = ?, color = ?, pinned = ?, archived_at = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        merged.title,
        merged.body,
        merged.layer_id,
        merged.era_id,
        merged.t_start,
        merged.t_end,
        merged.t_precision,
        merged.t_label,
        merged.place_id,
        merged.lat,
        merged.lng,
        merged.color,
        merged.pinned,
        merged.archived_at,
        now(),
        id,
      );

    if (input.tags !== undefined) setNodeTags(database, id, input.tags);

    const row = database.prepare('SELECT * FROM node WHERE id = ?').get(id) as unknown as NodeRow;
    return toNode(database, row);
  });
}

/** Hard delete — cascades edges, placements, tag/image associations, and the embedding via FK. */
export function deleteNode(id: string): boolean {
  return getDb().prepare('DELETE FROM node WHERE id = ?').run(id).changes > 0;
}

/** Every board a node appears on — the "where else does this show up" query. */
export function getNodeAppearances(nodeId: string): NodeAppearances | null {
  const database = getDb();
  const node = getNode(nodeId);
  if (!node) return null;
  const boards = plainAll<BoardRow>(
    database
      .prepare(
        `SELECT b.* FROM board b
         JOIN placement p ON p.board_id = b.id
         WHERE p.node_id = ?
         ORDER BY b.name`,
      )
      .all(nodeId),
  ).map(toBoard);
  return { node, boards };
}

/** Every edge touching a node, with the other endpoint hydrated — powers the backlinks panel. */
export function getNodeBacklinks(nodeId: string): NodeBacklink[] {
  const database = getDb();
  const rows = plainAll<EdgeRow>(
    database.prepare('SELECT * FROM edge WHERE from_node = ? OR to_node = ? ORDER BY created_at').all(nodeId, nodeId),
  );
  const backlinks: NodeBacklink[] = [];
  for (const row of rows) {
    const outgoing = row.from_node === nodeId;
    const otherId = outgoing ? row.to_node : row.from_node;
    const otherRow = database.prepare('SELECT * FROM node WHERE id = ?').get(otherId) as unknown as
      | NodeRow
      | undefined;
    if (!otherRow) continue; // shouldn't happen (FK), but don't surface a half-hydrated backlink if it does
    backlinks.push({ edge: toEdge(row), other: toNode(database, otherRow), direction: outgoing ? 'outgoing' : 'incoming' });
  }
  return backlinks;
}

/* ------------------------------------------------------------------ *
 * Edges
 * ------------------------------------------------------------------ */

/**
 * Every edge in the world — the graph view's data source. It filters the
 * resulting edge set locally against whichever nodes are currently visible
 * (same NodeFilter every other view uses), rather than this function taking
 * its own parallel set of filter params.
 */
export function listEdges(filter: { confirmed?: boolean } = {}): Edge[] {
  const database = getDb();
  const where = filter.confirmed === undefined ? '' : 'WHERE confirmed = ?';
  const params = filter.confirmed === undefined ? [] : [filter.confirmed ? 1 : 0];
  return plainAll<EdgeRow>(
    database.prepare(`SELECT * FROM edge ${where} ORDER BY created_at`).all(...params),
  ).map(toEdge);
}

export function createEdge(input: CreateEdgeInput): Edge {
  const database = getDb();
  const id = newId();
  database
    .prepare(
      `INSERT INTO edge (id, from_node, to_node, rel, weight, note, origin, confirmed, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      input.fromNode,
      input.toNode,
      input.rel,
      input.weight ?? 1,
      input.note ?? null,
      input.origin ?? 'human',
      input.confirmed === undefined ? 1 : input.confirmed ? 1 : 0,
      now(),
    );
  const row = database.prepare('SELECT * FROM edge WHERE id = ?').get(id) as unknown as EdgeRow;
  return toEdge(row);
}

export function updateEdge(id: string, patch: UpdateEdgeInput): Edge | null {
  const database = getDb();
  const existing = database.prepare('SELECT * FROM edge WHERE id = ?').get(id) as unknown as EdgeRow | undefined;
  if (!existing) return null;
  const merged = {
    rel: patch.rel ?? existing.rel,
    weight: patch.weight ?? existing.weight,
    note: patch.note !== undefined ? patch.note : existing.note,
    confirmed: patch.confirmed !== undefined ? (patch.confirmed ? 1 : 0) : existing.confirmed,
  };
  database
    .prepare('UPDATE edge SET rel = ?, weight = ?, note = ?, confirmed = ? WHERE id = ?')
    .run(merged.rel, merged.weight, merged.note, merged.confirmed, id);
  const row = database.prepare('SELECT * FROM edge WHERE id = ?').get(id) as unknown as EdgeRow;
  return toEdge(row);
}

export function deleteEdge(id: string): boolean {
  return getDb().prepare('DELETE FROM edge WHERE id = ?').run(id).changes > 0;
}

/** Edges where both endpoints are in the given node-id set — used for board detail. */
function edgesAmongNodes(database: DatabaseSync, nodeIds: string[]): Edge[] {
  if (nodeIds.length === 0) return [];
  const placeholders = nodeIds.map(() => '?').join(',');
  return plainAll<EdgeRow>(
    database
      .prepare(`SELECT * FROM edge WHERE from_node IN (${placeholders}) AND to_node IN (${placeholders})`)
      .all(...nodeIds, ...nodeIds),
  ).map(toEdge);
}

/* ------------------------------------------------------------------ *
 * Boards
 * ------------------------------------------------------------------ */

export function createBoard(input: CreateBoardInput): Board {
  const database = getDb();
  const id = newId();
  const t = now();
  database.prepare('INSERT INTO board (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)').run(id, input.name, t, t);
  const row = database.prepare('SELECT * FROM board WHERE id = ?').get(id) as unknown as BoardRow;
  return toBoard(row);
}

export function listBoards(): Board[] {
  return plainAll<BoardRow>(getDb().prepare('SELECT * FROM board ORDER BY updated_at DESC').all()).map(toBoard);
}

export function getBoard(id: string): Board | null {
  const row = getDb().prepare('SELECT * FROM board WHERE id = ?').get(id) as unknown as BoardRow | undefined;
  return row ? toBoard(row) : null;
}

export function updateBoard(id: string, patch: UpdateBoardInput): Board | null {
  const database = getDb();
  const existing = database.prepare('SELECT * FROM board WHERE id = ?').get(id) as unknown as BoardRow | undefined;
  if (!existing) return null;
  const name = patch.name ?? existing.name;
  database.prepare('UPDATE board SET name = ?, updated_at = ? WHERE id = ?').run(name, now(), id);
  const row = database.prepare('SELECT * FROM board WHERE id = ?').get(id) as unknown as BoardRow;
  return toBoard(row);
}

/** Cascades its placements via FK — the nodes placed on it are untouched. */
export function deleteBoard(id: string): boolean {
  return getDb().prepare('DELETE FROM board WHERE id = ?').run(id).changes > 0;
}

/** The full payload for rendering one board: itself, its placed nodes, and the edges among them. */
export function getBoardDetail(boardId: string): BoardDetail | null {
  const database = getDb();
  const board = getBoard(boardId);
  if (!board) return null;

  const placementRows = plainAll<PlacementRow>(
    database.prepare('SELECT * FROM placement WHERE board_id = ?').all(boardId),
  );
  const placements: PlacedNode[] = placementRows.map((row) => {
    const nodeRow = database.prepare('SELECT * FROM node WHERE id = ?').get(row.node_id) as unknown as NodeRow;
    return { ...toPlacement(row), node: toNode(database, nodeRow) };
  });

  const edges = edgesAmongNodes(database, placements.map((p) => p.nodeId));
  return { board, placements, edges };
}

/* ------------------------------------------------------------------ *
 * Placements
 * ------------------------------------------------------------------ */

export function createPlacement(input: CreatePlacementInput): Placement {
  const database = getDb();
  const id = newId();
  database
    .prepare(
      `INSERT INTO placement (id, board_id, node_id, x, y, w, h, z, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, input.boardId, input.nodeId, input.x, input.y, input.w ?? 220, input.h ?? 100, input.z ?? 0, now());
  const row = database.prepare('SELECT * FROM placement WHERE id = ?').get(id) as unknown as PlacementRow;
  return toPlacement(row);
}

export function updatePlacement(id: string, patch: UpdatePlacementInput): Placement | null {
  const database = getDb();
  const existing = database.prepare('SELECT * FROM placement WHERE id = ?').get(id) as unknown as
    | PlacementRow
    | undefined;
  if (!existing) return null;
  const merged: PlacementRow = {
    ...existing,
    x: patch.x ?? existing.x,
    y: patch.y ?? existing.y,
    w: patch.w ?? existing.w,
    h: patch.h ?? existing.h,
    z: patch.z ?? existing.z,
  };
  database.prepare('UPDATE placement SET x = ?, y = ?, w = ?, h = ?, z = ? WHERE id = ?').run(
    merged.x,
    merged.y,
    merged.w,
    merged.h,
    merged.z,
    id,
  );
  const row = database.prepare('SELECT * FROM placement WHERE id = ?').get(id) as unknown as PlacementRow;
  return toPlacement(row);
}

export function deletePlacement(id: string): boolean {
  return getDb().prepare('DELETE FROM placement WHERE id = ?').run(id).changes > 0;
}

/* ------------------------------------------------------------------ *
 * Word-count samples — a time series per tracked manuscript Google Doc
 * (Phase 6). Untracking a doc (routes/google.ts) removes it from the
 * settings-stored tracked list but never deletes its samples here — the
 * growth history stays even if you stop actively refreshing a doc.
 * ------------------------------------------------------------------ */

interface WcSampleRow {
  id: string;
  doc_id: string;
  doc_title: string | null;
  counted_at: string;
  words: number;
}

function toWcSample(row: WcSampleRow): WordCountSample {
  return { id: row.id, docId: row.doc_id, docTitle: row.doc_title, countedAt: row.counted_at, words: row.words };
}

export function createWcSample(docId: string, docTitle: string, words: number): WordCountSample {
  const database = getDb();
  const id = newId();
  database
    .prepare('INSERT INTO wc_sample (id, doc_id, doc_title, counted_at, words) VALUES (?, ?, ?, ?, ?)')
    .run(id, docId, docTitle, now(), words);
  const row = database.prepare('SELECT * FROM wc_sample WHERE id = ?').get(id) as unknown as WcSampleRow;
  return toWcSample(row);
}

/** Every sample across every tracked doc, oldest first — the growth chart's data source. */
export function listWcSamples(docId?: string): WordCountSample[] {
  const database = getDb();
  const where = docId ? 'WHERE doc_id = ?' : '';
  const params = docId ? [docId] : [];
  return plainAll<WcSampleRow>(
    database.prepare(`SELECT * FROM wc_sample ${where} ORDER BY counted_at`).all(...params),
  ).map(toWcSample);
}

/** The most recent sample for each doc that has one — what "current word count" means per doc. */
export function latestWcSamplePerDoc(): WordCountSample[] {
  const database = getDb();
  return plainAll<WcSampleRow>(
    database
      .prepare(
        `SELECT w.* FROM wc_sample w
         INNER JOIN (SELECT doc_id, MAX(counted_at) AS max_at FROM wc_sample GROUP BY doc_id) latest
           ON latest.doc_id = w.doc_id AND latest.max_at = w.counted_at`,
      )
      .all(),
  ).map(toWcSample);
}

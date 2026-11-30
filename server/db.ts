import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The only file that touches SQLite directly.
 *
 * Uses Node's built-in `node:sqlite` rather than a native npm package: no
 * compilation step, no postinstall script, nothing that can break on a fresh
 * `npm install` or a Node upgrade. Everything below is plain SQL, so swapping
 * the driver would mean rewriting this file and nothing else.
 */

const HERE = dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = resolve(HERE, '..', 'data');
export const IMAGES_DIR = resolve(DATA_DIR, 'images');

let db: DatabaseSync;

export function getDb(): DatabaseSync {
  if (!db) throw new Error('Database not open. Call openDb() first.');
  return db;
}

export function openDb(file?: string): DatabaseSync {
  const path = file ?? resolve(DATA_DIR, 'world.db');
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true });
    mkdirSync(IMAGES_DIR, { recursive: true });
  }

  db = new DatabaseSync(path);
  // WAL keeps reads fast and survives an ungraceful shutdown; FULL sync means
  // a saved node is on disk before the request returns — years of
  // worldbuilding is not something to risk on a write that only *looked*
  // like it landed.
  if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA synchronous = FULL');
  db.exec('PRAGMA foreign_keys = ON');

  migrate(db);
  return db;
}

export function closeDb(): void {
  if (db) {
    db.close();
    db = undefined as unknown as DatabaseSync;
  }
}

/** Ordered, append-only. Never edit a migration that has shipped — add a new one. */
const MIGRATIONS: { name: string; sql: string; disableForeignKeys?: boolean }[] = [
  {
    name: '001_initial',
    sql: `
      -- Nested storytelling depth (a story told inside a story inside a
      -- story). Created before 'node' because node.layer_id references it.
      CREATE TABLE layer (
        id         TEXT PRIMARY KEY,
        name       TEXT NOT NULL,
        parent_id  TEXT REFERENCES layer(id) ON DELETE SET NULL,
        color      TEXT
      );
      CREATE INDEX idx_layer_parent ON layer(parent_id);

      -- A named window on the ONE main timeline (not a branching alternate).
      -- A node's era is normally *derived* by comparing its t_start/t_end
      -- against this window at read time, not stored — node.era_id below is
      -- only an explicit override for undated notes. See server/lib/era.ts.
      CREATE TABLE era (
        id       TEXT PRIMARY KEY,
        name     TEXT NOT NULL,
        t_start  REAL NOT NULL,
        t_end    REAL NOT NULL,
        color    TEXT
      );
      CREATE INDEX idx_era_range ON era(t_start, t_end);

      -- A thing that exists once: a thought, an event, a character, a place,
      -- a concept, a storyline. Appears on zero or more boards via
      -- placements — the node itself never says where it lives. Every view
      -- (canvas, map, timeline, graph, table) is a filtered projection of
      -- this one table, which is why one filter bar works everywhere.
      CREATE TABLE node (
        id           TEXT PRIMARY KEY,
        type         TEXT NOT NULL CHECK (type IN ('note','event','character','place','concept','strand')),
        title        TEXT NOT NULL,
        body         TEXT NOT NULL DEFAULT '',
        layer_id     TEXT REFERENCES layer(id) ON DELETE SET NULL,
        era_id       TEXT REFERENCES era(id) ON DELETE SET NULL,
        -- Fractional year (1893.5), so exact and fuzzy dates sort on one
        -- axis. t_precision drives rendering: 'decade' draws a soft band
        -- across [t_start, t_end] instead of a point the note never claimed.
        t_start      REAL,
        t_end        REAL,
        t_precision  TEXT CHECK (t_precision IN ('exact','month','year','decade','century','unknown')),
        -- The author's original phrasing ("late in her life"), preserved
        -- verbatim for display even after it's been parsed into a range.
        t_label      TEXT,
        -- For a non-place node: the place node this is "located at."
        place_id     TEXT REFERENCES node(id) ON DELETE SET NULL,
        -- Only meaningful when type = 'place'.
        lat          REAL,
        lng          REAL,
        color        TEXT,
        pinned       INTEGER NOT NULL DEFAULT 0,
        created_at   TEXT NOT NULL,
        updated_at   TEXT NOT NULL,
        archived_at  TEXT
      );
      CREATE INDEX idx_node_type ON node(type);
      CREATE INDEX idx_node_layer ON node(layer_id);
      CREATE INDEX idx_node_era ON node(era_id);
      CREATE INDEX idx_node_time ON node(t_start, t_end);
      CREATE INDEX idx_node_place ON node(place_id);

      -- Edges connect NODES, not placements — a relationship is true
      -- wherever both nodes appear, on any board or view. 'rel' is
      -- deliberately free text (no CHECK) so the relationship vocabulary can
      -- grow with the work; shared/types.ts seeds UI suggestions without
      -- closing the set. origin/confirmed let AI-suggested links (Phase 5)
      -- render as ghosts until accepted.
      CREATE TABLE edge (
        id          TEXT PRIMARY KEY,
        from_node   TEXT NOT NULL REFERENCES node(id) ON DELETE CASCADE,
        to_node     TEXT NOT NULL REFERENCES node(id) ON DELETE CASCADE,
        rel         TEXT NOT NULL,
        weight      REAL NOT NULL DEFAULT 1,
        note        TEXT,
        origin      TEXT NOT NULL DEFAULT 'human' CHECK (origin IN ('human','suggested')),
        confirmed   INTEGER NOT NULL DEFAULT 1,
        created_at  TEXT NOT NULL
      );
      CREATE INDEX idx_edge_from ON edge(from_node);
      CREATE INDEX idx_edge_to ON edge(to_node);

      -- A canvas, a map, a timeline lane — anywhere nodes get positioned.
      CREATE TABLE board (
        id          TEXT PRIMARY KEY,
        name        TEXT NOT NULL,
        created_at  TEXT NOT NULL,
        updated_at  TEXT NOT NULL
      );

      -- A node appearing on a board at a position. THE key table — this is
      -- what lets one note live on the "Tram Depot" board and a
      -- character's arc board simultaneously, both pointing at the same
      -- node row, editable from either.
      CREATE TABLE placement (
        id          TEXT PRIMARY KEY,
        board_id    TEXT NOT NULL REFERENCES board(id) ON DELETE CASCADE,
        node_id     TEXT NOT NULL REFERENCES node(id)  ON DELETE CASCADE,
        x           REAL NOT NULL DEFAULT 0,
        y           REAL NOT NULL DEFAULT 0,
        w           REAL NOT NULL DEFAULT 220,
        h           REAL NOT NULL DEFAULT 100,
        z           INTEGER NOT NULL DEFAULT 0,
        created_at  TEXT NOT NULL,
        UNIQUE(board_id, node_id)
      );
      CREATE INDEX idx_placement_board ON placement(board_id);
      CREATE INDEX idx_placement_node ON placement(node_id);

      CREATE TABLE tag (
        id     TEXT PRIMARY KEY,
        name   TEXT NOT NULL UNIQUE,
        color  TEXT
      );

      CREATE TABLE node_tag (
        node_id  TEXT NOT NULL REFERENCES node(id) ON DELETE CASCADE,
        tag_id   TEXT NOT NULL REFERENCES tag(id)  ON DELETE CASCADE,
        PRIMARY KEY (node_id, tag_id)
      );

      -- A downloaded image (Pinterest sync, manual upload, or AI-generated).
      -- Kept separate from node_image so one image can serve many pages'
      -- collages without being duplicated on disk.
      CREATE TABLE image (
        id                TEXT PRIMARY KEY,
        path              TEXT NOT NULL,
        -- Content hash — how Pinterest re-sync knows a pin was already
        -- downloaded, and survives the pin itself being deleted upstream.
        hash              TEXT NOT NULL UNIQUE,
        source            TEXT NOT NULL CHECK (source IN ('pinterest','upload','ai')),
        source_url        TEXT,
        pinterest_pin_id  TEXT,
        board_name        TEXT,
        w                 INTEGER,
        h                 INTEGER,
        created_at        TEXT NOT NULL
      );
      CREATE INDEX idx_image_pin ON image(pinterest_pin_id);

      CREATE TABLE node_image (
        node_id   TEXT NOT NULL REFERENCES node(id)  ON DELETE CASCADE,
        image_id  TEXT NOT NULL REFERENCES image(id) ON DELETE CASCADE,
        sort      INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (node_id, image_id)
      );
      CREATE INDEX idx_node_image_node ON node_image(node_id, sort);

      -- One local embedding vector per node (Phase 5 semantic search).
      -- Float32Array packed as a BLOB — see packEmbedding/unpackEmbedding
      -- below. Brute-force cosine over a few thousand rows is sub-10ms in
      -- JS, so there's no vector DB to run alongside SQLite.
      CREATE TABLE embedding (
        node_id     TEXT PRIMARY KEY REFERENCES node(id) ON DELETE CASCADE,
        vec         BLOB NOT NULL,
        model       TEXT NOT NULL,
        updated_at  TEXT NOT NULL
      );

      -- Full-text search over title + body, kept in sync with 'node' by the
      -- triggers below (the standard FTS5 external-content pattern — 'node'
      -- keeps its ordinary implicit rowid since it isn't WITHOUT ROWID).
      CREATE VIRTUAL TABLE node_fts USING fts5(title, body, content='node', content_rowid='rowid');

      CREATE TRIGGER node_fts_ai AFTER INSERT ON node BEGIN
        INSERT INTO node_fts(rowid, title, body) VALUES (new.rowid, new.title, new.body);
      END;
      CREATE TRIGGER node_fts_ad AFTER DELETE ON node BEGIN
        INSERT INTO node_fts(node_fts, rowid, title, body) VALUES ('delete', old.rowid, old.title, old.body);
      END;
      CREATE TRIGGER node_fts_au AFTER UPDATE ON node BEGIN
        INSERT INTO node_fts(node_fts, rowid, title, body) VALUES ('delete', old.rowid, old.title, old.body);
        INSERT INTO node_fts(rowid, title, body) VALUES (new.rowid, new.title, new.body);
      END;

      -- OAuth tokens, the word-count goal, and other small config. Never
      -- read directly outside db.ts — see getSetting/setSetting.
      CREATE TABLE settings (
        key    TEXT PRIMARY KEY,
        value  TEXT NOT NULL
      );

      -- Word-count history for one or more designated manuscript Google
      -- Docs (Phase 6) — what the progress line and growth chart read from.
      CREATE TABLE wc_sample (
        id          TEXT PRIMARY KEY,
        doc_id      TEXT NOT NULL,
        doc_title   TEXT,
        counted_at  TEXT NOT NULL,
        words       INTEGER NOT NULL
      );
      CREATE INDEX idx_wc_sample_doc ON wc_sample(doc_id, counted_at);
    `,
  },
  {
    name: '002_rename_note_to_thought',
    // Renames the 'note' node type to 'thought' and reframes it as one order
    // below the higher-order types it pertains to (event/character/place/
    // concept/strand) — linked via an ordinary edge, not a new column, so it
    // shows up wherever the parent's connections already render.
    //
    // SQLite has no ALTER TABLE for a CHECK constraint, so the node table is
    // rebuilt under its own name — SQLite's documented recipe for schema
    // changes ALTER TABLE can't express. Rowid is copied explicitly: 'node'
    // is node_fts's external-content table keyed by rowid, and a plain
    // `INSERT ... SELECT` would assign fresh rowids and silently desync
    // search from the real rows.
    //
    // disableForeignKeys below is not optional here: with FK enforcement on,
    // SQLite's DROP TABLE performs an implicit cascading DELETE FROM first
    // (so any ON DELETE CASCADE children stay consistent with the table
    // being removed) — which would silently wipe every edge, placement,
    // tag, image, and embedding attached to a node. Verified against a copy
    // of a real database before this shipped.
    disableForeignKeys: true,
    sql: `
      CREATE TABLE node_new (
        id           TEXT PRIMARY KEY,
        type         TEXT NOT NULL CHECK (type IN ('thought','event','character','place','concept','strand')),
        title        TEXT NOT NULL,
        body         TEXT NOT NULL DEFAULT '',
        layer_id     TEXT REFERENCES layer(id) ON DELETE SET NULL,
        era_id       TEXT REFERENCES era(id) ON DELETE SET NULL,
        t_start      REAL,
        t_end        REAL,
        t_precision  TEXT CHECK (t_precision IN ('exact','month','year','decade','century','unknown')),
        t_label      TEXT,
        place_id     TEXT REFERENCES node(id) ON DELETE SET NULL,
        lat          REAL,
        lng          REAL,
        color        TEXT,
        pinned       INTEGER NOT NULL DEFAULT 0,
        created_at   TEXT NOT NULL,
        updated_at   TEXT NOT NULL,
        archived_at  TEXT
      );

      INSERT INTO node_new (rowid, id, type, title, body, layer_id, era_id, t_start, t_end, t_precision,
                             t_label, place_id, lat, lng, color, pinned, created_at, updated_at, archived_at)
      SELECT rowid, id, CASE WHEN type = 'note' THEN 'thought' ELSE type END, title, body, layer_id, era_id,
             t_start, t_end, t_precision, t_label, place_id, lat, lng, color, pinned, created_at, updated_at, archived_at
      FROM node;

      DROP TABLE node;
      ALTER TABLE node_new RENAME TO node;

      CREATE INDEX idx_node_type ON node(type);
      CREATE INDEX idx_node_layer ON node(layer_id);
      CREATE INDEX idx_node_era ON node(era_id);
      CREATE INDEX idx_node_time ON node(t_start, t_end);
      CREATE INDEX idx_node_place ON node(place_id);

      CREATE TRIGGER node_fts_ai AFTER INSERT ON node BEGIN
        INSERT INTO node_fts(rowid, title, body) VALUES (new.rowid, new.title, new.body);
      END;
      CREATE TRIGGER node_fts_ad AFTER DELETE ON node BEGIN
        INSERT INTO node_fts(node_fts, rowid, title, body) VALUES ('delete', old.rowid, old.title, old.body);
      END;
      CREATE TRIGGER node_fts_au AFTER UPDATE ON node BEGIN
        INSERT INTO node_fts(node_fts, rowid, title, body) VALUES ('delete', old.rowid, old.title, old.body);
        INSERT INTO node_fts(rowid, title, body) VALUES (new.rowid, new.title, new.body);
      END;
    `,
  },
];

function migrate(database: DatabaseSync): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS migrations (
      name       TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    )
  `);

  const applied = new Set(
    database.prepare('SELECT name FROM migrations').all().map((r) => (r as { name: string }).name),
  );

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.name)) continue;
    // PRAGMA foreign_keys is a no-op once a transaction is open, so a
    // migration that needs it off (a CHECK-constraint rebuild — see
    // 002_rename_note_to_thought) has to toggle it before BEGIN.
    if (migration.disableForeignKeys) database.exec('PRAGMA foreign_keys = OFF');
    database.exec('BEGIN');
    try {
      database.exec(migration.sql);
      if (migration.disableForeignKeys) {
        const issues = database.prepare('PRAGMA foreign_key_check').all();
        if (issues.length > 0) throw new Error(`foreign_key_check found ${issues.length} issue(s)`);
      }
      database
        .prepare('INSERT INTO migrations (name, applied_at) VALUES (?, ?)')
        .run(migration.name, new Date().toISOString());
      database.exec('COMMIT');
    } catch (err) {
      database.exec('ROLLBACK');
      throw new Error(`Migration ${migration.name} failed: ${(err as Error).message}`);
    } finally {
      if (migration.disableForeignKeys) database.exec('PRAGMA foreign_keys = ON');
    }
  }
}

/**
 * `node:sqlite` returns null-prototype row objects. Copying them to plain
 * objects keeps spreads, JSON, and React predictable.
 */
export function plain<T>(row: unknown): T {
  return { ...(row as object) } as T;
}

export function plainAll<T>(rows: unknown[]): T[] {
  return rows.map((r) => plain<T>(r));
}

/** Runs `fn` in a transaction, rolling back if it throws. */
export function tx<T>(fn: () => T): T {
  const database = getDb();
  database.exec('BEGIN');
  try {
    const result = fn();
    database.exec('COMMIT');
    return result;
  } catch (err) {
    database.exec('ROLLBACK');
    throw err;
  }
}

export function newId(): string {
  return crypto.randomUUID();
}

export function now(): string {
  return new Date().toISOString();
}

/* ------------------------------------------------------------------ *
 * Settings — small server-side config (OAuth tokens, word-count goal).
 * ------------------------------------------------------------------ */

export function getSetting(key: string): string | null {
  const row = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? null;
}

export function setSetting(key: string, value: string): void {
  getDb()
    .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, value);
}

/* ------------------------------------------------------------------ *
 * Embeddings
 * ------------------------------------------------------------------ */

/** Float32Array → BLOB. Stored little-endian; `node:sqlite` wants a Uint8Array. */
export function packEmbedding(vector: Float32Array): Uint8Array {
  return new Uint8Array(vector.buffer.slice(0) as ArrayBuffer);
}

/**
 * BLOB → Float32Array. Copies rather than viewing the row's buffer directly,
 * because the underlying bytes are not guaranteed to outlive the statement.
 */
export function unpackEmbedding(blob: Uint8Array): Float32Array {
  const copy = new Uint8Array(blob.byteLength);
  copy.set(blob);
  return new Float32Array(copy.buffer);
}

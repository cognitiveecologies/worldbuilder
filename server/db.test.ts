import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { openDb, closeDb, getDb, newId, now, packEmbedding, unpackEmbedding, getSetting, setSetting } from './db.ts';

beforeEach(() => { openDb(':memory:'); });
afterEach(() => { closeDb(); });

describe('schema', () => {
  it('creates every table the migration declares', () => {
    const names = getDb()
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all()
      .map((r) => (r as { name: string }).name);
    for (const table of ['node', 'edge', 'board', 'placement', 'layer', 'era', 'tag', 'node_tag', 'image', 'node_image', 'embedding', 'settings', 'wc_sample']) {
      expect(names).toContain(table);
    }
  });

  it('rejects a node with an unknown type', () => {
    const db = getDb();
    expect(() =>
      db
        .prepare(
          `INSERT INTO node (id, type, title, created_at, updated_at) VALUES (?, 'not-a-real-type', ?, ?, ?)`,
        )
        .run(newId(), 'bad', now(), now()),
    ).toThrow();
  });

  it('is idempotent — opening twice does not re-run or fail the migration', () => {
    const db = getDb();
    db.prepare(`INSERT INTO node (id, type, title, created_at, updated_at) VALUES (?, 'thought', ?, ?, ?)`)
      .run(newId(), 'survives a second open', now(), now());
    expect(() => openDb(':memory:')).not.toThrow();
  });
});

describe('full-text search', () => {
  it('finds a node by a word that appears only in the body, and drops it after archiving is irrelevant to FTS but deletion removes it', () => {
    const db = getDb();
    const id = newId();
    db.prepare(`INSERT INTO node (id, type, title, body, created_at, updated_at) VALUES (?, 'concept', ?, ?, ?, ?)`)
      .run(id, 'A note about clubs', 'This is really about the Tram Depot and its members.', now(), now());

    const hits = db.prepare(`SELECT rowid FROM node_fts WHERE node_fts MATCH 'Depot'`).all() as { rowid: number }[];
    expect(hits.length).toBe(1);

    db.prepare('DELETE FROM node WHERE id = ?').run(id);
    const afterDelete = db.prepare(`SELECT rowid FROM node_fts WHERE node_fts MATCH 'Depot'`).all();
    expect(afterDelete.length).toBe(0);
  });

  it('re-indexes on update — searching the old title no longer matches', () => {
    const db = getDb();
    const id = newId();
    db.prepare(`INSERT INTO node (id, type, title, created_at, updated_at) VALUES (?, 'thought', ?, ?, ?)`)
      .run(id, 'Original Title', now(), now());
    db.prepare('UPDATE node SET title = ? WHERE id = ?').run('Renamed Entirely', id);

    expect(db.prepare(`SELECT rowid FROM node_fts WHERE node_fts MATCH 'Original'`).all().length).toBe(0);
    expect(db.prepare(`SELECT rowid FROM node_fts WHERE node_fts MATCH 'Renamed'`).all().length).toBe(1);
  });
});

describe('embeddings', () => {
  it('round-trips a Float32Array through the BLOB pack/unpack helpers', () => {
    const vec = new Float32Array([0.1, -0.2, 0.375, 42]);
    const packed = packEmbedding(vec);
    const unpacked = unpackEmbedding(packed);
    expect(Array.from(unpacked)).toEqual(Array.from(vec));
  });
});

describe('settings', () => {
  it('upserts — setting the same key twice overwrites rather than erroring', () => {
    setSetting('word_goal', '250000');
    setSetting('word_goal', '400000');
    expect(getSetting('word_goal')).toBe('400000');
  });

  it('returns null for an unset key', () => {
    expect(getSetting('nope')).toBeNull();
  });
});

describe('placement — the node/board split', () => {
  it('lets one node appear on two boards at once, and deleting one placement leaves the node and the other placement intact', () => {
    const db = getDb();
    const nodeId = newId();
    db.prepare(`INSERT INTO node (id, type, title, created_at, updated_at) VALUES (?, 'concept', 'Tram Depot', ?, ?)`)
      .run(nodeId, now(), now());

    const boardA = newId();
    const boardB = newId();
    db.prepare(`INSERT INTO board (id, name, created_at, updated_at) VALUES (?, 'Board A', ?, ?)`).run(boardA, now(), now());
    db.prepare(`INSERT INTO board (id, name, created_at, updated_at) VALUES (?, 'Board B', ?, ?)`).run(boardB, now(), now());

    const placementA = newId();
    const placementB = newId();
    db.prepare(`INSERT INTO placement (id, board_id, node_id, created_at) VALUES (?, ?, ?, ?)`).run(placementA, boardA, nodeId, now());
    db.prepare(`INSERT INTO placement (id, board_id, node_id, created_at) VALUES (?, ?, ?, ?)`).run(placementB, boardB, nodeId, now());

    db.prepare('DELETE FROM placement WHERE id = ?').run(placementA);

    expect(db.prepare('SELECT id FROM node WHERE id = ?').get(nodeId)).toBeTruthy();
    expect(db.prepare('SELECT id FROM placement WHERE board_id = ?').get(boardB)).toBeTruthy();
  });
});

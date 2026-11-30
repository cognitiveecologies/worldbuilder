import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { openDb, closeDb } from './db.ts';
import * as store from './store.ts';

beforeEach(() => { openDb(':memory:'); });
afterEach(() => { closeDb(); });

describe('node / placement split', () => {
  it('lets one node appear on two boards at once, hydrated identically both places', () => {
    const node = store.createNode({ type: 'concept', title: 'The Tram Depot' });
    const boardA = store.createBoard({ name: 'Board A' });
    const boardB = store.createBoard({ name: 'Board B' });
    store.createPlacement({ boardId: boardA.id, nodeId: node.id, x: 0, y: 0 });
    store.createPlacement({ boardId: boardB.id, nodeId: node.id, x: 10, y: 10 });

    const appearances = store.getNodeAppearances(node.id);
    expect(appearances?.boards.map((b) => b.id).sort()).toEqual([boardA.id, boardB.id].sort());
  });

  it('editing a node updates it on every board it is placed on', () => {
    const node = store.createNode({ type: 'thought', title: 'original' });
    const boardA = store.createBoard({ name: 'A' });
    const boardB = store.createBoard({ name: 'B' });
    store.createPlacement({ boardId: boardA.id, nodeId: node.id, x: 0, y: 0 });
    store.createPlacement({ boardId: boardB.id, nodeId: node.id, x: 0, y: 0 });

    store.updateNode(node.id, { title: 'revised' });

    expect(store.getBoardDetail(boardA.id)?.placements[0].node.title).toBe('revised');
    expect(store.getBoardDetail(boardB.id)?.placements[0].node.title).toBe('revised');
  });

  it('deleting a placement from one board leaves the node alive on the other', () => {
    const node = store.createNode({ type: 'thought', title: 'persistent' });
    const boardA = store.createBoard({ name: 'A' });
    const boardB = store.createBoard({ name: 'B' });
    const placementA = store.createPlacement({ boardId: boardA.id, nodeId: node.id, x: 0, y: 0 });
    store.createPlacement({ boardId: boardB.id, nodeId: node.id, x: 0, y: 0 });

    expect(store.deletePlacement(placementA.id)).toBe(true);

    expect(store.getNode(node.id)).not.toBeNull();
    expect(store.getBoardDetail(boardA.id)?.placements).toHaveLength(0);
    expect(store.getBoardDetail(boardB.id)?.placements).toHaveLength(1);
  });

  it('deleting a board cascades its placements but not the node', () => {
    const node = store.createNode({ type: 'thought', title: 'survivor' });
    const board = store.createBoard({ name: 'Temp' });
    store.createPlacement({ boardId: board.id, nodeId: node.id, x: 0, y: 0 });

    expect(store.deleteBoard(board.id)).toBe(true);
    expect(store.getNode(node.id)).not.toBeNull();
  });

  it('placing the same node on the same board twice throws (UNIQUE constraint)', () => {
    const node = store.createNode({ type: 'thought', title: 'x' });
    const board = store.createBoard({ name: 'A' });
    store.createPlacement({ boardId: board.id, nodeId: node.id, x: 0, y: 0 });
    expect(() => store.createPlacement({ boardId: board.id, nodeId: node.id, x: 5, y: 5 })).toThrow();
  });
});

describe('edges and backlinks', () => {
  it('surfaces an edge on both endpoints, with the correct direction', () => {
    const a = store.createNode({ type: 'character', title: 'Perpetua' });
    const b = store.createNode({ type: 'concept', title: 'The Tram Depot' });
    store.createEdge({ fromNode: a.id, toNode: b.id, rel: 'mentions' });

    const fromA = store.getNodeBacklinks(a.id);
    expect(fromA).toHaveLength(1);
    expect(fromA[0].direction).toBe('outgoing');
    expect(fromA[0].other.id).toBe(b.id);

    const fromB = store.getNodeBacklinks(b.id);
    expect(fromB).toHaveLength(1);
    expect(fromB[0].direction).toBe('incoming');
    expect(fromB[0].other.id).toBe(a.id);
  });

  it('deleting a node cascades its edges', () => {
    const a = store.createNode({ type: 'character', title: 'Perpetua' });
    const b = store.createNode({ type: 'concept', title: 'The Tram Depot' });
    store.createEdge({ fromNode: a.id, toNode: b.id, rel: 'mentions' });

    store.deleteNode(a.id);
    expect(store.getNodeBacklinks(b.id)).toHaveLength(0);
  });

  it('AI-suggested edges default to unconfirmed and can be confirmed later', () => {
    const a = store.createNode({ type: 'thought', title: 'a' });
    const b = store.createNode({ type: 'thought', title: 'b' });
    const edge = store.createEdge({ fromNode: a.id, toNode: b.id, rel: 'echoes', origin: 'suggested', confirmed: false });
    expect(edge.confirmed).toBe(false);
    expect(store.updateEdge(edge.id, { confirmed: true })?.confirmed).toBe(true);
  });

  it('listEdges returns every edge in the world, optionally filtered to confirmed-only — the graph view\'s source', () => {
    const a = store.createNode({ type: 'thought', title: 'a' });
    const b = store.createNode({ type: 'thought', title: 'b' });
    const c = store.createNode({ type: 'thought', title: 'c' });
    store.createEdge({ fromNode: a.id, toNode: b.id, rel: 'mentions' });
    store.createEdge({ fromNode: b.id, toNode: c.id, rel: 'echoes', origin: 'suggested', confirmed: false });

    expect(store.listEdges()).toHaveLength(2);
    expect(store.listEdges({ confirmed: true })).toHaveLength(1);
    expect(store.listEdges({ confirmed: false })).toHaveLength(1);
  });
});

describe('tags', () => {
  it('creates tags on first use and reuses them by name on a second node', () => {
    const a = store.createNode({ type: 'thought', title: 'a', tags: ['flood', 'omen'] });
    const b = store.createNode({ type: 'thought', title: 'b', tags: ['flood'] });
    expect(a.tags.sort()).toEqual(['flood', 'omen']);
    expect(b.tags).toEqual(['flood']);
    expect(store.listTags().map((t) => t.name).sort()).toEqual(['flood', 'omen']);
  });

  it('replaces a node\'s tags wholesale on update, not merges them', () => {
    const node = store.createNode({ type: 'thought', title: 'a', tags: ['x', 'y'] });
    store.updateNode(node.id, { tags: ['z'] });
    expect(store.getNode(node.id)?.tags).toEqual(['z']);
  });
});

describe('listNodes filtering — the one query every view shares', () => {
  it('filters by type', () => {
    store.createNode({ type: 'character', title: 'Perpetua' });
    store.createNode({ type: 'place', title: 'Cloudstep' });
    expect(store.listNodes({ type: 'character' }).map((n) => n.title)).toEqual(['Perpetua']);
  });

  it('filters by tag', () => {
    store.createNode({ type: 'thought', title: 'a', tags: ['tram-depot'] });
    store.createNode({ type: 'thought', title: 'b', tags: ['other'] });
    expect(store.listNodes({ tag: 'tram-depot' }).map((n) => n.title)).toEqual(['a']);
  });

  it('filters by layer', () => {
    const layer = store.createLayer({ name: 'The mountain line' });
    store.createNode({ type: 'thought', title: 'inside', layerId: layer.id });
    store.createNode({ type: 'thought', title: 'outside' });
    expect(store.listNodes({ layerId: layer.id }).map((n) => n.title)).toEqual(['inside']);
  });

  it('filters by linkedTo — nodes connected by an edge in either direction', () => {
    const hub = store.createNode({ type: 'concept', title: 'hub' });
    const out = store.createNode({ type: 'thought', title: 'out' });
    const into = store.createNode({ type: 'thought', title: 'into' });
    const stranger = store.createNode({ type: 'thought', title: 'stranger' });
    store.createEdge({ fromNode: hub.id, toNode: out.id, rel: 'mentions' });
    store.createEdge({ fromNode: into.id, toNode: hub.id, rel: 'mentions' });

    const linked = store.listNodes({ linkedTo: hub.id }).map((n) => n.title).sort();
    expect(linked).toEqual(['into', 'out']);
    expect(linked).not.toContain(stranger.title);
  });

  it('excludes archived nodes by default and includes them when asked', () => {
    const node = store.createNode({ type: 'thought', title: 'to be archived' });
    store.updateNode(node.id, { archived: true });
    expect(store.listNodes({}).map((n) => n.id)).not.toContain(node.id);
    expect(store.listNodes({ includeArchived: true }).map((n) => n.id)).toContain(node.id);
  });

  it('searches title and body via full-text search, surfacing a match that never uses the exact query word in isolation', () => {
    store.createNode({
      type: 'concept',
      title: 'A note about clubs',
      body: 'This is really about the Tram Depot and the fruit seller.',
    });
    store.createNode({ type: 'thought', title: 'unrelated', body: 'nothing to do with any of that' });
    expect(store.listNodes({ q: 'Depot' }).map((n) => n.title)).toEqual(['A note about clubs']);
  });

  it('does not error on a query containing FTS5 special characters', () => {
    store.createNode({ type: 'thought', title: 'has a colon: and stuff' });
    expect(() => store.listNodes({ q: 'colon: AND OR "quoted"' })).not.toThrow();
  });

  it('filters by date range overlap', () => {
    store.createNode({ type: 'event', title: 'in range', tStart: 1912, tEnd: 1913 });
    store.createNode({ type: 'event', title: 'out of range', tStart: 1700, tEnd: 1701 });
    const hits = store.listNodes({ tFrom: 1900, tTo: 1950 }).map((n) => n.title);
    expect(hits).toEqual(['in range']);
  });

  it('era filter matches derived overlap, and an explicit override wins over a contradicting date', () => {
    const cable = store.createEra({ name: 'Cable Days', tStart: 1912, tEnd: 1948 });
    const horse = store.createEra({ name: 'Horse Tram Days', tStart: 1820, tEnd: 1860 });

    const derived = store.createNode({ type: 'event', title: 'derived into cable', tStart: 1920, tEnd: 1925 });
    const overridden = store.createNode({
      type: 'thought',
      title: 'undated but overridden into horse',
      eraId: horse.id,
    });
    store.createNode({ type: 'event', title: 'elsewhere entirely', tStart: 1700, tEnd: 1701 });

    expect(store.listNodes({ eraId: cable.id }).map((n) => n.id)).toEqual([derived.id]);
    expect(store.listNodes({ eraId: horse.id }).map((n) => n.id)).toEqual([overridden.id]);
  });
});

describe('images', () => {
  it('de-duplicates by content hash — creating with an existing hash returns the original row', () => {
    const first = store.createImage({ path: 'images/a.jpg', hash: 'abc123', source: 'pinterest' });
    const second = store.createImage({ path: 'images/a-again.jpg', hash: 'abc123', source: 'pinterest' });
    expect(second.id).toBe(first.id);
    expect(second.path).toBe(first.path);
    expect(store.listImages()).toHaveLength(1);
  });

  it('attaches images to a node in sort order and hydrates them on the node', () => {
    const node = store.createNode({ type: 'place', title: 'Cloudstep' });
    const first = store.createImage({ path: 'a.jpg', hash: 'h1', source: 'upload' });
    const second = store.createImage({ path: 'b.jpg', hash: 'h2', source: 'upload' });
    store.attachImageToNode(node.id, second.id, 0);
    store.attachImageToNode(node.id, first.id, 1);

    const hydrated = store.getNode(node.id);
    expect(hydrated?.images.map((i) => i.id)).toEqual([second.id, first.id]);
  });

  it('deleting an image detaches it from every node it was on', () => {
    const node = store.createNode({ type: 'place', title: 'Cloudstep' });
    const image = store.createImage({ path: 'a.jpg', hash: 'h1', source: 'upload' });
    store.attachImageToNode(node.id, image.id);
    store.deleteImage(image.id);
    expect(store.getNode(node.id)?.images).toEqual([]);
  });
});

describe('layers and eras', () => {
  it('deleting a layer preserves its nodes, falling back to unlayered', () => {
    const layer = store.createLayer({ name: 'A Story Within' });
    const node = store.createNode({ type: 'thought', title: 'x', layerId: layer.id });
    store.deleteLayer(layer.id);
    expect(store.getNode(node.id)?.layerId).toBeNull();
  });

  it('deleting a parent layer flattens its children to top-level rather than deleting them', () => {
    const parent = store.createLayer({ name: 'Frame' });
    const child = store.createLayer({ name: 'Mountain line', parentId: parent.id });
    store.deleteLayer(parent.id);
    expect(store.getLayer(child.id)?.parentId).toBeNull();
  });
});

describe('word-count samples', () => {
  it('lists samples for one doc oldest first', async () => {
    store.createWcSample('doc-a', 'Manuscript', 100);
    await new Promise((r) => setTimeout(r, 2));
    store.createWcSample('doc-a', 'Manuscript', 250);
    const samples = store.listWcSamples('doc-a');
    expect(samples.map((s) => s.words)).toEqual([100, 250]);
  });

  it('keeps samples from different docs separate', () => {
    store.createWcSample('doc-a', 'Manuscript A', 100);
    store.createWcSample('doc-b', 'Manuscript B', 5000);
    expect(store.listWcSamples('doc-a')).toHaveLength(1);
    expect(store.listWcSamples('doc-b')).toHaveLength(1);
    expect(store.listWcSamples()).toHaveLength(2);
  });

  it('latestWcSamplePerDoc returns only the most recent sample per doc', async () => {
    store.createWcSample('doc-a', 'Manuscript', 100);
    await new Promise((r) => setTimeout(r, 2));
    store.createWcSample('doc-a', 'Manuscript', 300);
    store.createWcSample('doc-b', 'Other', 50);

    const latest = store.latestWcSamplePerDoc();
    expect(latest).toHaveLength(2);
    expect(latest.find((s) => s.docId === 'doc-a')?.words).toBe(300);
    expect(latest.find((s) => s.docId === 'doc-b')?.words).toBe(50);
  });
});

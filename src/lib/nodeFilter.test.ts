import { describe, it, expect } from 'vitest';
import { nodeMatchesFilter } from './nodeFilter.ts';
import type { Edge, Era, WorldNode } from '../../shared/types.ts';

function makeNode(overrides: Partial<WorldNode> = {}): WorldNode {
  return {
    id: 'n1',
    type: 'thought',
    title: 'A note about clubs',
    body: 'Really about the Tram Depot.',
    layerId: null,
    eraId: null,
    tStart: null,
    tEnd: null,
    tPrecision: null,
    tLabel: null,
    placeId: null,
    lat: null,
    lng: null,
    color: null,
    pinned: false,
    createdAt: '',
    updatedAt: '',
    archivedAt: null,
    tags: [],
    images: [],
    ...overrides,
  };
}

describe('nodeMatchesFilter', () => {
  it('matches everything against an empty filter', () => {
    expect(nodeMatchesFilter(makeNode(), {})).toBe(true);
  });

  it('filters by type', () => {
    expect(nodeMatchesFilter(makeNode({ type: 'character' }), { type: 'character' })).toBe(true);
    expect(nodeMatchesFilter(makeNode({ type: 'place' }), { type: 'character' })).toBe(false);
  });

  it('filters by tag', () => {
    expect(nodeMatchesFilter(makeNode({ tags: ['a', 'b'] }), { tag: 'b' })).toBe(true);
    expect(nodeMatchesFilter(makeNode({ tags: ['a'] }), { tag: 'b' })).toBe(false);
  });

  it('excludes archived nodes unless includeArchived is set', () => {
    const archived = makeNode({ archivedAt: '2020-01-01' });
    expect(nodeMatchesFilter(archived, {})).toBe(false);
    expect(nodeMatchesFilter(archived, { includeArchived: true })).toBe(true);
  });

  it('substring-matches q against title or body, case-insensitively', () => {
    expect(nodeMatchesFilter(makeNode(), { q: 'depot' })).toBe(true);
    expect(nodeMatchesFilter(makeNode(), { q: 'nonexistent' })).toBe(false);
  });

  it('era filter respects an explicit override even against contradicting dates', () => {
    const horse: Era = { id: 'horse', name: 'Horse Tram Days', tStart: 1820, tEnd: 1860, color: null };
    const cable: Era = { id: 'cable', name: 'Cable Days', tStart: 1912, tEnd: 1948, color: null };
    const overridden = makeNode({ eraId: 'horse', tStart: 1920, tEnd: 1925 });
    expect(nodeMatchesFilter(overridden, { eraId: 'horse' }, { eras: [horse, cable] })).toBe(true);
    expect(nodeMatchesFilter(overridden, { eraId: 'cable' }, { eras: [horse, cable] })).toBe(false);
  });

  it('date range filter matches on overlap', () => {
    const dated = makeNode({ tStart: 1912, tEnd: 1913 });
    expect(nodeMatchesFilter(dated, { tFrom: 1900, tTo: 1950 })).toBe(true);
    expect(nodeMatchesFilter(dated, { tFrom: 1950 })).toBe(false);
    expect(nodeMatchesFilter(makeNode({ tStart: null }), { tFrom: 1900 })).toBe(false);
  });

  it('linkedTo filter matches a node connected by an edge in either direction', () => {
    const hub = 'hub-id';
    const edges: Edge[] = [
      { id: 'e1', fromNode: hub, toNode: 'n1', rel: 'mentions', weight: 1, note: null, origin: 'human', confirmed: true, createdAt: '' },
    ];
    expect(nodeMatchesFilter(makeNode({ id: 'n1' }), { linkedTo: hub }, { edges })).toBe(true);
    expect(nodeMatchesFilter(makeNode({ id: 'n2' }), { linkedTo: hub }, { edges })).toBe(false);
  });
});

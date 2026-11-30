import { describe, it, expect } from 'vitest';
import { resolveCoordinates } from './resolveCoordinates.ts';
import type { WorldNode } from '../../shared/types.ts';

function makeNode(overrides: Partial<WorldNode> = {}): WorldNode {
  return {
    id: 'n1',
    type: 'thought',
    title: 'x',
    body: '',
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

describe('resolveCoordinates', () => {
  it('returns a node\'s own coordinates when it has them', () => {
    const place = makeNode({ id: 'place', type: 'place', lat: 38.5, lng: -98.2 });
    const map = new Map([[place.id, place]]);
    expect(resolveCoordinates(place, map)).toEqual({ lat: 38.5, lng: -98.2 });
  });

  it('inherits coordinates through placeId when the node has none of its own', () => {
    const place = makeNode({ id: 'place', type: 'place', lat: 38.5, lng: -98.2 });
    const event = makeNode({ id: 'event', type: 'event', placeId: 'place' });
    const map = new Map([[place.id, place], [event.id, event]]);
    expect(resolveCoordinates(event, map)).toEqual({ lat: 38.5, lng: -98.2 });
  });

  it('follows a multi-hop chain', () => {
    const place = makeNode({ id: 'place', type: 'place', lat: 1, lng: 2 });
    const mid = makeNode({ id: 'mid', placeId: 'place' });
    const leaf = makeNode({ id: 'leaf', placeId: 'mid' });
    const map = new Map([[place.id, place], [mid.id, mid], [leaf.id, leaf]]);
    expect(resolveCoordinates(leaf, map)).toEqual({ lat: 1, lng: 2 });
  });

  it('returns null when nothing in the chain has coordinates', () => {
    const a = makeNode({ id: 'a', placeId: 'b' });
    const b = makeNode({ id: 'b' });
    const map = new Map([[a.id, a], [b.id, b]]);
    expect(resolveCoordinates(a, map)).toBeNull();
  });

  it('returns null (not an infinite loop) on a placeId cycle', () => {
    const a = makeNode({ id: 'a', placeId: 'b' });
    const b = makeNode({ id: 'b', placeId: 'a' });
    const map = new Map([[a.id, a], [b.id, b]]);
    expect(resolveCoordinates(a, map)).toBeNull();
  });

  it('returns null when placeId points at a node not in the map', () => {
    const a = makeNode({ id: 'a', placeId: 'missing' });
    const map = new Map([[a.id, a]]);
    expect(resolveCoordinates(a, map)).toBeNull();
  });
});

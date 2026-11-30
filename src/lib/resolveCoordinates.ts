import type { WorldNode } from '../../shared/types.ts';

export interface Coordinates {
  lat: number;
  lng: number;
}

/**
 * A node's map location: its own lat/lng when set (normally a place node),
 * otherwise inherited by following placeId to whatever it's "located at" —
 * an event that happened at Cloudstep shows up on the map at
 * its place's pin without needing its own coordinates. Follows the chain (a
 * place could itself have a placeId, though that would be unusual) up to a
 * small depth, and bails out on a cycle rather than looping forever.
 */
export function resolveCoordinates(
  node: WorldNode,
  nodesById: ReadonlyMap<string, WorldNode>,
  maxDepth = 5,
): Coordinates | null {
  let current: WorldNode | undefined = node;
  const seen = new Set<string>();
  for (let i = 0; i < maxDepth && current; i++) {
    if (current.lat !== null && current.lng !== null) {
      return { lat: current.lat, lng: current.lng };
    }
    if (seen.has(current.id)) return null;
    seen.add(current.id);
    current = current.placeId ? nodesById.get(current.placeId) : undefined;
  }
  return null;
}

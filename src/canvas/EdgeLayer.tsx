import type { Edge, PlacedNode } from '../../shared/types.ts';

interface EdgeLayerProps {
  placements: PlacedNode[];
  edges: Edge[];
  selectedEdgeId: string | null;
  onSelectEdge: (edge: Edge) => void;
}

function center(p: PlacedNode) {
  return { x: p.x + p.w / 2, y: p.y + p.h / 2 };
}

/**
 * All edges are drawn the same way — a straight line, arrowhead, colored by
 * origin (solid accent for a human-made connection, dashed and dim for an
 * unconfirmed AI suggestion). `rel` is free text with no fixed vocabulary
 * (see shared/types.ts), so unlike a small closed set of edge types there's
 * no separate visual grammar per relationship — the label itself carries
 * that meaning, shown on hover/selection instead.
 */
export function EdgeLayer({ placements, edges, selectedEdgeId, onSelectEdge }: EdgeLayerProps) {
  const centerByNode = new Map(placements.map((p) => [p.nodeId, center(p)]));

  return (
    <svg
      className="edge-layer"
      style={{ position: 'absolute', top: 0, left: 0, width: 1, height: 1, overflow: 'visible', pointerEvents: 'none' }}
    >
      <defs>
        <marker id="board-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" className="edge-layer__arrowhead" />
        </marker>
      </defs>
      {edges.map((edge) => {
        const a = centerByNode.get(edge.fromNode);
        const b = centerByNode.get(edge.toNode);
        if (!a || !b) return null;
        const ghost = !edge.confirmed;
        const selected = edge.id === selectedEdgeId;
        return (
          <g key={edge.id} opacity={ghost ? 0.45 : 1}>
            <line
              x1={a.x} y1={a.y} x2={b.x} y2={b.y}
              className="edge-layer__line"
              strokeWidth={selected ? 3 : 1.5}
              strokeDasharray={ghost ? '4 4' : undefined}
              markerEnd="url(#board-arrow)"
              style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
              onClick={() => onSelectEdge(edge)}
            />
            <text
              x={(a.x + b.x) / 2}
              y={(a.y + b.y) / 2 - 6}
              className="edge-layer__label"
              textAnchor="middle"
              style={{ pointerEvents: 'none' }}
            >
              {edge.rel}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

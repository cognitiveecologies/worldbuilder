import { useEffect, useRef, useState } from 'react';
import { NODE_TYPE_META, type PlacedNode } from '../../shared/types.ts';

export type CanvasMode = 'select' | 'connect';

interface NodeCardProps {
  placement: PlacedNode;
  mode: CanvasMode;
  selected: boolean;
  pendingConnect: boolean;
  viewportScale: number;
  onSelect: (additive: boolean) => void;
  onDragEnd: (x: number, y: number) => void;
  onConnectClick: () => void;
  onOpen: () => void;
  onRemove: () => void;
}

function dateLabel(node: PlacedNode['node']): string | null {
  if (node.tLabel) return node.tLabel;
  if (node.tStart !== null) return String(Math.floor(node.tStart));
  return null;
}

/** One node's box on a board — drag to reposition, click to select, double-click to open its full page. */
export function NodeCard({
  placement,
  mode,
  selected,
  pendingConnect,
  viewportScale,
  onSelect,
  onDragEnd,
  onConnectClick,
  onOpen,
  onRemove,
}: NodeCardProps) {
  const { node } = placement;
  const [pos, setPos] = useState({ x: placement.x, y: placement.y });
  const [dragging, setDragging] = useState(false);
  const dragState = useRef<{ pointerId: number; startClientX: number; startClientY: number; origX: number; origY: number } | null>(null);

  // Follow the server position when not actively dragging — never fight the
  // user's own in-progress drag.
  useEffect(() => {
    if (!dragging) setPos({ x: placement.x, y: placement.y });
  }, [placement.x, placement.y, dragging]);

  function handlePointerDown(e: React.PointerEvent) {
    if (mode === 'connect') {
      e.stopPropagation();
      onConnectClick();
      return;
    }
    e.stopPropagation();
    onSelect(e.shiftKey);
    dragState.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
    // Capture is a nice-to-have (keeps the drag tracking if the pointer
    // slides off the card) but must never gate the drag itself.
    try {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Fall back to plain bubbling — pointer move still works.
    }
  }

  function handlePointerMove(e: React.PointerEvent) {
    const d = dragState.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (!dragging) setDragging(true);
    const dx = (e.clientX - d.startClientX) / viewportScale;
    const dy = (e.clientY - d.startClientY) / viewportScale;
    setPos({ x: d.origX + dx, y: d.origY + dy });
  }

  function handlePointerUp(e: React.PointerEvent) {
    const d = dragState.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragState.current = null;
    setDragging(false);
    // Compute the final position from the event and the drag-start ref
    // (always fresh) rather than reading `pos` state — a pointerup that
    // lands in the same batch as the preceding pointermove (React 18
    // batches same-tick updates) can otherwise read `pos` before its last
    // setPos has flushed, silently dropping the final segment of the drag.
    const dx = (e.clientX - d.startClientX) / viewportScale;
    const dy = (e.clientY - d.startClientY) / viewportScale;
    const finalX = d.origX + dx;
    const finalY = d.origY + dy;
    setPos({ x: finalX, y: finalY });
    onDragEnd(finalX, finalY);
  }

  function handleDoubleClick(e: React.MouseEvent) {
    if (mode !== 'select') return;
    e.stopPropagation();
    onOpen();
  }

  const when = dateLabel(node);

  return (
    <div
      className={[
        'node-card',
        `node-card--${node.type}`,
        selected ? 'node-card--selected' : '',
        pendingConnect ? 'node-card--pending-connect' : '',
        dragging ? 'node-card--dragging' : '',
      ].filter(Boolean).join(' ')}
      style={{
        left: pos.x,
        top: pos.y,
        width: placement.w,
        height: placement.h,
        cursor: mode === 'connect' ? 'crosshair' : 'grab',
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={handleDoubleClick}
    >
      <span className="node-card__type">{NODE_TYPE_META[node.type].label}</span>
      <div className="node-card__title">{node.title}</div>
      {when && <span className="node-card__when">{when}</span>}
      {selected && mode === 'select' && (
        <button
          className="node-card__remove"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); onRemove(); }}
          title="Remove from this board (the node itself isn't deleted)"
        >
          ×
        </button>
      )}
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';

export interface Viewport {
  scale: number;
  x: number;
  y: number;
}

const MIN_SCALE = 0.2;
const MAX_SCALE = 3;

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

/**
 * Owns the single pan/zoom transform applied to the canvas content div.
 * Node cards and the edge layer render in canvas-local coordinates and let
 * this one CSS transform place them on screen.
 *
 * Zoom: Cmd/Ctrl+scroll (trackpad pinch arrives as a ctrl-flagged wheel
 * event in Chrome/Safari). Pan: plain trackpad scroll, or drag on empty
 * canvas background.
 */
export function useViewport(containerRef: React.RefObject<HTMLDivElement | null>) {
  const [viewport, setViewport] = useState<Viewport>({ scale: 1, x: 0, y: 0 });
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;

  const screenToCanvas = useCallback(
    (clientX: number, clientY: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      const v = viewportRef.current;
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - v.x) / v.scale,
        y: (clientY - rect.top - v.y) / v.scale,
      };
    },
    [containerRef],
  );

  const zoomAt = useCallback((clientX: number, clientY: number, factor: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setViewport((v) => {
      const cx = clientX - rect.left;
      const cy = clientY - rect.top;
      const newScale = clamp(v.scale * factor, MIN_SCALE, MAX_SCALE);
      const canvasX = (cx - v.x) / v.scale;
      const canvasY = (cy - v.y) / v.scale;
      return { scale: newScale, x: cx - canvasX * newScale, y: cy - canvasY * newScale };
    });
  }, [containerRef]);

  const zoomIn = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, 1.2);
  }, [containerRef, zoomAt]);

  const zoomOut = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, 1 / 1.2);
  }, [containerRef, zoomAt]);

  const resetView = useCallback(() => setViewport({ scale: 1, x: 0, y: 0 }), []);

  // Native listener, not React's onWheel: preventDefault is needed on every
  // event, and React's delegated wheel listener is passive by default,
  // which would otherwise print a console warning and fail to stop page
  // scroll.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const factor = Math.exp(-e.deltaY * 0.01);
        zoomAt(e.clientX, e.clientY, factor);
      } else {
        setViewport((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [containerRef, zoomAt]);

  // Drag-to-pan on empty background. Distinguished from a node-card drag by
  // the target check the caller does (see BoardPage) before starting this.
  const panState = useRef<{ startClientX: number; startClientY: number; origX: number; origY: number } | null>(null);
  const [panning, setPanning] = useState(false);

  const startPan = useCallback((clientX: number, clientY: number) => {
    panState.current = { startClientX: clientX, startClientY: clientY, origX: viewportRef.current.x, origY: viewportRef.current.y };
    setPanning(true);
  }, []);

  const continuePan = useCallback((clientX: number, clientY: number) => {
    const p = panState.current;
    if (!p) return;
    setViewport((v) => ({ ...v, x: p.origX + (clientX - p.startClientX), y: p.origY + (clientY - p.startClientY) }));
  }, []);

  const endPan = useCallback(() => {
    panState.current = null;
    setPanning(false);
  }, []);

  return { viewport, screenToCanvas, zoomIn, zoomOut, resetView, panning, startPan, continuePan, endPan };
}

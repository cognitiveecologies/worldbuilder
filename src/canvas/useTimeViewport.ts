import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * The horizontal pan/zoom transform for the timeline — one axis of time
 * (`pxPerYear`, `originYear`) rather than the board's 2D (x, y, scale).
 * Vertical movement through lanes is native scroll on the container, not
 * part of this transform, so it doesn't fight the browser's own scrolling.
 */
export interface TimeViewport {
  pxPerYear: number;
  /** The fractional year that lands at screen x = 0 (the container's left edge). */
  originYear: number;
}

const MIN_PX_PER_YEAR = 0.05;
const MAX_PX_PER_YEAR = 200000;

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

export function useTimeViewport(containerRef: React.RefObject<HTMLDivElement | null>, initial: TimeViewport) {
  const [viewport, setViewport] = useState(initial);
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;

  const yearToX = useCallback((year: number) => (year - viewportRef.current.originYear) * viewportRef.current.pxPerYear, []);
  const xToYear = useCallback((x: number) => viewportRef.current.originYear + x / viewportRef.current.pxPerYear, []);

  const zoomAt = useCallback((clientX: number, factor: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setViewport((v) => {
      const localX = clientX - rect.left;
      const yearAtCursor = v.originYear + localX / v.pxPerYear;
      const nextPxPerYear = clamp(v.pxPerYear * factor, MIN_PX_PER_YEAR, MAX_PX_PER_YEAR);
      return { pxPerYear: nextPxPerYear, originYear: yearAtCursor - localX / nextPxPerYear };
    });
  }, [containerRef]);

  const zoomIn = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    zoomAt(rect.left + rect.width / 2, 1.3);
  }, [containerRef, zoomAt]);

  const zoomOut = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    zoomAt(rect.left + rect.width / 2, 1 / 1.3);
  }, [containerRef, zoomAt]);

  const fitToDomain = useCallback((start: number, end: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    const width = rect?.width ?? 1000;
    const span = Math.max(end - start, 1 / 365);
    setViewport({ pxPerYear: clamp(width / span, MIN_PX_PER_YEAR, MAX_PX_PER_YEAR), originYear: start });
  }, [containerRef]);

  // Native listener so preventDefault reliably stops page/container scroll
  // during a zoom gesture (React's delegated wheel listener is passive).
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        zoomAt(e.clientX, Math.exp(-e.deltaY * 0.01));
      } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        // Horizontal trackpad scroll pans time; vertical scroll is left
        // alone so the container's native overflow-y handles lanes.
        e.preventDefault();
        setViewport((v) => ({ ...v, originYear: v.originYear - e.deltaX / v.pxPerYear }));
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [containerRef, zoomAt]);

  const panState = useRef<{ startClientX: number; origOriginYear: number } | null>(null);
  const [panning, setPanning] = useState(false);

  const startPan = useCallback((clientX: number) => {
    panState.current = { startClientX: clientX, origOriginYear: viewportRef.current.originYear };
    setPanning(true);
  }, []);

  const continuePan = useCallback((clientX: number) => {
    const p = panState.current;
    if (!p) return;
    setViewport((v) => ({ ...v, originYear: p.origOriginYear - (clientX - p.startClientX) / v.pxPerYear }));
  }, []);

  const endPan = useCallback(() => {
    panState.current = null;
    setPanning(false);
  }, []);

  return { viewport, yearToX, xToYear, zoomIn, zoomOut, fitToDomain, panning, startPan, continuePan, endPan };
}

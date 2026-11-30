import { useRef, useState } from 'react';
import { formatTick, pickTickUnit } from '../../shared/lib/timeScale.ts';

interface TimeScrubberProps {
  domain: { start: number; end: number };
  from: number | undefined;
  to: number | undefined;
  onChange: (from: number | undefined, to: number | undefined) => void;
}

type Handle = 'from' | 'to';

/**
 * A two-handle range slider over the world's dated span, wired to
 * NodeFilter.tFrom/tTo. Dragging either handle narrows the map's pin set —
 * clearing back to the full domain removes the filter entirely rather than
 * leaving a from/to pair that happens to equal the domain edges.
 */
export function TimeScrubber({ domain, from, to, onChange }: TimeScrubberProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<Handle | null>(null);

  const span = Math.max(domain.end - domain.start, 1 / 365);
  const lo = from ?? domain.start;
  const hi = to ?? domain.end;

  function yearToPct(year: number) {
    return ((year - domain.start) / span) * 100;
  }
  function clientXToYear(clientX: number): number {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return domain.start;
    const pct = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return domain.start + pct * span;
  }

  function commit(handle: Handle, year: number) {
    let nextLo = handle === 'from' ? Math.min(year, hi) : lo;
    let nextHi = handle === 'to' ? Math.max(year, lo) : hi;
    const nextFrom = nextLo <= domain.start ? undefined : nextLo;
    const nextTo = nextHi >= domain.end ? undefined : nextHi;
    onChange(nextFrom, nextTo);
  }

  function startDrag(handle: Handle) {
    return (e: React.PointerEvent) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(handle);
    };
  }

  function handleMove(e: React.PointerEvent) {
    if (!dragging) return;
    commit(dragging, clientXToYear(e.clientX));
  }

  function handleUp() {
    setDragging(null);
  }

  const unit = pickTickUnit((trackRef.current?.getBoundingClientRect().width ?? 400) / span, 40);

  return (
    <div className="time-scrubber">
      <span className="time-scrubber__label">{formatTick(domain.start, unit)}</span>
      <div
        ref={trackRef}
        className="time-scrubber__track"
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleUp}
      >
        <div className="time-scrubber__rail" />
        <div
          className="time-scrubber__range"
          style={{ left: `${yearToPct(lo)}%`, width: `${Math.max(yearToPct(hi) - yearToPct(lo), 0)}%` }}
        />
        <button
          type="button"
          className="time-scrubber__handle"
          style={{ left: `${yearToPct(lo)}%` }}
          onPointerDown={startDrag('from')}
          title={formatTick(lo, unit)}
          aria-label="Start of visible range"
        />
        <button
          type="button"
          className="time-scrubber__handle"
          style={{ left: `${yearToPct(hi)}%` }}
          onPointerDown={startDrag('to')}
          title={formatTick(hi, unit)}
          aria-label="End of visible range"
        />
      </div>
      <span className="time-scrubber__label">{formatTick(domain.end, unit)}</span>
      <span className="time-scrubber__current">{formatTick(lo, unit)} – {formatTick(hi, unit)}</span>
      {(from !== undefined || to !== undefined) && (
        <button type="button" className="time-scrubber__reset" onClick={() => onChange(undefined, undefined)}>
          reset
        </button>
      )}
    </div>
  );
}

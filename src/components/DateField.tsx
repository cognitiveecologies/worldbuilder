import { useEffect, useState } from 'react';
import { parseFuzzyDate, type FuzzyDate } from '../../shared/lib/fuzzyDate.ts';

interface DateFieldProps {
  value: FuzzyDate;
  onCommit: (parsed: FuzzyDate) => void;
}

function formatPreview(fd: FuzzyDate): string {
  if (fd.tPrecision === 'unknown' || fd.tStart === null) {
    return 'no date detected — saved as text only, for display';
  }
  const start = Math.floor(fd.tStart);
  const end = fd.tEnd !== null ? Math.floor(fd.tEnd) : start;
  const range = end > start + 1 ? `${start}–${end}` : String(start);
  return `${range} · ${fd.tPrecision}`;
}

/**
 * A single free-text "when" field ("the 1890s", "spring 1912", "after the
 * flood") with a live parse preview, backed by shared/lib/fuzzyDate.ts — the
 * same parser the server's filters and the timeline read against, so what
 * you see previewed here is exactly what ends up sortable.
 */
export function DateField({ value, onCommit }: DateFieldProps) {
  const [draft, setDraft] = useState(value.tLabel ?? '');

  useEffect(() => { setDraft(value.tLabel ?? ''); }, [value.tLabel]);

  const preview = draft.trim() ? parseFuzzyDate(draft) : null;

  return (
    <div className="date-field">
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft.trim() !== (value.tLabel ?? '')) onCommit(parseFuzzyDate(draft));
        }}
        placeholder="when? e.g. the 1890s, spring 1912, after the flood"
      />
      {preview && <span className="date-field__preview">{formatPreview(preview)}</span>}
    </div>
  );
}

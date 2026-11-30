import { useEffect, useState } from 'react';
import { renderMarkdownPreview } from '../lib/markdown.ts';

interface MarkdownBodyProps {
  value: string;
  onCommit: (value: string) => void;
}

/** A textarea with a live-preview toggle. Saves on blur — no separate Save button for prose. */
export function MarkdownBody({ value, onCommit }: MarkdownBodyProps) {
  const [draft, setDraft] = useState(value);
  const [previewing, setPreviewing] = useState(false);

  // The node can change under us (navigating between pages reuses this
  // component) — resync the draft whenever the saved value changes.
  useEffect(() => { setDraft(value); }, [value]);

  return (
    <div className="markdown-body">
      <div className="markdown-body__tabs">
        <button type="button" className={previewing ? '' : 'active'} onClick={() => setPreviewing(false)}>Write</button>
        <button type="button" className={previewing ? 'active' : ''} onClick={() => setPreviewing(true)}>Preview</button>
      </div>
      {previewing ? (
        // renderMarkdownPreview escapes all input HTML before formatting it — see src/lib/markdown.ts
        <div className="markdown-body__preview" dangerouslySetInnerHTML={{ __html: renderMarkdownPreview(draft) }} />
      ) : (
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => { if (draft !== value) onCommit(draft); }}
          placeholder="Notes, brainstorming, whatever this is…"
          rows={10}
        />
      )}
    </div>
  );
}

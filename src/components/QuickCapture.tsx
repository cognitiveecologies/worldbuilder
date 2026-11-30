import { useEffect, useRef, useState } from 'react';
import { useCreateNode } from '../lib/hooks.ts';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;
}

/**
 * A global thought-capture box: press "n" anywhere the app has focus to open
 * it, type, Cmd/Ctrl+Enter to save. Time, place, layer, and links are all
 * skippable here on purpose — they're addable later from the node's own
 * page. This is "type a thought, hit save," nothing else required.
 *
 * A true system-wide hotkey isn't available to a browser app — this only
 * fires while the app window is focused. For capture from anywhere on the
 * Mac, point a Raycast quicklink or a Shortcuts action at this app's origin
 * with `?capture=1`, which opens the box on load (see the effect below).
 */
export function QuickCapture() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const createNode = useCreateNode();

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('capture') === '1') setOpen(true);
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (open) {
        if (e.key === 'Escape') { setOpen(false); setDraft(''); }
        return;
      }
      if (e.key === 'n' && !e.metaKey && !e.ctrlKey && !e.altKey && !isEditableTarget(e.target)) {
        e.preventDefault();
        setOpen(true);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    if (open) textareaRef.current?.focus();
  }, [open]);

  if (!open) {
    return (
      <button className="capture-fab" onClick={() => setOpen(true)} title="Quick capture (n)">
        +
      </button>
    );
  }

  function save() {
    const trimmed = draft.trim();
    if (!trimmed) { setOpen(false); return; }
    const [firstLine, ...rest] = trimmed.split('\n');
    createNode.mutate({ type: 'thought', title: firstLine.slice(0, 200), body: rest.join('\n').trim() });
    setDraft('');
    setOpen(false);
  }

  return (
    <div className="capture-overlay" onClick={() => { setOpen(false); setDraft(''); }}>
      <div className="capture-box" onClick={(e) => e.stopPropagation()}>
        <textarea
          ref={textareaRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="What's on your mind? First line becomes the title."
          rows={5}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') save();
          }}
        />
        <div className="capture-box__footer">
          <span className="capture-box__hint">⌘Enter to save · Esc to cancel</span>
          <button onClick={save} disabled={!draft.trim() || createNode.isPending}>Save</button>
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react';

interface TagEditorProps {
  tags: string[];
  onChange: (tags: string[]) => void;
  suggestions?: string[];
}

export function TagEditor({ tags, onChange, suggestions = [] }: TagEditorProps) {
  const [draft, setDraft] = useState('');

  function addTag() {
    const name = draft.trim();
    if (!name || tags.includes(name)) { setDraft(''); return; }
    onChange([...tags, name]);
    setDraft('');
  }

  function removeTag(name: string) {
    onChange(tags.filter((t) => t !== name));
  }

  return (
    <div className="tag-editor">
      {tags.map((t) => (
        <span key={t} className="tag-pill">
          #{t}
          <button type="button" onClick={() => removeTag(t)} aria-label={`Remove tag ${t}`}>×</button>
        </span>
      ))}
      {/* A lone-input form's implicit Enter-to-submit is unreliable without a
          submit button present, so Enter is handled directly here rather
          than relying on onSubmit. */}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTag(); } }}
        placeholder="add tag…"
        list="tag-suggestions"
      />
      <datalist id="tag-suggestions">
        {suggestions.filter((s) => !tags.includes(s)).map((s) => <option key={s} value={s} />)}
      </datalist>
    </div>
  );
}

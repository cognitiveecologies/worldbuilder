import { useState } from 'react';
import { useNodes } from '../lib/hooks.ts';
import { NODE_TYPE_META, type NodeType, type WorldNode } from '../../shared/types.ts';

interface NodePickerProps {
  onSelect: (node: WorldNode) => void;
  typeFilter?: NodeType;
  excludeId?: string;
  placeholder?: string;
}

/** A search-as-you-type node combobox — reused for linking two nodes and for a place field. */
export function NodePicker({ onSelect, typeFilter, excludeId, placeholder = 'search nodes…' }: NodePickerProps) {
  const [query, setQuery] = useState('');
  const active = query.trim().length > 0;
  const { data: results } = useNodes(
    { q: query, type: typeFilter, limit: 8 },
    { enabled: active },
  );
  const filtered = (results ?? []).filter((n) => n.id !== excludeId);

  return (
    <div className="node-picker">
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={placeholder}
      />
      {active && filtered.length > 0 && (
        <ul className="node-picker__results">
          {filtered.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => {
                  onSelect(n);
                  setQuery('');
                }}
              >
                <span className="node-picker__type">{NODE_TYPE_META[n.type].label}</span> {n.title}
              </button>
            </li>
          ))}
        </ul>
      )}
      {active && filtered.length === 0 && results && (
        <div className="node-picker__empty">no matches</div>
      )}
    </div>
  );
}

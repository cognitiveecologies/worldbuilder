import { useState } from 'react';
import { Link } from 'react-router-dom';
import { NodePicker } from './NodePicker.tsx';
import { NODE_TYPE_META, REL_SUGGESTIONS, type NodeBacklink, type WorldNode } from '../../shared/types.ts';

interface ConnectionsPanelProps {
  node: WorldNode;
  backlinks: NodeBacklink[];
  onCreate: (fromNode: string, toNode: string, rel: string) => void;
  onDelete: (edgeId: string) => void;
}

/**
 * Both the typed-link editor (add a connection to another node) and the
 * auto-generated backlinks list live here — they're the same UI region: add
 * a connection, see the connections. `rel` is free text (see REL_SUGGESTIONS
 * in shared/types.ts) so the vocabulary can grow with the world.
 */
export function ConnectionsPanel({ node, backlinks, onCreate, onDelete }: ConnectionsPanelProps) {
  const [target, setTarget] = useState<WorldNode | null>(null);
  const [rel, setRel] = useState('mentions');

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!target || !rel.trim()) return;
    onCreate(node.id, target.id, rel.trim());
    setTarget(null);
    setRel('mentions');
  }

  return (
    <section className="panel">
      <h3>Connections</h3>

      {backlinks.length === 0 && <p className="panel__empty">Nothing linked yet.</p>}
      <ul className="backlinks">
        {backlinks.map(({ edge, other, direction }) => (
          <li key={edge.id}>
            <span className="backlinks__arrow">{direction === 'outgoing' ? '→' : '←'}</span>
            <span className="backlinks__rel">{edge.rel}</span>
            <span className="badge">{NODE_TYPE_META[other.type].label}</span>
            <Link to={`/nodes/${other.id}`}>{other.title}</Link>
            {edge.origin === 'suggested' && !edge.confirmed && <span className="badge badge--ghost">suggested</span>}
            <button type="button" className="backlinks__remove" onClick={() => onDelete(edge.id)} aria-label="Remove connection">×</button>
          </li>
        ))}
      </ul>

      <form className="connections-form" onSubmit={submit}>
        {target ? (
          <span className="tag-pill">
            {target.title}
            <button type="button" onClick={() => setTarget(null)} aria-label="Clear selected node">×</button>
          </span>
        ) : (
          <NodePicker onSelect={setTarget} excludeId={node.id} placeholder="link to…" />
        )}
        <input
          value={rel}
          onChange={(e) => setRel(e.target.value)}
          placeholder="relationship"
          list="rel-suggestions"
        />
        <datalist id="rel-suggestions">
          {REL_SUGGESTIONS.map((r) => <option key={r.rel} value={r.rel} />)}
        </datalist>
        <button type="submit" disabled={!target || !rel.trim()}>Connect</button>
      </form>
    </section>
  );
}

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FilterBar } from '../components/FilterBar.tsx';
import { useCreateNode, useEras, useLayers, useNodes, useTags } from '../lib/hooks.ts';
import { NODE_TYPE_META, NODE_TYPES, type NodeFilter, type WorldNode } from '../../shared/types.ts';

function dateLabel(node: WorldNode): string {
  if (node.tLabel) return node.tLabel;
  if (node.tStart !== null) return String(Math.floor(node.tStart));
  return '—';
}

/**
 * The table view — the fallback every other view (canvas, map, timeline,
 * graph) can degrade to, and for now, in Phase 1, the only browsing surface
 * there is.
 */
export function NodesTable() {
  const [filter, setFilter] = useState<NodeFilter>({});
  const navigate = useNavigate();

  const { data: nodes, isPending } = useNodes(filter);
  const { data: tags = [] } = useTags();
  const { data: layers = [] } = useLayers();
  const { data: eras = [] } = useEras();
  const createNode = useCreateNode();

  function newNode(type: (typeof NODE_TYPES)[number]) {
    createNode.mutate(
      { type, title: `Untitled ${NODE_TYPE_META[type].label.toLowerCase()}` },
      { onSuccess: (node) => navigate(`/nodes/${node.id}`) },
    );
  }

  return (
    <div className="nodes-table">
      <div className="nodes-table__new">
        <span>New:</span>
        {NODE_TYPES.map((t) => (
          <button key={t} onClick={() => newNode(t)} disabled={createNode.isPending}>
            {NODE_TYPE_META[t].label}
          </button>
        ))}
      </div>

      <FilterBar filter={filter} onChange={setFilter} tags={tags} layers={layers} eras={eras} />

      {isPending && <p className="status">loading…</p>}
      {nodes && nodes.length === 0 && <p className="status">Nothing matches yet.</p>}
      {nodes && nodes.length > 0 && (
        <table className="table">
          <thead>
            <tr>
              <th>Title</th>
              <th>Type</th>
              <th>When</th>
              <th>Tags</th>
            </tr>
          </thead>
          <tbody>
            {nodes.map((node) => (
              <tr key={node.id} onClick={() => navigate(`/nodes/${node.id}`)}>
                <td>{node.title}</td>
                <td><span className="badge">{NODE_TYPE_META[node.type].label}</span></td>
                <td className="ink-dim">{dateLabel(node)}</td>
                <td>{node.tags.map((t) => <span key={t} className="tag-pill tag-pill--static">#{t}</span>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

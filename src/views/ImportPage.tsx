import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { NodePicker } from '../components/NodePicker.tsx';
import { api } from '../lib/api.ts';
import { useBulkClassify } from '../lib/hooks.ts';
import { NODE_TYPE_META, NODE_TYPES, type BulkImportNodeRef, type NodeType } from '../../shared/types.ts';

interface ReviewRow {
  include: boolean;
  type: NodeType;
  title: string;
  body: string;
  possibleDuplicate: (BulkImportNodeRef & { score: number }) | null;
  /** Suggested-by-AI parents plus anything added manually via the picker, deduped by nodeId. */
  parentOptions: BulkImportNodeRef[];
  selectedParentIds: Set<string>;
}

/**
 * "Paste a big list of stuff and it sorts itself" — a big textarea feeds
 * POST /api/ai/bulk-classify, which splits the paste into candidate items
 * and classifies each. Nothing is written to the world until this page's
 * own review pass is confirmed: every row is editable, possible duplicates
 * are flagged (not blocked), and a 'thought' row's parent links are chosen
 * here before Create fires the same POST /api/nodes and POST /api/edges any
 * other node creation uses.
 */
export function ImportPage() {
  const qc = useQueryClient();
  const bulkClassify = useBulkClassify();

  const [text, setText] = useState('');
  const [rows, setRows] = useState<ReviewRow[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [createdCount, setCreatedCount] = useState<number | null>(null);

  function classify() {
    const trimmed = text.trim();
    if (!trimmed) return;
    setCreatedCount(null);
    bulkClassify.mutate(trimmed, {
      onSuccess: (result) => {
        setRows(
          result.candidates.map((c) => ({
            include: true,
            type: c.type,
            title: c.title,
            body: c.body,
            possibleDuplicate: c.possibleDuplicate,
            parentOptions: c.suggestedParents,
            selectedParentIds: new Set(c.suggestedParents.map((p) => p.nodeId)),
          })),
        );
      },
    });
  }

  function updateRow(i: number, patch: Partial<ReviewRow>) {
    setRows((prev) => prev && prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  }

  function toggleParent(i: number, nodeId: string) {
    setRows((prev) =>
      prev &&
      prev.map((r, idx) => {
        if (idx !== i) return r;
        const next = new Set(r.selectedParentIds);
        if (next.has(nodeId)) next.delete(nodeId);
        else next.add(nodeId);
        return { ...r, selectedParentIds: next };
      }),
    );
  }

  function addManualParent(i: number, ref: BulkImportNodeRef) {
    setRows((prev) =>
      prev &&
      prev.map((r, idx) => {
        if (idx !== i) return r;
        const parentOptions = r.parentOptions.some((p) => p.nodeId === ref.nodeId)
          ? r.parentOptions
          : [...r.parentOptions, ref];
        return { ...r, parentOptions, selectedParentIds: new Set(r.selectedParentIds).add(ref.nodeId) };
      }),
    );
  }

  async function createAll() {
    if (!rows) return;
    setCreating(true);
    let count = 0;
    try {
      for (const row of rows) {
        if (!row.include || !row.title.trim()) continue;
        const node = await api.createNode({ type: row.type, title: row.title.trim(), body: row.body });
        if (row.type === 'thought') {
          for (const parentId of row.selectedParentIds) {
            await api.createEdge({ fromNode: node.id, toNode: parentId, rel: 'mentions' });
          }
        }
        count += 1;
      }
    } finally {
      setCreating(false);
    }
    qc.invalidateQueries({ queryKey: ['nodes'] });
    qc.invalidateQueries({ queryKey: ['edges'] });
    qc.invalidateQueries({ queryKey: ['tags'] });
    setCreatedCount(count);
    setRows(null);
    setText('');
  }

  const includedCount = rows?.filter((r) => r.include).length ?? 0;

  return (
    <div className="import-page">
      <h2>Import</h2>
      <p className="import-page__hint">
        Paste a big block of scattered notes — thoughts, character bits, event ideas, place
        descriptions — and Claude splits it into items and sorts each into a type. Nothing is saved
        until you review and confirm below.
      </p>

      <section className="panel">
        <textarea
          className="import-page__paste"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste anything — a running list of ideas, a brain dump, half-formed character notes…"
          rows={8}
        />
        <div className="import-page__actions">
          <button type="button" onClick={classify} disabled={!text.trim() || bulkClassify.isPending}>
            {bulkClassify.isPending ? 'Sorting…' : 'Sort into items'}
          </button>
          {createdCount !== null && (
            <span className="status status--ok">
              Created {createdCount} node{createdCount === 1 ? '' : 's'}.
            </span>
          )}
        </div>
        {bulkClassify.isError && <p className="status status--error">{(bulkClassify.error as Error).message}</p>}
      </section>

      {rows && rows.length === 0 && (
        <p className="panel__empty">Nothing came back — try pasting something with more content.</p>
      )}

      {rows && rows.length > 0 && (
        <section className="panel">
          <div className="panel__header">
            <h3>Review ({rows.length} item{rows.length === 1 ? '' : 's'})</h3>
            <button type="button" onClick={createAll} disabled={creating || includedCount === 0}>
              {creating ? 'Creating…' : `Create ${includedCount} node${includedCount === 1 ? '' : 's'}`}
            </button>
          </div>

          <ul className="import-rows">
            {rows.map((row, i) => (
              <li key={i} className={`import-row ${row.include ? '' : 'import-row--excluded'}`}>
                <div className="import-row__main">
                  <input
                    type="checkbox"
                    checked={row.include}
                    onChange={(e) => updateRow(i, { include: e.target.checked })}
                    aria-label="Include this item"
                  />
                  <select value={row.type} onChange={(e) => updateRow(i, { type: e.target.value as NodeType })}>
                    {NODE_TYPES.map((t) => (
                      <option key={t} value={t}>{NODE_TYPE_META[t].label}</option>
                    ))}
                  </select>
                  <input
                    className="import-row__title"
                    value={row.title}
                    onChange={(e) => updateRow(i, { title: e.target.value })}
                  />
                </div>
                <textarea
                  className="import-row__body"
                  value={row.body}
                  onChange={(e) => updateRow(i, { body: e.target.value })}
                  rows={2}
                />

                {row.possibleDuplicate && (
                  <p className="import-row__dup">
                    {/* Plain <a target="_blank">, not <Link> — a react-router navigation here would
                        discard this whole unsaved review pass, which is exactly what checking a
                        possible duplicate shouldn't risk. */}
                    might already exist: <a href={`/nodes/${row.possibleDuplicate.nodeId}`} target="_blank" rel="noreferrer">
                      {row.possibleDuplicate.title}
                    </a> ({Math.round(row.possibleDuplicate.score * 100)}% match)
                  </p>
                )}

                {row.type === 'thought' && (
                  <div className="import-row__parents">
                    <span className="import-row__parents-label">pertains to:</span>
                    {row.parentOptions.length === 0 && (
                      <span className="import-row__parents-empty">nothing matched — link manually if it belongs somewhere</span>
                    )}
                    {row.parentOptions.map((p) => (
                      <label key={p.nodeId} className="tag-pill tag-pill--static">
                        <input
                          type="checkbox"
                          checked={row.selectedParentIds.has(p.nodeId)}
                          onChange={() => toggleParent(i, p.nodeId)}
                        />
                        {NODE_TYPE_META[p.type].label}: {p.title}
                      </label>
                    ))}
                    <NodePicker
                      placeholder="+ link to…"
                      onSelect={(n) => addManualParent(i, { nodeId: n.id, title: n.title, type: n.type })}
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

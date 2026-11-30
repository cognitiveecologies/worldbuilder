import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { EdgeLayer } from '../canvas/EdgeLayer.tsx';
import { NodeCard, type CanvasMode } from '../canvas/NodeCard.tsx';
import { useViewport } from '../canvas/useViewport.ts';
import { FilterBar } from '../components/FilterBar.tsx';
import { NodePicker } from '../components/NodePicker.tsx';
import { useBoardDetail, useBoardMutations, useEras, useLayers, useTags } from '../lib/hooks.ts';
import { nodeMatchesFilter } from '../lib/nodeFilter.ts';
import { REL_SUGGESTIONS, type Edge, type NodeFilter, type WorldNode } from '../../shared/types.ts';

export function BoardPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);

  const { data: detail, isPending } = useBoardDetail(id);
  const { data: tags = [] } = useTags();
  const { data: layers = [] } = useLayers();
  const { data: eras = [] } = useEras();
  const m = useBoardMutations(id);
  const { viewport, screenToCanvas, zoomIn, zoomOut, resetView, panning, startPan, continuePan, endPan } = useViewport(containerRef);

  const [title, setTitle] = useState('');
  useEffect(() => { if (detail) setTitle(detail.board.name); }, [detail]);

  const [mode, setMode] = useState<CanvasMode>('select');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedEdge, setSelectedEdge] = useState<Edge | null>(null);
  const [pendingConnectFrom, setPendingConnectFrom] = useState<string | null>(null);
  const [relPrompt, setRelPrompt] = useState<{ from: string; to: string } | null>(null);
  const [relDraft, setRelDraft] = useState('mentions');
  const [showPicker, setShowPicker] = useState(false);
  const [filter, setFilter] = useState<NodeFilter>({});

  if (isPending || !detail) return <p className="status">loading…</p>;

  function handleModeChange(next: CanvasMode) {
    setMode(next);
    setPendingConnectFrom(null);
    setRelPrompt(null);
  }

  function handleSelect(nodeId: string, additive: boolean) {
    setSelectedEdge(null);
    setSelectedIds((prev) => {
      if (!additive) return new Set([nodeId]);
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId); else next.add(nodeId);
      return next;
    });
  }

  function handleConnectClick(nodeId: string) {
    if (!pendingConnectFrom) {
      setPendingConnectFrom(nodeId);
    } else if (pendingConnectFrom === nodeId) {
      setPendingConnectFrom(null);
    } else {
      setRelPrompt({ from: pendingConnectFrom, to: nodeId });
      setRelDraft('mentions');
      setPendingConnectFrom(null);
    }
  }

  function handleBackgroundPointerDown(e: React.PointerEvent) {
    if (e.target !== e.currentTarget) return; // a card handled its own event and stopped propagation
    setSelectedIds(new Set());
    setSelectedEdge(null);
    setPendingConnectFrom(null);
    startPan(e.clientX, e.clientY);
  }

  function handleBackgroundDoubleClick(e: React.MouseEvent) {
    if (e.target !== e.currentTarget || mode !== 'select') return;
    const { x, y } = screenToCanvas(e.clientX, e.clientY);
    m.createAndPlaceNode.mutate({ type: 'thought', title: 'Untitled thought', x: x - 100, y: y - 40 });
  }

  function addNodeAtCenter(node: WorldNode) {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const { x, y } = screenToCanvas(rect.left + rect.width / 2, rect.top + rect.height / 2);
    m.addExistingNode.mutate({ nodeId: node.id, x: x - 100, y: y - 40 });
    setShowPicker(false);
  }

  const dimSet = new Set(
    detail.placements.filter((p) => !nodeMatchesFilter(p.node, filter, { eras, edges: detail.edges })).map((p) => p.nodeId),
  );

  return (
    <div className="board-page">
      <div className="board-page__toolbar">
        <input
          className="board-page__title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => { if (title.trim() && title !== detail.board.name) m.renameBoard.mutate(title.trim()); }}
        />
        <div className="board-page__modes">
          <button className={mode === 'select' ? 'active' : ''} onClick={() => handleModeChange('select')}>Select</button>
          <button className={mode === 'connect' ? 'active' : ''} onClick={() => handleModeChange('connect')}>
            Connect{pendingConnectFrom ? '… pick target' : ''}
          </button>
        </div>
        <div className="board-page__zoom">
          <button onClick={zoomOut} title="Zoom out">−</button>
          <button onClick={resetView} title="Reset view">{Math.round(viewport.scale * 100)}%</button>
          <button onClick={zoomIn} title="Zoom in">+</button>
        </div>
        <div className="board-page__add">
          <button onClick={() => setShowPicker((v) => !v)}>+ Add node</button>
          {showPicker && (
            <div className="board-page__add-picker">
              <NodePicker onSelect={addNodeAtCenter} placeholder="search nodes to add…" />
            </div>
          )}
        </div>
      </div>

      <FilterBar filter={filter} onChange={setFilter} tags={tags} layers={layers} eras={eras} />

      <div
        className={`board-canvas ${panning ? 'board-canvas--panning' : ''}`}
        ref={containerRef}
        onPointerDown={handleBackgroundPointerDown}
        onPointerMove={(e) => { if (panning) continuePan(e.clientX, e.clientY); }}
        onPointerUp={endPan}
        onPointerCancel={endPan}
        onDoubleClick={handleBackgroundDoubleClick}
      >
        <div
          className="board-canvas__content"
          style={{ transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})` }}
        >
          <EdgeLayer
            placements={detail.placements}
            edges={detail.edges}
            selectedEdgeId={selectedEdge?.id ?? null}
            onSelectEdge={(edge) => { setSelectedEdge(edge); setSelectedIds(new Set()); }}
          />
          {detail.placements.map((p) => (
            <div key={p.id} style={{ opacity: dimSet.has(p.nodeId) ? 0.3 : 1 }}>
              <NodeCard
                placement={p}
                mode={mode}
                selected={selectedIds.has(p.nodeId)}
                pendingConnect={p.nodeId === pendingConnectFrom}
                viewportScale={viewport.scale}
                onSelect={(additive) => handleSelect(p.nodeId, additive)}
                onDragEnd={(x, y) => m.movePlacement.mutate({ id: p.id, input: { x, y } })}
                onConnectClick={() => handleConnectClick(p.nodeId)}
                onOpen={() => navigate(`/nodes/${p.nodeId}`)}
                onRemove={() => { m.removeFromBoard.mutate(p.id); setSelectedIds(new Set()); }}
              />
            </div>
          ))}
        </div>
      </div>

      {selectedEdge && (
        <div className="edge-inspector">
          <span>{selectedEdge.rel}{!selectedEdge.confirmed ? ' (suggested)' : ''}</span>
          {!selectedEdge.confirmed && (
            <button onClick={() => { m.updateEdge.mutate({ id: selectedEdge.id, input: { confirmed: true } }); setSelectedEdge(null); }}>
              Accept
            </button>
          )}
          <button onClick={() => { m.deleteEdge.mutate(selectedEdge.id); setSelectedEdge(null); }}>Remove</button>
          <button onClick={() => setSelectedEdge(null)}>Close</button>
        </div>
      )}

      {relPrompt && (
        <div className="rel-prompt">
          <span>relationship</span>
          <input
            value={relDraft}
            onChange={(e) => setRelDraft(e.target.value)}
            list="board-rel-suggestions"
            autoFocus
          />
          <datalist id="board-rel-suggestions">
            {REL_SUGGESTIONS.map((r) => <option key={r.rel} value={r.rel} />)}
          </datalist>
          <button
            disabled={!relDraft.trim()}
            onClick={() => {
              m.createEdge.mutate({ fromNode: relPrompt.from, toNode: relPrompt.to, rel: relDraft.trim() });
              setRelPrompt(null);
            }}
          >
            Connect
          </button>
          <button onClick={() => setRelPrompt(null)}>Cancel</button>
        </div>
      )}
    </div>
  );
}

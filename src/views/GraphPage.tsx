import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, type Simulation, type SimulationNodeDatum } from 'd3-force';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useViewport } from '../canvas/useViewport.ts';
import { FilterBar } from '../components/FilterBar.tsx';
import { useEdges, useEras, useLayers, useNodes, useTags } from '../lib/hooks.ts';
import { nodeMatchesFilter } from '../lib/nodeFilter.ts';
import { NODE_TYPE_META, type Edge, type NodeFilter, type NodeType, type WorldNode } from '../../shared/types.ts';

/** Mirrors the --type-* custom properties in styles.css — kept in sync by hand since canvas 2D can't read CSS variables per draw call. */
const TYPE_COLORS: Record<NodeType, string> = {
  thought: '#9b93b8',
  event: '#5fb3c9',
  character: '#c8973f',
  place: '#7fae6a',
  concept: '#a087d6',
  strand: '#d4826a',
};

interface SimNode extends SimulationNodeDatum {
  id: string;
  node: WorldNode;
}

interface SimLink {
  source: string | SimNode;
  target: string | SimNode;
  edge: Edge;
}

const NODE_RADIUS = 8;

export function GraphPage() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { viewport, screenToCanvas, zoomIn, zoomOut, resetView, panning, startPan, continuePan, endPan } = useViewport(containerRef);

  const [filter, setFilter] = useState<NodeFilter>({});
  const { data: allNodes = [] } = useNodes({ ...filter, limit: 1000 });
  const { data: allEdges = [] } = useEdges();
  const { data: tags = [] } = useTags();
  const { data: layers = [] } = useLayers();
  const { data: eras = [] } = useEras();
  const navigate = useNavigate();

  const [focused, setFocused] = useState<{ node: WorldNode; screenX: number; screenY: number } | null>(null);

  const simRef = useRef<Simulation<SimNode, SimLink> | null>(null);
  const simNodesRef = useRef<Map<string, SimNode>>(new Map());
  const linksRef = useRef<SimLink[]>([]);
  const draggingRef = useRef<{ id: string; moved: boolean; pointerId: number } | null>(null);
  // Measured via ResizeObserver rather than a synchronous getBoundingClientRect()
  // inside an effect — reading the rect at mount time can catch the flex
  // container mid-layout (width/height still near their CSS min-* fallback),
  // which would center the whole graph near the corner instead of the middle.
  const sizeRef = useRef({ width: 800, height: 600 });

  const visibleNodes = allNodes.filter((n) => nodeMatchesFilter(n, filter, { eras, edges: allEdges }));

  // Create the simulation once; everything after this mutates it in place so
  // node positions survive filter changes instead of re-laying-out from
  // scratch every time.
  useEffect(() => {
    const sim = forceSimulation<SimNode, SimLink>([])
      .force('charge', forceManyBody().strength(-220))
      .force('collide', forceCollide(NODE_RADIUS + 28))
      .force('link', forceLink<SimNode, SimLink>([]).id((d) => d.id).distance(90).strength(0.4))
      .force('center', forceCenter(sizeRef.current.width / 2, sizeRef.current.height / 2))
      .on('tick', draw);
    simRef.current = sim;
    return () => { sim.stop(); };
    // Deliberately empty deps — everything the tick handler needs is read
    // through refs, and re-running this would recreate the simulation.
  }, []);

  // Keep sizeRef current and re-center + gently reheat whenever the panel's
  // actual size changes (including the first real layout pass after mount).
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width < 10 || height < 10) return; // still mid-layout; wait for a real size
      sizeRef.current = { width, height };
      const sim = simRef.current;
      if (!sim) return;
      (sim.force('center') as ReturnType<typeof forceCenter<SimNode>>).x(width / 2).y(height / 2);
      sim.alpha(0.3).restart();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Reconcile the simulation's node set with whichever nodes currently pass
  // the filter — add newcomers near the center, drop nodes that no longer
  // match, and only reheat the layout if the membership actually changed
  // (so an unrelated re-render doesn't jostle an already-settled graph).
  useEffect(() => {
    const sim = simRef.current;
    if (!sim) return;
    const map = simNodesRef.current;
    const visibleIds = new Set(visibleNodes.map((n) => n.id));
    let changed = false;

    for (const id of [...map.keys()]) {
      if (!visibleIds.has(id)) { map.delete(id); changed = true; }
    }
    const { width, height } = sizeRef.current;
    const cx = width / 2;
    const cy = height / 2;
    for (const node of visibleNodes) {
      const existing = map.get(node.id);
      if (existing) {
        existing.node = node; // keep title/tags/etc. fresh without resetting position
      } else {
        map.set(node.id, { id: node.id, node, x: cx + (Math.random() - 0.5) * 40, y: cy + (Math.random() - 0.5) * 40 });
        changed = true;
      }
    }

    const links: SimLink[] = allEdges
      .filter((e) => visibleIds.has(e.fromNode) && visibleIds.has(e.toNode))
      .map((e) => ({ source: e.fromNode, target: e.toNode, edge: e }));
    linksRef.current = links;

    sim.nodes([...map.values()]);
    (sim.force('link') as ReturnType<typeof forceLink<SimNode, SimLink>>).links(links);
    if (changed) sim.alpha(0.6).restart();
    draw();
    // The real dependency is which node ids are visible, not the array
    // identity — visibleNodes/allEdges are recomputed every render.
  }, [visibleNodes.map((n) => n.id).join(','), allEdges.length]);

  function draw() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (canvas.width !== rect.width * dpr || canvas.height !== rect.height * dpr) {
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    ctx.save();
    ctx.translate(viewport.x, viewport.y);
    ctx.scale(viewport.scale, viewport.scale);

    const focusedId = focused?.node.id ?? null;
    const neighborIds = new Set<string>();
    if (focusedId) {
      for (const l of linksRef.current) {
        const s = typeof l.source === 'string' ? l.source : l.source.id;
        const t = typeof l.target === 'string' ? l.target : l.target.id;
        if (s === focusedId) neighborIds.add(t);
        if (t === focusedId) neighborIds.add(s);
      }
    }
    const dim = (id: string) => focusedId !== null && id !== focusedId && !neighborIds.has(id);

    // Edges
    for (const l of linksRef.current) {
      const s = typeof l.source === 'string' ? undefined : l.source;
      const t = typeof l.target === 'string' ? undefined : l.target;
      if (!s || !t || s.x === undefined || t.x === undefined) continue;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y!);
      ctx.lineTo(t.x, t.y!);
      const ghost = !l.edge.confirmed;
      ctx.strokeStyle = '#c8973f';
      ctx.globalAlpha = (ghost ? 0.35 : 0.8) * (dim(s.id) || dim(t.id) ? 0.15 : 1);
      ctx.lineWidth = 1.2;
      ctx.setLineDash(ghost ? [4, 4] : []);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Nodes
    for (const n of simNodesRef.current.values()) {
      if (n.x === undefined || n.y === undefined) continue;
      const isFocused = n.id === focusedId;
      ctx.globalAlpha = dim(n.id) ? 0.2 : 1;
      ctx.beginPath();
      ctx.arc(n.x, n.y, isFocused ? NODE_RADIUS + 2 : NODE_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = TYPE_COLORS[n.node.type];
      ctx.fill();
      if (isFocused || n.fx !== null && n.fx !== undefined) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ece7f5';
        ctx.stroke();
      }
      ctx.globalAlpha = dim(n.id) ? 0.35 : 1;
      ctx.fillStyle = '#ece7f5';
      ctx.font = '11px -apple-system, sans-serif';
      ctx.textBaseline = 'middle';
      const label = n.node.title.length > 24 ? `${n.node.title.slice(0, 24)}…` : n.node.title;
      ctx.fillText(label, n.x + NODE_RADIUS + 5, n.y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  // Redraw on pan/zoom too, not just simulation ticks.
  useEffect(draw, [viewport]);

  function nodeAt(canvasX: number, canvasY: number): SimNode | null {
    for (const n of simNodesRef.current.values()) {
      if (n.x === undefined || n.y === undefined) continue;
      if (Math.hypot(n.x - canvasX, n.y - canvasY) <= NODE_RADIUS + 4) return n;
    }
    return null;
  }

  function handlePointerDown(e: React.PointerEvent) {
    const { x, y } = screenToCanvas(e.clientX, e.clientY);
    const hit = nodeAt(x, y);
    if (!hit) {
      setFocused(null);
      startPan(e.clientX, e.clientY);
      return;
    }
    draggingRef.current = { id: hit.id, moved: false, pointerId: e.pointerId };
    hit.fx = hit.x;
    hit.fy = hit.y;
    try { (e.target as HTMLElement).setPointerCapture(e.pointerId); } catch { /* fall back to bubbling */ }
  }

  function handlePointerMove(e: React.PointerEvent) {
    if (panning) { continuePan(e.clientX, e.clientY); return; }
    const d = draggingRef.current;
    if (!d) return;
    const n = simNodesRef.current.get(d.id);
    if (!n) return;
    const { x, y } = screenToCanvas(e.clientX, e.clientY);
    d.moved = true;
    n.fx = x;
    n.fy = y;
    simRef.current?.alpha(0.3).restart();
  }

  function handlePointerUp(e: React.PointerEvent) {
    if (panning) { endPan(); return; }
    const d = draggingRef.current;
    draggingRef.current = null;
    if (!d) return;
    const n = simNodesRef.current.get(d.id);
    if (!n) return;
    if (!d.moved) {
      // A click, not a drag — release the pin this pointerdown set, and
      // open the focus/popover instead.
      n.fx = null;
      n.fy = null;
      setFocused({ node: n.node, screenX: e.clientX, screenY: e.clientY });
    }
    // A real drag leaves fx/fy set — pinned where it was dropped.
  }

  function handleDoubleClick(e: React.MouseEvent) {
    const { x, y } = screenToCanvas(e.clientX, e.clientY);
    const hit = nodeAt(x, y);
    if (!hit) return;
    hit.fx = null;
    hit.fy = null;
    simRef.current?.alpha(0.4).restart();
  }

  return (
    <div className="graph-page">
      <div className="graph-page__toolbar">
        <h2>Connections graph</h2>
        <div className="board-page__zoom">
          <button onClick={zoomOut} title="Zoom out">−</button>
          <button onClick={resetView} title="Reset view">{Math.round(viewport.scale * 100)}%</button>
          <button onClick={zoomIn} title="Zoom in">+</button>
        </div>
      </div>

      <FilterBar filter={filter} onChange={setFilter} tags={tags} layers={layers} eras={eras} />

      <div
        ref={containerRef}
        className={`graph-canvas ${panning ? 'board-canvas--panning' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
      >
        <canvas ref={canvasRef} />
      </div>

      {focused && (
        <div className="graph-popover" style={{ left: focused.screenX, top: focused.screenY }}>
          <span className="node-picker__type">{NODE_TYPE_META[focused.node.type].label}</span>
          <div className="graph-popover__title">{focused.node.title}</div>
          <div className="graph-popover__actions">
            <button onClick={() => navigate(`/nodes/${focused.node.id}`)}>Open</button>
            <button onClick={() => setFocused(null)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}

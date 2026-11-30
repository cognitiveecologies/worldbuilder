import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTimeViewport } from '../canvas/useTimeViewport.ts';
import { FilterBar } from '../components/FilterBar.tsx';
import { useEras, useLayers, useNodes, useTags } from '../lib/hooks.ts';
import { nodeMatchesFilter } from '../lib/nodeFilter.ts';
import { packRows } from '../lib/packRows.ts';
import { generateTicks, worldTimeSpan } from '../../shared/lib/timeScale.ts';
import { NODE_TYPE_META, type NodeFilter, type WorldNode } from '../../shared/types.ts';

const LABEL_WIDTH = 150;
const ROW_HEIGHT = 26;
const LANE_GAP = 10;
const LANE_LABEL_PAD = 6;
const MIN_BAR_WIDTH = 14;
const AXIS_HEIGHT = 28;

interface LaneNode {
  node: WorldNode;
  dimmed: boolean;
  row: number;
}

interface Lane {
  key: string;
  name: string;
  color: string | null;
  rows: number;
  items: LaneNode[];
}

export function TimelinePage() {
  const containerRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const [filter, setFilter] = useState<NodeFilter>({});
  // Fetch everything unfiltered — like the board and the graph, the filter
  // dims non-matching nodes in place rather than removing them, so the lane
  // structure and the timeline's zoomed position don't jump around as you
  // adjust filters.
  const { data: allNodes = [] } = useNodes({ limit: 1000 });
  const { data: tags = [] } = useTags();
  const { data: layers = [] } = useLayers();
  const { data: eras = [] } = useEras();

  const domain = useMemo(() => worldTimeSpan(allNodes), [allNodes]);
  const { viewport, yearToX, panning, startPan, continuePan, endPan, zoomIn, zoomOut, fitToDomain } =
    useTimeViewport(containerRef, { pxPerYear: 5, originYear: domain?.start ?? 1900 });

  const hasFit = useRef(false);
  useEffect(() => {
    if (domain && !hasFit.current) {
      hasFit.current = true;
      fitToDomain(domain.start, domain.end);
    }
  }, [domain, fitToDomain]);

  const dated = allNodes.filter((n) => n.tStart !== null);
  const undated = allNodes.filter((n) => n.tStart === null);

  const lanes = useMemo<Lane[]>(() => {
    const byLayer = new Map<string, WorldNode[]>();
    for (const node of dated) {
      const key = node.layerId ?? '__unlayered__';
      const list = byLayer.get(key);
      if (list) list.push(node); else byLayer.set(key, [node]);
    }
    const entries = [...byLayer.entries()]
      .map(([key, nodes]) => ({
        key,
        name: key === '__unlayered__' ? 'Unlayered' : (layers.find((l) => l.id === key)?.name ?? 'Unknown layer'),
        color: key === '__unlayered__' ? null : (layers.find((l) => l.id === key)?.color ?? null),
        nodes,
      }))
      .sort((a, b) => (a.key === '__unlayered__' ? 1 : b.key === '__unlayered__' ? -1 : a.name.localeCompare(b.name)));

    return entries.map(({ key, name, color, nodes }) => {
      const intervals = nodes.map((n) => ({ start: n.tStart!, end: n.tEnd ?? n.tStart! }));
      const rowOf = packRows(intervals);
      const items: LaneNode[] = nodes.map((node, i) => ({
        node,
        dimmed: !nodeMatchesFilter(node, filter, { eras }),
        row: rowOf[i],
      }));
      return { key, name, color, rows: Math.max(...rowOf, -1) + 1, items };
    });
  }, [dated, layers, filter, eras]);

  const laneTop: number[] = [];
  let cursor = 0;
  for (const lane of lanes) {
    laneTop.push(cursor);
    cursor += lane.rows * ROW_HEIGHT + LANE_GAP;
  }
  const totalHeight = Math.max(cursor, 80);

  const ticks = generateTicks(viewport.originYear, viewport.originYear + 4000 / viewport.pxPerYear, viewport.pxPerYear);

  function handleBackgroundPointerDown(e: React.PointerEvent) {
    startPan(e.clientX);
  }

  return (
    <div className="timeline-page">
      <div className="timeline-toolbar">
        <h2>Timeline</h2>
        <div className="board-page__zoom">
          <button onClick={zoomOut} title="Zoom out">−</button>
          <button onClick={() => domain && fitToDomain(domain.start, domain.end)} title="Fit to everything dated">fit</button>
          <button onClick={zoomIn} title="Zoom in">+</button>
        </div>
      </div>

      <FilterBar filter={filter} onChange={setFilter} tags={tags} layers={layers} eras={eras} />

      {!domain ? (
        <p className="status">Nothing has a date yet — add one from a node's page to see it here.</p>
      ) : (
        <>
          <div className="timeline-axis" style={{ height: AXIS_HEIGHT }}>
            <div className="timeline-axis__spacer" style={{ width: LABEL_WIDTH }} />
            <div className="timeline-axis__ticks">
              {ticks.map((t) => (
                <span key={t.year} className="timeline-axis__tick" style={{ left: yearToX(t.year) }}>{t.label}</span>
              ))}
            </div>
          </div>

          <div
            ref={containerRef}
            className={`timeline-scroll ${panning ? 'board-canvas--panning' : ''}`}
            onPointerDown={handleBackgroundPointerDown}
            onPointerMove={(e) => panning && continuePan(e.clientX)}
            onPointerUp={endPan}
            onPointerCancel={endPan}
          >
            <div className="timeline-body" style={{ height: totalHeight }}>
              {eras.map((era) => {
                const left = LABEL_WIDTH + yearToX(era.tStart);
                const width = yearToX(era.tEnd) - yearToX(era.tStart);
                if (left + width < LABEL_WIDTH || left > (containerRef.current?.clientWidth ?? 2000)) return null;
                return (
                  <div key={era.id} className="timeline-era-band" style={{ left, width, height: totalHeight }}>
                    <div className="timeline-era-band__fill" style={{ background: era.color ?? 'var(--accent)' }} />
                    <span className="timeline-era-band__label">{era.name}</span>
                  </div>
                );
              })}

              {lanes.map((lane, i) => (
                <div key={lane.key} className="timeline-lane" style={{ top: laneTop[i], height: lane.rows * ROW_HEIGHT }}>
                  <div className="timeline-lane__label" style={{ width: LABEL_WIDTH - LANE_LABEL_PAD }}>{lane.name}</div>
                  {lane.items.map(({ node, dimmed, row }) => {
                    const start = yearToX(node.tStart!);
                    const end = yearToX(node.tEnd ?? node.tStart!);
                    const width = Math.max(end - start, MIN_BAR_WIDTH);
                    return (
                      <button
                        key={node.id}
                        className={`timeline-bar timeline-bar--${node.type} ${node.tPrecision === 'exact' ? 'timeline-bar--point' : ''}`}
                        style={{ left: LABEL_WIDTH + start, top: row * ROW_HEIGHT, width, opacity: dimmed ? 0.25 : 1 }}
                        onClick={() => navigate(`/nodes/${node.id}`)}
                        title={`${node.title} — ${node.tLabel ?? ''}`}
                      >
                        {node.title}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {undated.length > 0 && (
        <div className="timeline-undated">
          <span className="timeline-undated__label">Undated</span>
          <div className="timeline-undated__chips">
            {undated.map((node) => (
              <button
                key={node.id}
                className={`tag-pill tag-pill--static timeline-undated__chip`}
                style={{ opacity: nodeMatchesFilter(node, filter, { eras }) ? 1 : 0.35 }}
                onClick={() => navigate(`/nodes/${node.id}`)}
              >
                {NODE_TYPE_META[node.type].label}: {node.title}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

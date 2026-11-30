import { useEffect, useMemo, useState } from 'react';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import MarkerClusterGroup from 'react-leaflet-cluster';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useNavigate } from 'react-router-dom';
import { FilterBar } from '../components/FilterBar.tsx';
import { TimeScrubber } from '../components/TimeScrubber.tsx';
import { useEras, useLayers, useNodes, useTags } from '../lib/hooks.ts';
import { nodeMatchesFilter } from '../lib/nodeFilter.ts';
import { resolveCoordinates } from '../lib/resolveCoordinates.ts';
import { worldTimeSpan } from '../../shared/lib/timeScale.ts';
import { NODE_TYPE_META, type NodeFilter, type WorldNode } from '../../shared/types.ts';

const TYPE_COLOR: Record<string, string> = {
  thought: 'var(--type-thought)',
  event: 'var(--type-event)',
  character: 'var(--type-character)',
  place: 'var(--type-place)',
  concept: 'var(--type-concept)',
  strand: 'var(--type-strand)',
};

function pinIcon(node: WorldNode, dimmed: boolean): L.DivIcon {
  const color = TYPE_COLOR[node.type] ?? 'var(--accent)';
  return L.divIcon({
    className: 'map-pin-wrapper',
    html: `<span class="map-pin" style="background:${color};opacity:${dimmed ? 0.35 : 1}"></span>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
    popupAnchor: [0, -8],
  });
}

/** Only a node with its OWN date is subject to the scrubber — undated
 * places and concepts (the overwhelming majority of map pins) aren't "in
 * time" at all, so they stay visible no matter where the scrubber sits. */
function withinTimeRange(node: WorldNode, from: number | undefined, to: number | undefined): boolean {
  if (node.tStart === null) return true;
  const end = node.tEnd ?? node.tStart;
  if (from !== undefined && end < from) return false;
  if (to !== undefined && node.tStart > to) return false;
  return true;
}

function FitBounds({ points }: { points: [number, number][] }) {
  const map = useMap();
  const pointCount = points.length;
  useEffect(() => {
    if (pointCount === 0) return;
    if (pointCount === 1) {
      map.setView(points[0], 6);
    } else {
      map.fitBounds(L.latLngBounds(points), { padding: [40, 40] });
    }
    // Only re-fit when the number of visible pins changes (filters/scrubber
    // narrowing the set) — not on every pan/zoom, which would fight the user.
  }, [map, pointCount]);
  return null;
}

export function MapPage() {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<NodeFilter>({});
  const { data: allNodes = [] } = useNodes({ limit: 1000 });
  const { data: tags = [] } = useTags();
  const { data: layers = [] } = useLayers();
  const { data: eras = [] } = useEras();

  const nodesById = useMemo(() => new Map(allNodes.map((n) => [n.id, n])), [allNodes]);
  const domain = useMemo(() => worldTimeSpan(allNodes), [allNodes]);

  const pins = useMemo(() => {
    return allNodes
      .map((node) => ({ node, coords: resolveCoordinates(node, nodesById) }))
      .filter((p): p is { node: WorldNode; coords: { lat: number; lng: number } } => p.coords !== null);
  }, [allNodes, nodesById]);

  const visiblePins = useMemo(
    () => pins.filter((p) => withinTimeRange(p.node, filter.tFrom, filter.tTo)),
    [pins, filter.tFrom, filter.tTo],
  );

  const points = useMemo<[number, number][]>(
    () => visiblePins.map((p) => [p.coords.lat, p.coords.lng]),
    [visiblePins],
  );

  return (
    <div className="map-page">
      <div className="map-page__toolbar">
        <h2>Map</h2>
      </div>

      <FilterBar filter={filter} onChange={setFilter} tags={tags} layers={layers} eras={eras} />

      {domain && (
        <TimeScrubber
          domain={domain}
          from={filter.tFrom}
          to={filter.tTo}
          onChange={(tFrom, tTo) => setFilter((f) => ({ ...f, tFrom, tTo }))}
        />
      )}

      {pins.length === 0 ? (
        <p className="status">Nothing has coordinates yet — set a place's lat/lng from its page to see it here.</p>
      ) : (
        <div className="map-page__canvas">
          <MapContainer center={[39.5, -98.35]} zoom={4} className="map-container" scrollWheelZoom>
            <TileLayer
              url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
            />
            <FitBounds points={points} />
            <MarkerClusterGroup chunkedLoading>
              {visiblePins.map(({ node, coords }) => {
                const dimmed = !nodeMatchesFilter(node, { ...filter, tFrom: undefined, tTo: undefined }, { eras });
                return (
                  <Marker key={node.id} position={[coords.lat, coords.lng]} icon={pinIcon(node, dimmed)}>
                    <Popup>
                      <div className="map-popup">
                        <span className="badge">{NODE_TYPE_META[node.type].label}</span>
                        <div className="map-popup__title">{node.title}</div>
                        {node.tLabel && <div className="map-popup__date">{node.tLabel}</div>}
                        <button type="button" onClick={() => navigate(`/nodes/${node.id}`)}>Open</button>
                      </div>
                    </Popup>
                  </Marker>
                );
              })}
            </MarkerClusterGroup>
          </MapContainer>
        </div>
      )}
    </div>
  );
}

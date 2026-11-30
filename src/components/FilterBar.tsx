import { NODE_TYPE_META, NODE_TYPES, type Era, type Layer, type NodeFilter, type Tag } from '../../shared/types.ts';

interface FilterBarProps {
  filter: NodeFilter;
  onChange: (filter: NodeFilter) => void;
  tags: Tag[];
  layers: Layer[];
  eras: Era[];
}

/**
 * Built once, reused by every view (table now; canvas/map/timeline/graph
 * later). A new view needing a filter this doesn't expose should get a new
 * field on NodeFilter (shared/types.ts) and a control here — not a
 * one-off filter bolted onto that view alone.
 */
export function FilterBar({ filter, onChange, tags, layers, eras }: FilterBarProps) {
  function set<K extends keyof NodeFilter>(key: K, value: NodeFilter[K]) {
    onChange({ ...filter, [key]: value || undefined });
  }

  const hasFilters = Boolean(
    filter.type || filter.tag || filter.layerId || filter.eraId || filter.q || filter.linkedTo,
  );

  return (
    <div className="filter-bar">
      <input
        className="filter-bar__search"
        value={filter.q ?? ''}
        onChange={(e) => set('q', e.target.value)}
        placeholder="search titles and notes…"
      />
      <select value={filter.type ?? ''} onChange={(e) => set('type', e.target.value as NodeFilter['type'])}>
        <option value="">every type</option>
        {NODE_TYPES.map((t) => <option key={t} value={t}>{NODE_TYPE_META[t].label}</option>)}
      </select>
      <select value={filter.tag ?? ''} onChange={(e) => set('tag', e.target.value)}>
        <option value="">every tag</option>
        {tags.map((t) => <option key={t.id} value={t.name}>#{t.name}</option>)}
      </select>
      <select value={filter.layerId ?? ''} onChange={(e) => set('layerId', e.target.value)}>
        <option value="">every layer</option>
        {layers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
      </select>
      <select value={filter.eraId ?? ''} onChange={(e) => set('eraId', e.target.value)}>
        <option value="">every era</option>
        {eras.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
      </select>
      {filter.linkedTo && (
        <span className="tag-pill">
          linked to selection
          <button type="button" onClick={() => set('linkedTo', undefined)} aria-label="Clear linked-to filter">×</button>
        </span>
      )}
      {hasFilters && (
        <button type="button" className="filter-bar__clear" onClick={() => onChange({})}>Clear filters</button>
      )}
    </div>
  );
}

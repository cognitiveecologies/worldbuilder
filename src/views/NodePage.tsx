import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ConnectionsPanel } from '../components/ConnectionsPanel.tsx';
import { DateField } from '../components/DateField.tsx';
import { ImageCollage } from '../components/ImageCollage.tsx';
import { MarkdownBody } from '../components/MarkdownBody.tsx';
import { NodePicker } from '../components/NodePicker.tsx';
import { TagEditor } from '../components/TagEditor.tsx';
import { useCreateLayer, useEras, useLayers, useNode, useNodeBacklinks, useNodeMutations, useTags } from '../lib/hooks.ts';
import { NODE_TYPE_META } from '../../shared/types.ts';

export function NodePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: node, isPending } = useNode(id);
  const { data: placeNode } = useNode(node?.placeId ?? undefined);
  const { data: backlinks = [] } = useNodeBacklinks(id);
  const { data: tags = [] } = useTags();
  const { data: layers = [] } = useLayers();
  const { data: eras = [] } = useEras();
  const { updateNode, deleteNode, createEdge, deleteEdge, uploadImage, attachImage, detachImage, reorderImages } =
    useNodeMutations(id);
  const createLayer = useCreateLayer();

  const [title, setTitle] = useState('');
  const [newLayerName, setNewLayerName] = useState('');
  useEffect(() => { if (node) setTitle(node.title); }, [node]);

  if (isPending) return <p className="status">loading…</p>;
  if (!node) return <p className="status status--error">Node not found. <Link to="/">Back to the table.</Link></p>;

  const isArchived = Boolean(node.archivedAt);

  return (
    <div className="node-page">
      <div className="node-page__header">
        <span className="badge">{NODE_TYPE_META[node.type].label}</span>
        <input
          className="node-page__title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => { if (title.trim() && title !== node.title) updateNode.mutate({ title: title.trim() }); }}
        />
        <label className="node-page__pinned">
          <input
            type="checkbox"
            checked={node.pinned}
            onChange={(e) => updateNode.mutate({ pinned: e.target.checked })}
          />
          pinned
        </label>
      </div>

      <div className="node-page__meta">
        <DateField
          value={{ tStart: node.tStart, tEnd: node.tEnd, tPrecision: node.tPrecision, tLabel: node.tLabel }}
          onCommit={(parsed) => updateNode.mutate(parsed)}
        />

        <div className="node-page__field">
          <label>Layer</label>
          <select
            value={node.layerId ?? ''}
            onChange={(e) => updateNode.mutate({ layerId: e.target.value || null })}
          >
            <option value="">— none —</option>
            {layers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          <div className="node-page__inline-add">
            <input
              value={newLayerName}
              onChange={(e) => setNewLayerName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                const name = newLayerName.trim();
                if (!name) return;
                createLayer.mutate({ name }, { onSuccess: (layer) => updateNode.mutate({ layerId: layer.id }) });
                setNewLayerName('');
              }}
              placeholder="+ new layer, press Enter"
            />
          </div>
        </div>

        <div className="node-page__field">
          <label>Era (override)</label>
          <select
            value={node.eraId ?? ''}
            onChange={(e) => updateNode.mutate({ eraId: e.target.value || null })}
          >
            <option value="">— derived automatically —</option>
            {eras.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </div>

        {node.type !== 'place' && (
          <div className="node-page__field">
            <label>Located at</label>
            {placeNode ? (
              <span className="tag-pill">
                <Link to={`/nodes/${placeNode.id}`}>{placeNode.title}</Link>
                <button type="button" onClick={() => updateNode.mutate({ placeId: null })} aria-label="Clear place">×</button>
              </span>
            ) : (
              <NodePicker typeFilter="place" onSelect={(p) => updateNode.mutate({ placeId: p.id })} placeholder="search places…" />
            )}
          </div>
        )}

        {node.type === 'place' && (
          <div className="node-page__field node-page__field--coords">
            <label>Coordinates (for the map)</label>
            <div className="node-page__coords">
              <input
                type="number"
                step="any"
                placeholder="lat"
                defaultValue={node.lat ?? ''}
                key={`lat-${node.id}-${node.lat}`}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  const lat = v === '' ? null : Number(v);
                  if (lat !== node.lat && (lat === null || !Number.isNaN(lat))) updateNode.mutate({ lat });
                }}
              />
              <input
                type="number"
                step="any"
                placeholder="lng"
                defaultValue={node.lng ?? ''}
                key={`lng-${node.id}-${node.lng}`}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  const lng = v === '' ? null : Number(v);
                  if (lng !== node.lng && (lng === null || !Number.isNaN(lng))) updateNode.mutate({ lng });
                }}
              />
              {(node.lat !== null || node.lng !== null) && (
                <button type="button" onClick={() => updateNode.mutate({ lat: null, lng: null })} aria-label="Clear coordinates">×</button>
              )}
            </div>
          </div>
        )}

        <div className="node-page__field node-page__field--wide">
          <label>Tags</label>
          <TagEditor
            tags={node.tags}
            onChange={(t) => updateNode.mutate({ tags: t })}
            suggestions={tags.map((t) => t.name)}
          />
        </div>
      </div>

      <MarkdownBody value={node.body} onCommit={(body) => updateNode.mutate({ body })} />

      <ImageCollage
        images={node.images}
        onUpload={(file) => uploadImage.mutate(file)}
        onAttach={(imageId) => attachImage.mutate(imageId)}
        onDetach={(imageId) => detachImage.mutate(imageId)}
        onReorder={(imageIds) => reorderImages.mutate(imageIds)}
      />

      <ConnectionsPanel
        node={node}
        backlinks={backlinks}
        onCreate={(fromNode, toNode, rel) => createEdge.mutate({ fromNode, toNode, rel })}
        onDelete={(edgeId) => deleteEdge.mutate(edgeId)}
      />

      <div className="node-page__danger">
        <button type="button" onClick={() => updateNode.mutate({ archived: !isArchived })}>
          {isArchived ? 'Unarchive' : 'Archive'}
        </button>
        <button
          type="button"
          className="danger"
          onClick={() => {
            if (window.confirm(`Delete "${node.title}" permanently? This also removes its connections.`)) {
              deleteNode.mutate(undefined, { onSuccess: () => navigate('/') });
            }
          }}
        >
          Delete
        </button>
      </div>
    </div>
  );
}

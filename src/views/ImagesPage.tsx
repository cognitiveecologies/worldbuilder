import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  useDeleteImage,
  useImages,
  usePinterestBoards,
  usePinterestDisconnect,
  usePinterestStatus,
  usePinterestSync,
  useUploadImage,
} from '../lib/hooks.ts';
import type { Image, PinterestSyncResult } from '../../shared/types.ts';

const SOURCE_LABEL: Record<Image['source'], string> = {
  pinterest: 'Pinterest',
  upload: 'Uploaded',
  ai: 'Imported',
};

/**
 * The board browser + full image library. Pinterest sync and the
 * drag-and-drop/watched-folder importers all feed the same `image` table —
 * this page is where they converge, separate from a node's own collage
 * (views/NodePage.tsx's ImageCollage), which only shows what's attached to
 * that one page.
 */
export function ImagesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const pinterestParam = searchParams.get('pinterest');

  useEffect(() => {
    if (!pinterestParam) return;
    const t = setTimeout(() => setSearchParams({}, { replace: true }), 5000);
    return () => clearTimeout(t);
  }, [pinterestParam, setSearchParams]);

  const { data: status } = usePinterestStatus();
  const { data: boards = [] } = usePinterestBoards(Boolean(status?.connected));
  const sync = usePinterestSync();
  const disconnect = usePinterestDisconnect();
  const [syncResults, setSyncResults] = useState<Record<string, PinterestSyncResult>>({});

  const [sourceFilter, setSourceFilter] = useState<Image['source'] | ''>('');
  const { data: images = [] } = useImages(sourceFilter ? { source: sourceFilter } : {});
  const deleteImage = useDeleteImage();
  const uploadImage = useUploadImage();
  const [dragOver, setDragOver] = useState(false);
  const [bulkStatus, setBulkStatus] = useState<{ done: number; total: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function handleBulkFiles(files: FileList | null) {
    if (!files) return;
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (list.length === 0) return;
    setBulkStatus({ done: 0, total: list.length });
    for (const file of list) {
      await uploadImage.mutateAsync(file).catch(() => {});
      setBulkStatus((s) => (s ? { ...s, done: s.done + 1 } : s));
    }
    setBulkStatus(null);
  }

  function handleSync(boardId: string, boardName: string) {
    sync.mutate(
      { boardId, boardName },
      { onSuccess: (result) => setSyncResults((r) => ({ ...r, [boardId]: result })) },
    );
  }

  return (
    <div className="images-page">
      <h2>Images</h2>

      {pinterestParam === 'connected' && <p className="status status--ok">Pinterest connected.</p>}
      {pinterestParam === 'error' && <p className="status status--error">Pinterest connection failed — try again.</p>}
      {pinterestParam === 'state_mismatch' && (
        <p className="status status--error">That connection attempt expired — try again.</p>
      )}

      <section className="panel">
        <h3>Pinterest</h3>
        {!status?.configured ? (
          <p className="panel__empty">
            Not set up yet. Register a free developer app at{' '}
            <a href="https://developers.pinterest.com" target="_blank" rel="noreferrer">developers.pinterest.com</a>,
            add its client ID/secret to <code>.env</code> as <code>PINTEREST_CLIENT_ID</code> /{' '}
            <code>PINTEREST_CLIENT_SECRET</code>, and restart the server. Trial access covers your own boards,
            which is all this needs.
          </p>
        ) : status.connected ? (
          <div className="pinterest-status">
            <span className="status status--ok">Connected as @{status.username}</span>
            <button type="button" onClick={() => disconnect.mutate()} disabled={disconnect.isPending}>
              Disconnect
            </button>
          </div>
        ) : (
          <div className="pinterest-status">
            <p className="panel__empty">Not connected.</p>
            <a className="button-link" href="/api/pinterest/auth">Connect Pinterest</a>
          </div>
        )}

        {status?.connected && (
          <div className="pinterest-boards">
            {boards.length === 0 ? (
              <p className="panel__empty">No boards found on this account.</p>
            ) : (
              boards.map((board) => {
                const result = syncResults[board.id];
                const syncing = sync.isPending && sync.variables?.boardId === board.id;
                return (
                  <div key={board.id} className="pinterest-board">
                    <div className="pinterest-board__cover">
                      {board.imageUrl && <img src={board.imageUrl} alt="" loading="lazy" />}
                    </div>
                    <div className="pinterest-board__info">
                      <div className="pinterest-board__name">{board.name}</div>
                      <div className="pinterest-board__meta">
                        {board.pinCount} pin{board.pinCount === 1 ? '' : 's'}
                        {result && ` — synced: ${result.added} added, ${result.skipped} skipped`}
                      </div>
                    </div>
                    <button type="button" onClick={() => handleSync(board.id, board.name)} disabled={syncing}>
                      {syncing ? 'Syncing…' : 'Sync'}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel__header">
          <h3>Library</h3>
          <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value as Image['source'] | '')}>
            <option value="">every source</option>
            <option value="pinterest">Pinterest</option>
            <option value="upload">Uploaded</option>
            <option value="ai">Imported</option>
          </select>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => { void handleBulkFiles(e.target.files); e.target.value = ''; }}
        />
        <div
          className={`collage__dropzone ${dragOver ? 'collage__dropzone--active' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); void handleBulkFiles(e.dataTransfer.files); }}
        >
          {bulkStatus ? (
            <p className="panel__empty">Uploading {bulkStatus.done} of {bulkStatus.total}…</p>
          ) : (
            <p className="panel__empty">
              Drag a batch of images here (e.g. saved from Pinterest), or{' '}
              <button type="button" className="button-link" onClick={() => fileInputRef.current?.click()}>
                choose files
              </button>
              . Each lands in the library unattached — pick it up from any node's "+ from library" later.
            </p>
          )}
        </div>

        {images.length === 0 ? (
          <p className="panel__empty">
            Nothing here yet. Sync a Pinterest board, drop a batch above, drag files onto a node's page, or
            drop images in data/inbox/ with <code>npm run watch:images</code> running.
          </p>
        ) : (
          <div className="image-picker__grid">
            {images.map((img) => (
              <div key={img.id} className="library-item">
                <img src={`/images/${img.path}`} alt="" loading="lazy" />
                <div className="library-item__meta">
                  <span>{img.boardName ?? SOURCE_LABEL[img.source]}</span>
                  <button
                    type="button"
                    className="danger"
                    title="Delete from the library"
                    onClick={() => {
                      if (window.confirm('Delete this image? It will be removed from every page it appears on.')) {
                        deleteImage.mutate(img.id);
                      }
                    }}
                  >
                    ×
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

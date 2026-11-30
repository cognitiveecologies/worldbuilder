import { useRef, useState } from 'react';
import type { Image } from '../../shared/types.ts';
import { ImagePicker } from './ImagePicker.tsx';

interface ImageCollageProps {
  images: Image[];
  onUpload: (file: File) => void;
  onAttach: (imageId: string) => void;
  onDetach: (imageId: string) => void;
  onReorder: (imageIds: string[]) => void;
}

/**
 * A node's image collage: drop zone + file picker for new uploads, a picker
 * for attaching an already-downloaded image (Pinterest sync or a previous
 * upload) without duplicating the file, and left/right move buttons rather
 * than full drag-reorder — a collage is a handful of images, not enough to
 * need pointer-based dragging to reorder.
 */
export function ImageCollage({ images, onUpload, onAttach, onDetach, onReorder }: ImageCollageProps) {
  const [dragOver, setDragOver] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleFiles(files: FileList | null) {
    if (!files) return;
    for (const file of files) {
      if (file.type.startsWith('image/')) onUpload(file);
    }
  }

  function move(index: number, dir: -1 | 1) {
    const target = index + dir;
    if (target < 0 || target >= images.length) return;
    const ids = images.map((img) => img.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    onReorder(ids);
  }

  return (
    <section className="panel">
      <div className="panel__header">
        <h3>Images</h3>
        <div className="collage__actions">
          <button type="button" onClick={() => setPickerOpen(true)}>+ from library</button>
          <button type="button" onClick={() => fileInputRef.current?.click()}>+ upload</button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => { handleFiles(e.target.files); e.target.value = ''; }}
      />

      <div
        className={`collage__dropzone ${dragOver ? 'collage__dropzone--active' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          handleFiles(e.dataTransfer.files);
        }}
      >
        {images.length === 0 ? (
          <p className="panel__empty">
            No images yet. Drag image files here, or use the buttons above.
          </p>
        ) : (
          <div className="collage">
            {images.map((img, i) => (
              <div key={img.id} className="collage__item">
                <img src={`/images/${img.path}`} alt="" loading="lazy" />
                <div className="collage__item-controls">
                  <button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move earlier" title="Move earlier">‹</button>
                  <button type="button" className="danger" onClick={() => onDetach(img.id)} aria-label="Remove" title="Remove from this page">×</button>
                  <button type="button" disabled={i === images.length - 1} onClick={() => move(i, 1)} aria-label="Move later" title="Move later">›</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {pickerOpen && (
        <ImagePicker
          excludeIds={images.map((img) => img.id)}
          onSelect={(img) => { onAttach(img.id); setPickerOpen(false); }}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </section>
  );
}

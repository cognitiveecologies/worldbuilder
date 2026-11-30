import { useState } from 'react';
import { useImages } from '../lib/hooks.ts';
import type { Image } from '../../shared/types.ts';

interface ImagePickerProps {
  onSelect: (image: Image) => void;
  onClose: () => void;
  excludeIds?: string[];
}

const SOURCE_LABEL: Record<Image['source'], string> = {
  pinterest: 'Pinterest',
  upload: 'Uploaded',
  ai: 'Imported',
};

/** Browse every image already downloaded (Pinterest sync, prior uploads,
 * the watched-folder importer) and attach one to this node without
 * duplicating the underlying file. */
export function ImagePicker({ onSelect, onClose, excludeIds = [] }: ImagePickerProps) {
  const [source, setSource] = useState<Image['source'] | ''>('');
  const { data: images = [] } = useImages(source ? { source } : {});
  const available = images.filter((img) => !excludeIds.includes(img.id));

  return (
    <div className="capture-overlay" onClick={onClose}>
      <div className="capture-box image-picker" onClick={(e) => e.stopPropagation()}>
        <div className="image-picker__header">
          <h3>Add from library</h3>
          <select value={source} onChange={(e) => setSource(e.target.value as Image['source'] | '')}>
            <option value="">every source</option>
            <option value="pinterest">Pinterest</option>
            <option value="upload">Uploaded</option>
            <option value="ai">Imported</option>
          </select>
          <button type="button" onClick={onClose} aria-label="Close">×</button>
        </div>
        {available.length === 0 ? (
          <p className="panel__empty">
            {images.length === 0
              ? 'No images downloaded yet — sync a Pinterest board or upload some first.'
              : 'Every matching image is already on this page.'}
          </p>
        ) : (
          <div className="image-picker__grid">
            {available.map((img) => (
              <button
                key={img.id}
                type="button"
                className="image-picker__item"
                onClick={() => onSelect(img)}
                title={img.boardName ?? SOURCE_LABEL[img.source]}
              >
                <img src={`/images/${img.path}`} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

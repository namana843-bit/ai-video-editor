import type { ReactElement } from 'react';
import { addAssetToTimeline, select, useEditor } from '../store.ts';
import { formatDuration } from '../utils.ts';
import { IconImport, IconPlus } from './Icons.tsx';

interface Props {
  onImport: () => void;
  autoAdd: boolean;
  onToggleAutoAdd: (value: boolean) => void;
}

export function MediaBin({ onImport, autoAdd, onToggleAutoAdd }: Props): ReactElement {
  const assets = useEditor((s) => s.timeline.assets);

  return (
    <aside className="panel media-bin">
      <div className="panel-head">
        <h2>Media</h2>
        <button className="btn small" onClick={onImport}><IconImport size={13} /> Import</button>
      </div>
      <label className="auto-add" title="New imports go straight to the end of the main track">
        <input type="checkbox" checked={autoAdd} onChange={(event) => onToggleAutoAdd(event.target.checked)} />
        <span>Add imports to the timeline</span>
      </label>
      {assets.length === 0 ? (
        <div className="empty">
          <div className="empty-icon"><IconImport size={20} /></div>
          <p className="empty-title">No media yet</p>
          <p className="muted small">Import video, audio or images, then add them to the timeline.</p>
          <button className="btn primary" onClick={onImport}><IconImport /> Choose files</button>
        </div>
      ) : (
        <ul className="asset-list">
          {assets.map((asset) => (
            <li key={asset.id} className="asset-card">
              <div
                className="asset-thumb"
                style={asset.thumbnail ? { backgroundImage: `url(${asset.thumbnail})` } : undefined}
                onClick={() => select([])}
                role="presentation"
              >
                {!asset.thumbnail && <span className="asset-kind">{asset.kind}</span>}
                <span className="asset-badge">{formatDuration(asset.duration)}</span>
              </div>
              <div className="asset-meta">
                <span className="asset-name" title={asset.path}>{asset.name}</span>
                <span className="muted small">
                  {asset.kind === 'image' && `${asset.width}x${asset.height}`}
                  {asset.kind === 'video' && `${asset.width}x${asset.height} · ${asset.fps.toFixed(0)}fps`}
                  {asset.kind === 'audio' && `${formatDuration(asset.duration)} · audio`}
                </span>
              </div>
              <button
                className="btn small"
                title="Add to the end of the main track"
                onClick={() => addAssetToTimeline(asset.id, 0)}
              >
                <IconPlus size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}

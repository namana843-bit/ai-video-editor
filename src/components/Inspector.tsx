import type { ReactElement } from 'react';
import { clipEnd } from '../../core/timeline.ts';
import { deleteSelected, patchClip, selectionClip, setPlayhead, splitAtPlayhead, useEditor } from '../store.ts';
import { formatTime } from '../utils.ts';

export function Inspector(): ReactElement {
  const selection = useEditor((s) => s.selection);
  const timeline = useEditor((s) => s.timeline);
  const clip = selection.length > 0 ? selectionClip() : undefined;
  const asset = clip ? timeline.assets.find((a) => a.id === clip.assetId) : undefined;

  if (!clip || !asset) {
    return (
      <aside className="panel inspector">
        <div className="panel-head"><h2>Clip</h2></div>
        <div className="empty small">
          <p className="muted">Select a clip on the timeline to change its speed, volume, size and position.</p>
          <ul className="hints">
            <li><kbd>Space</kbd> play / pause</li>
            <li><kbd>S</kbd> split at playhead</li>
            <li><kbd>Del</kbd> delete clip</li>
            <li><kbd>D</kbd> duplicate</li>
            <li><kbd>Ctrl</kbd>+<kbd>Z</kbd> undo</li>
          </ul>
        </div>
      </aside>
    );
  }

  const setNumber = (key: 'speed' | 'volume' | 'opacity', value: number, min: number, max: number) => {
    patchClip(clip.id, { [key]: Math.min(max, Math.max(min, value)) } as never);
  };

  const setTransform = (key: 'x' | 'y' | 'width' | 'height', value: number) => {
    patchClip(clip.id, { transform: { ...clip.transform, [key]: Math.max(0, Math.round(value)) } });
  };

  return (
    <aside className="panel inspector">
      <div className="panel-head">
        <h2>Clip</h2>
        <button className="btn small ghost" onClick={deleteSelected}>Remove</button>
      </div>
      <div className="inspector-body">
        <div className="field">
          <span className="label">Source</span>
          <span className="value" title={asset.path}>{asset.name}</span>
        </div>
        <div className="field-row">
          <div className="field">
            <span className="label">Start</span>
            <span className="value mono">{formatTime(clip.start, true)}</span>
          </div>
          <div className="field">
            <span className="label">End</span>
            <span className="value mono">{formatTime(clipEnd(clip), true)}</span>
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <span className="label">In</span>
            <span className="value mono">{formatTime(clip.inPoint, true)}</span>
          </div>
          <div className="field">
            <span className="label">Out</span>
            <span className="value mono">{formatTime(clip.outPoint, true)}</span>
          </div>
        </div>

        <label className="slider-field">
          <span className="label">Speed {clip.speed.toFixed(2)}x</span>
          <input
            type="range" min={0.25} max={4} step={0.05} value={clip.speed}
            onChange={(event) => setNumber('speed', Number(event.target.value), 0.25, 4)}
          />
        </label>
        <label className="slider-field">
          <span className="label">Volume {Math.round(clip.volume * 100)}%</span>
          <input
            type="range" min={0} max={2} step={0.05} value={clip.volume}
            onChange={(event) => setNumber('volume', Number(event.target.value), 0, 2)}
          />
        </label>
        <label className="slider-field">
          <span className="label">Opacity {Math.round(clip.opacity * 100)}%</span>
          <input
            type="range" min={0} max={1} step={0.05} value={clip.opacity}
            onChange={(event) => setNumber('opacity', Number(event.target.value), 0, 1)}
          />
        </label>
        <label className="checkbox-field">
          <input type="checkbox" checked={clip.muted} onChange={(event) => patchClip(clip.id, { muted: event.target.checked })} />
          <span>Mute this clip</span>
        </label>

        <div className="field-group">
          <span className="label">Position and size (px)</span>
          <div className="grid-2">
            {(['x', 'y', 'width', 'height'] as const).map((key) => (
              <label key={key} className="mini-field">
                <span>{key}</span>
                <input
                  type="number"
                  value={clip.transform[key]}
                  onChange={(event) => setTransform(key, Number(event.target.value))}
                />
              </label>
            ))}
          </div>
        </div>

        <div className="field-row">
          <button className="btn small" onClick={() => setPlayhead(clip.start)}>Go to start</button>
          <button className="btn small" onClick={splitAtPlayhead}>Split</button>
        </div>
      </div>
    </aside>
  );
}

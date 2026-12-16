import { useState } from 'react';
import type { ReactElement } from 'react';
import { projectDuration, useEditor } from '../store.ts';
import { formatDuration } from '../utils.ts';
import { IconExport } from './Icons.tsx';

export interface ExportChoice {
  width: number;
  height: number;
  fps: number;
  crf: number;
  preset: string;
  fit: 'pad' | 'crop';
}

interface Props {
  onCancel: () => void;
  onExport: (choice: ExportChoice) => void;
}

const QUALITY: { label: string; detail: string; crf: number; preset: string }[] = [
  { label: 'High', detail: 'Best picture, bigger file', crf: 18, preset: 'medium' },
  { label: 'Standard', detail: 'Good balance', crf: 21, preset: 'medium' },
  { label: 'Small', detail: 'Quick upload, smaller file', crf: 26, preset: 'veryfast' },
];

const SIZES: { label: string; scale: number }[] = [
  { label: '1080p', scale: 1 },
  { label: '720p', scale: 2 / 3 },
  { label: '4K', scale: 2 },
];

type Orientation = 'original' | 'vertical';

const FRAMES = [24, 30, 60];

export function ExportDialog({ onCancel, onExport }: Props): ReactElement {
  const timeline = useEditor((s) => s.timeline);
  const canvasWidth = timeline.settings.width;
  const canvasHeight = timeline.settings.height;
  const [sizeIndex, setSizeIndex] = useState(0);
  const [fps, setFps] = useState(timeline.settings.fps || 30);
  const [qualityIndex, setQualityIndex] = useState(1);
  const [orientation, setOrientation] = useState<Orientation>('original');

  const scale = SIZES[sizeIndex].scale;
  const vertical = orientation === 'vertical';
  // A vertical export keeps the 9:16 shape of the taller side of the canvas.
  const baseWidth = vertical ? Math.round(Math.max(canvasWidth, (canvasHeight * 9) / 16)) : canvasWidth;
  const baseHeight = vertical ? Math.round((baseWidth * 16) / 9) : canvasHeight;
  const width = Math.round((baseWidth * scale) / 2) * 2;
  const height = Math.round((baseHeight * scale) / 2) * 2;
  const quality = QUALITY[qualityIndex];

  return (
    <div className="modal-backdrop" onClick={onCancel} role="presentation">
      <div className="modal" onClick={(event) => event.stopPropagation()} role="presentation">
        <div className="modal-head">
          <h2>Export video</h2>
          <span className="muted small">{formatDuration(projectDuration())} · MP4 (H.264)</span>
        </div>

        <div className="option-group">
          <span className="label">Frame</span>
          <div className="option-row two">
            <button
              className={`option ${orientation === 'original' ? 'selected' : ''}`}
              onClick={() => setOrientation('original')}
            >
              <strong>Original</strong>
              <span className="muted tiny">{canvasWidth} x {canvasHeight}</span>
            </button>
            <button
              className={`option ${orientation === 'vertical' ? 'selected' : ''}`}
              onClick={() => setOrientation('vertical')}
            >
              <strong>Vertical 9:16</strong>
              <span className="muted tiny">Shorts / Reels, cropped to fill</span>
            </button>
          </div>
        </div>

        <div className="option-group">
          <span className="label">Resolution</span>
          <div className="option-row">
            {SIZES.map((size, index) => (
              <button
                key={size.label}
                className={`option ${index === sizeIndex ? 'selected' : ''}`}
                onClick={() => setSizeIndex(index)}
              >
                <strong>{size.label}</strong>
                <span className="muted tiny">
                  {Math.round((baseWidth * size.scale) / 2) * 2} x {Math.round((baseHeight * size.scale) / 2) * 2}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="option-group">
          <span className="label">Frame rate</span>
          <div className="option-row">
            {FRAMES.map((value) => (
              <button
                key={value}
                className={`option ${value === fps ? 'selected' : ''}`}
                onClick={() => setFps(value)}
              >
                <strong>{value} fps</strong>
                <span className="muted tiny">{value === 30 ? 'Standard' : value === 60 ? 'Smooth motion' : 'Cinematic'}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="option-group">
          <span className="label">Quality</span>
          <div className="option-row">
            {QUALITY.map((item, index) => (
              <button
                key={item.label}
                className={`option ${index === qualityIndex ? 'selected' : ''}`}
                onClick={() => setQualityIndex(index)}
              >
                <strong>{item.label}</strong>
                <span className="muted tiny">{item.detail}</span>
              </button>
            ))}
          </div>
        </div>

        <p className="muted small">
          Output {width} x {height} {vertical ? '(vertical, cropped to fill)' : '(landscape)'} · {fps} fps
          {timeline.captions.length + (timeline.texts?.length ?? 0) > 0 && timeline.settings.burnCaptions
            ? ' · captions and text burned in'
            : ''}
        </p>

        <div className="modal-actions">
          <button className="btn ghost" onClick={onCancel}>Cancel</button>
          <button
            className="btn primary"
            onClick={() =>
              onExport({ width, height, fps, crf: quality.crf, preset: quality.preset, fit: vertical ? 'crop' : 'pad' })
            }
          >
            <IconExport /> Export MP4
          </button>
        </div>
      </div>
    </div>
  );
}

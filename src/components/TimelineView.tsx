import { useCallback, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactElement } from 'react';
import { clipDuration, clipEnd } from '../../core/timeline.ts';
import type { Clip } from '../../core/types.ts';
import {
  closeGapsOnTrack,
  deleteSelected,
  duplicateSelected,
  moveClipTo,
  select,
  setPlayhead,
  setZoom,
  splitAtPlayhead,
  trackCount,
  trimClipTo,
  useEditor,
} from '../store.ts';
import { formatDuration, formatTime } from '../utils.ts';
import { IconCopy, IconGap, IconScissors, IconTrash, IconZoomIn } from './Icons.tsx';

const TRACK_HEIGHT = 74;

type DragMode = 'move' | 'trim-start' | 'trim-end';

interface DragState {
  clipId: string;
  mode: DragMode;
  pointerStartX: number;
  originalStart: number;
  originalIn: number;
  originalOut: number;
  track: number;
  speed: number;
}

function tickStep(zoom: number): number {
  if (zoom >= 160) return 0.5;
  if (zoom >= 80) return 1;
  if (zoom >= 40) return 2;
  if (zoom >= 20) return 5;
  return 10;
}

export function TimelineView(): ReactElement {
  const timeline = useEditor((s) => s.timeline);
  const zoom = useEditor((s) => s.zoom);
  const playhead = useEditor((s) => s.playhead);
  const selection = useEditor((s) => s.selection);
  const pendingCuts = useEditor((s) => s.pendingCuts);
  const tracks = trackCount();
  const [drag, setDrag] = useState<DragState | null>(null);
  const [dragDelta, setDragDelta] = useState(0);
  const scrollerRef = useRef<HTMLDivElement>(null);

  const duration = Math.max(20, timeline.clips.reduce((max, clip) => Math.max(max, clipEnd(clip)), 0) + 6);
  const step = tickStep(zoom);
  const ticks: number[] = [];
  for (let t = 0; t <= duration; t += step) ticks.push(Number(t.toFixed(3)));

  const timeFromEvent = useCallback(
    (clientX: number): number => {
      const scroller = scrollerRef.current;
      if (!scroller) return 0;
      const rect = scroller.getBoundingClientRect();
      const x = clientX - rect.left + scroller.scrollLeft;
      return Math.max(0, x / zoom);
    },
    [zoom],
  );

  const beginDrag = (event: ReactPointerEvent, clip: Clip, mode: DragMode) => {
    event.stopPropagation();
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
    select([clip.id]);
    setDrag({
      clipId: clip.id,
      mode,
      pointerStartX: event.clientX,
      originalStart: clip.start,
      originalIn: clip.inPoint,
      originalOut: clip.outPoint,
      track: clip.track,
      speed: clip.speed,
    });
    setDragDelta(0);
  };

  const onPointerMove = (event: ReactPointerEvent) => {
    if (!drag) return;
    const deltaSeconds = (event.clientX - drag.pointerStartX) / zoom;
    setDragDelta(deltaSeconds);
  };

  const endDrag = () => {
    if (!drag) return;
    if (Math.abs(dragDelta) > 0.001) {
      if (drag.mode === 'move') {
        moveClipTo(drag.clipId, Math.max(0, drag.originalStart + dragDelta), drag.track);
      } else if (drag.mode === 'trim-start') {
        trimClipTo(drag.clipId, 'start', Math.max(0, drag.originalStart + dragDelta));
      } else {
        trimClipTo(drag.clipId, 'end', Math.max(drag.originalStart + 0.1, drag.originalStart + dragDelta));
      }
    }
    setDrag(null);
    setDragDelta(0);
  };

  return (
    <section className="panel timeline-panel">
      <div className="panel-head">
        <h2>Timeline</h2>
        <div className="timeline-tools">
          <button className="btn small" onClick={splitAtPlayhead} title="Split at playhead (S)"><IconScissors size={13} /> Split</button>
          <button className="btn small" onClick={deleteSelected} title="Delete the selected clip (Del)"><IconTrash size={13} /> Delete</button>
          <button className="btn small" onClick={duplicateSelected} title="Duplicate the selected clip (D)"><IconCopy size={13} /> Duplicate</button>
          <button className="btn small" onClick={() => closeGapsOnTrack(0)} title="Remove gaps on the main track"><IconGap size={13} /> Close gaps</button>
          <span className="divider" />
          <label className="zoom">
            <IconZoomIn size={13} />
            <input
              type="range"
              min={12}
              max={240}
              value={zoom}
              onChange={(event) => setZoom(Number(event.target.value))}
              aria-label="Timeline zoom"
            />
          </label>
        </div>
      </div>
      <div className="timeline-scroll" ref={scrollerRef}>
        <div className="timeline-content" style={{ width: `${duration * zoom}px` }}>
          <div
            className="ruler"
            onPointerDown={(event) => {
              setPlayhead(timeFromEvent(event.clientX));
              const move = (moveEvent: PointerEvent) => setPlayhead(timeFromEvent(moveEvent.clientX));
              const up = () => {
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', up);
              };
              window.addEventListener('pointermove', move);
              window.addEventListener('pointerup', up);
            }}
          >
            {ticks.map((tick) => (
              <span key={tick} className="tick" style={{ left: `${tick * zoom}px` }}>
                {formatTime(tick)}
              </span>
            ))}
          </div>

          {Array.from({ length: tracks }, (_, index) => index).map((track) => (
            <div
              key={track}
              className="track"
              style={{ height: `${TRACK_HEIGHT}px` }}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              <span className="track-label">{track === 0 ? 'Main' : `Overlay ${track}`}</span>
              {timeline.clips
                .filter((clip) => clip.track === track)
                .map((clip) => {
                  const active = drag?.clipId === clip.id;
                  const shift = active ? dragDelta : 0;
                  let left = clip.start * zoom;
                  let width = clipDuration(clip) * zoom;
                  if (active && drag?.mode === 'move') left = Math.max(0, (clip.start + shift) * zoom);
                  if (active && drag?.mode === 'trim-start') {
                    const newStart = Math.max(0, clip.start + shift);
                    width = Math.max(8, (clipEnd(clip) - newStart) * zoom);
                    left = newStart * zoom;
                  }
                  if (active && drag?.mode === 'trim-end') {
                    width = Math.max(8, (clipDuration(clip) + shift) * zoom);
                  }
                  const asset = timeline.assets.find((a) => a.id === clip.assetId);
                  const selected = selection.includes(clip.id);
                  const showWave = Boolean(asset?.waveform) && (asset?.kind === 'audio' || clip.track > 0);
                  const waveStyle = showWave
                    ? {
                        backgroundImage: `url(${asset?.waveform})`,
                        backgroundSize: `${(asset?.duration ?? 0) * zoom}px 100%`,
                        backgroundPosition: `${-clip.inPoint * zoom}px center`,
                        backgroundRepeat: 'no-repeat',
                      }
                    : undefined;
                  return (
                    <div
                      key={clip.id}
                      className={`clip ${selected ? 'selected' : ''} kind-${asset?.kind ?? 'video'}`}
                      style={{ left: `${left}px`, width: `${width}px`, ...waveStyle }}
                      onPointerDown={(event) => beginDrag(event, clip, 'move')}
                      onPointerMove={onPointerMove}
                      onPointerUp={endDrag}
                      title={`${asset?.name ?? 'clip'} · ${formatTime(clip.start)} → ${formatTime(clipEnd(clip))}`}
                    >
                      <div
                        className="clip-handle left"
                        onPointerDown={(event) => beginDrag(event, clip, 'trim-start')}
                      />
                      {clip.transition && clip.transition.type !== 'none' && (
                        <span className="clip-transition" title={`${clip.transition.type} · ${clip.transition.duration.toFixed(2)}s`} />
                      )}
                      <span className="clip-name">{asset?.name ?? 'clip'}</span>
                      <span className="clip-time">{formatDuration(clipDuration(clip))}</span>
                      <div
                        className="clip-handle right"
                        onPointerDown={(event) => beginDrag(event, clip, 'trim-end')}
                      />
                    </div>
                  );
                })}
            </div>
          ))}

          {timeline.captions.length > 0 && (
            <div className="track caption-track" style={{ height: '46px' }}>
              <span className="track-label">Captions</span>
              {timeline.captions.map((caption) => (
                <div
                  key={caption.id}
                  className="caption-block"
                  style={{ left: `${caption.start * zoom}px`, width: `${Math.max(6, (caption.end - caption.start) * zoom)}px` }}
                  title={caption.text}
                  onPointerDown={() => setPlayhead(caption.start)}
                >
                  {caption.text}
                </div>
              ))}
            </div>
          )}

          {pendingCuts?.map((cut, index) => (
            <div
              key={`${cut.start}-${index}`}
              className="cut-overlay"
              style={{ left: `${cut.start * zoom}px`, width: `${Math.max(2, (cut.end - cut.start) * zoom)}px` }}
              title="Will be removed when you apply the cuts"
            />
          ))}

          <div className="playhead" style={{ left: `${playhead * zoom}px` }}>
            <span className="playhead-handle" />
          </div>
        </div>
      </div>
    </section>
  );
}

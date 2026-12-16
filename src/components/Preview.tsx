import { useEffect, useRef } from 'react';
import type { ReactElement } from 'react';
import { clipEnd } from '../../core/timeline.ts';
import type { Clip, MediaAsset } from '../../core/types.ts';
import { projectDuration, setPlayhead, setPlaying, useEditor } from '../store.ts';
import { IconPause, IconPlay, IconStart } from './Icons.tsx';
import { WelcomeOverlay } from './WelcomeOverlay.tsx';
import { formatTime, toFileUrl } from '../utils.ts';

interface LayerProps {
  clip: Clip;
  asset: MediaAsset;
  playhead: number;
  playing: boolean;
  settingsWidth: number;
  settingsHeight: number;
}

function VideoLayer({ clip, asset, playhead, playing, settingsWidth, settingsHeight }: LayerProps): ReactElement | null {
  const videoRef = useRef<HTMLVideoElement>(null);
  const localTime = clip.inPoint + (playhead - clip.start) * clip.speed;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (Math.abs(video.currentTime - localTime) > 0.25) {
      video.currentTime = Math.max(0, Math.min(localTime, (asset.duration || localTime) - 0.05));
    }
    video.playbackRate = clip.speed;
    video.volume = clip.muted ? 0 : Math.min(1, Math.max(0, clip.volume));
    if (playing) void video.play().catch(() => undefined);
    else video.pause();
  }, [asset.duration, clip.muted, clip.speed, clip.volume, localTime, playing]);

  const cssFilter = `brightness(${(1 + clip.filters.brightness).toFixed(3)}) contrast(${clip.filters.contrast.toFixed(
    3,
  )}) saturate(${clip.filters.saturation.toFixed(3)})`;
  const style: Record<string, string | number> = {
    filter: cssFilter,
    left: `${(clip.transform.x / Math.max(1, settingsWidth)) * 100}%`,
    top: `${(clip.transform.y / Math.max(1, settingsHeight)) * 100}%`,
    width: `${(clip.transform.width / Math.max(1, settingsWidth)) * 100}%`,
    height: `${(clip.transform.height / Math.max(1, settingsHeight)) * 100}%`,
    opacity: clip.opacity,
    zIndex: clip.track + 1,
  };

  if (asset.kind === 'audio') return null;
  if (asset.kind === 'image') {
    return <img className="preview-layer" style={style} src={toFileUrl(asset.path)} alt={asset.name} />;
  }
  return <video ref={videoRef} className="preview-layer" style={style} src={toFileUrl(asset.path)} muted={clip.muted} playsInline />;
}

interface PreviewProps {
  onImport: () => void;
  onOpen: () => void;
}

export function Preview({ onImport, onOpen }: PreviewProps): ReactElement {
  const timeline = useEditor((s) => s.timeline);
  const playhead = useEditor((s) => s.playhead);
  const playing = useEditor((s) => s.playing);
  const duration = projectDuration();
  const active = timeline.clips
    .filter((clip) => playhead >= clip.start && playhead < clipEnd(clip))
    .sort((a, b) => a.track - b.track);
  const caption = timeline.captions.find((c) => playhead >= c.start && playhead <= c.end);

  return (
    <section className="panel preview-panel">
      <div className="panel-head">
        <h2>Preview</h2>
        <span className="muted small">{formatTime(playhead, true)} / {formatTime(duration, true)}</span>
      </div>
      <div className="preview-stage" style={{ aspectRatio: `${timeline.settings.width} / ${timeline.settings.height}` }}>
        {timeline.clips.length === 0 && <WelcomeOverlay onImport={onImport} onOpen={onOpen} />}
        {timeline.clips.length > 0 && active.length === 0 && (
          <div className="preview-empty">Nothing at the playhead</div>
        )}
        {active.map((clip) => {
          const asset = timeline.assets.find((a) => a.id === clip.assetId);
          if (!asset) return null;
          return (
            <VideoLayer
              key={clip.id}
              clip={clip}
              asset={asset}
              playhead={playhead}
              playing={playing}
              settingsWidth={timeline.settings.width}
              settingsHeight={timeline.settings.height}
            />
          );
        })}
        {(timeline.texts ?? [])
          .filter((text) => playhead >= text.start && playhead <= text.end)
          .map((text) => (
            <div
              key={text.id}
              className="preview-text"
              style={{
                top: text.position === 'top' ? '8%' : text.position === 'middle' ? '45%' : '78%',
                color: text.color,
                fontWeight: text.bold ? 700 : 500,
                fontSize: `${(text.fontSize / timeline.settings.height) * 100}cqh`,
                textShadow: '0 3px 14px rgba(0,0,0,0.85)',
              }}
            >
              {text.text}
            </div>
          ))}
        {caption && (
          <div
            className="preview-caption"
            style={{
              fontSize: `${timeline.settings.captionFontSize / 2.2}px`,
              color: timeline.settings.captionColor,
              textShadow: timeline.settings.captionOutline ? '0 2px 6px rgba(0,0,0,0.9)' : 'none',
            }}
          >
            {caption.text}
          </div>
        )}
      </div>
      <div className="transport">
        <button className="btn icon" onClick={() => setPlayhead(0)} title="Go to the start (Home)">
          <IconStart />
        </button>
        <button className="btn primary play-btn" onClick={() => setPlaying(!playing)} title="Play or pause (Space)">
          {playing ? <IconPause /> : <IconPlay />}
          {playing ? 'Pause' : 'Play'}
        </button>
        <input
          className="scrub"
          type="range"
          min={0}
          max={Math.max(0.1, duration)}
          step={0.01}
          value={playhead}
          onChange={(event) => setPlayhead(Number(event.target.value))}
          aria-label="Playhead"
        />
      </div>
    </section>
  );
}

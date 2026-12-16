import { useEffect, useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import { parseSubtitles, toSrt } from '../../core/captions.ts';
import { buildSegments, findFillerCuts } from '../../core/transcript.ts';
import type { MediaAsset } from '../../core/types.ts';
import { bridge } from '../api.ts';
import {
  applyPendingCuts,
  clearPendingCuts,
  addText,
  removeCaption,
  removeText,
  setBusy,
  setCaptions,
  setPlayhead,
  setTranscript,
  updateSettings,
  stageSourceCuts,
  toast,
  updateCaption,
  updateText,
  useEditor,
} from '../store.ts';
import { formatDuration, formatTime } from '../utils.ts';

type Tab = 'captions' | 'autocut' | 'transcript' | 'text';

interface Props {
  onApplyCuts: () => void;
}

export function AiPanel({ onApplyCuts }: Props): ReactElement {
  const [tab, setTab] = useState<Tab>('captions');
  const timeline = useEditor((s) => s.timeline);
  const transcript = useEditor((s) => s.transcript);
  const pendingCuts = useEditor((s) => s.pendingCuts);
  const playhead = useEditor((s) => s.playhead);
  const [assetId, setAssetId] = useState<string>('');
  const [noiseDb, setNoiseDb] = useState(-30);
  const [minSilence, setMinSilence] = useState(0.6);

  const audioAssets = useMemo(
    () => timeline.assets.filter((asset) => asset.hasAudio || asset.kind === 'audio'),
    [timeline.assets],
  );

  useEffect(() => {
    if (!assetId && audioAssets.length > 0) setAssetId(audioAssets[0].id);
  }, [assetId, audioAssets]);

  const asset: MediaAsset | undefined = audioAssets.find((a) => a.id === assetId);
  const segments = useMemo(() => (transcript ? buildSegments(transcript.words) : []), [transcript]);
  const transcriptOffset = useMemo(() => {
    if (!transcript) return 0;
    const clip = timeline.clips.filter((c) => c.assetId === transcript.assetId).sort((a, b) => a.start - b.start)[0];
    return clip ? clip.start - clip.inPoint : 0;
  }, [timeline.clips, transcript]);

  const generateCaptions = async () => {
    if (!asset) {
      toast('Import a video with sound first', 'error');
      return;
    }
    setBusy({ label: 'Transcribing audio', percent: 35 });
    try {
      const words = await bridge.transcribe(asset.path, '');
      if (words.length === 0) {
        toast('No speech found in this clip', 'error');
        return;
      }
      setTranscript(asset.id, words);
      setTab('transcript');
      toast(`${words.length} words transcribed`);
    } catch (error) {
      toast(String((error as Error).message), 'error');
    } finally {
      setBusy(null);
    }
  };

  const importSubtitles = async () => {
    const path = await bridge.chooseSubtitles();
    if (!path) return;
    try {
      const text = await bridge.readText(path);
      const captions = parseSubtitles(text);
      if (captions.length === 0) {
        toast('That file has no readable cues', 'error');
        return;
      }
      setCaptions([...timeline.captions, ...captions]);
      toast(`${captions.length} captions imported`);
    } catch (error) {
      toast(String((error as Error).message), 'error');
    }
  };

  const exportSubtitles = async () => {
    if (timeline.captions.length === 0) {
      toast('There are no captions to export', 'error');
      return;
    }
    const path = await bridge.chooseSavePath(`${timeline.name || 'captions'}.srt`);
    if (!path) return;
    await bridge.writeText(path, toSrt(timeline.captions));
    toast('Subtitles saved');
  };

  const analyzeSilence = async () => {
    if (!asset) return;
    setBusy({ label: 'Listening for silence', percent: 50 });
    try {
      const cuts = await bridge.detectSilence(asset.path, asset.duration, {
        noiseDb,
        minSilence,
        padding: 0.12,
        minCut: 0.25,
      });
      stageSourceCuts(asset.id, cuts);
      if (cuts.length > 0) toast(`Found ${cuts.length} silent stretches`);
    } catch (error) {
      toast(String((error as Error).message), 'error');
    } finally {
      setBusy(null);
    }
  };

  const removeFillers = () => {
    if (!transcript) {
      toast('Generate captions first so CutEdit knows the words', 'error');
      return;
    }
    const cuts = findFillerCuts(transcript.words);
    if (cuts.length === 0) {
      toast('No filler words found');
      return;
    }
    stageSourceCuts(transcript.assetId, cuts);
    toast(`Found ${cuts.length} filler words`);
  };

  const pendingTotal = (pendingCuts ?? []).reduce((sum, cut) => sum + (cut.end - cut.start), 0);

  return (
    <section className="panel ai-panel">
      <div className="panel-head">
        <div className="tabs">
          <button className={tab === 'captions' ? 'tab active' : 'tab'} onClick={() => setTab('captions')}>Captions</button>
          <button className={tab === 'autocut' ? 'tab active' : 'tab'} onClick={() => setTab('autocut')}>Auto-cut</button>
          <button className={tab === 'transcript' ? 'tab active' : 'tab'} onClick={() => setTab('transcript')}>Transcript</button>
          <button className={tab === 'text' ? 'tab active' : 'tab'} onClick={() => setTab('text')}>Text</button>
        </div>
        <div className="ai-head-right">
          <select value={assetId} onChange={(event) => setAssetId(event.target.value)} aria-label="Audio source">
            {audioAssets.length === 0 && <option value="">No audio yet</option>}
            {audioAssets.map((item) => (
              <option key={item.id} value={item.id}>{item.name}</option>
            ))}
          </select>
          {pendingCuts && pendingCuts.length > 0 && (
            <div className="pending">
              <span>{pendingCuts.length} cuts · {formatDuration(pendingTotal)}</span>
              <button className="btn small primary" onClick={onApplyCuts}>Apply cuts</button>
              <button className="btn small ghost" onClick={clearPendingCuts}>Dismiss</button>
            </div>
          )}
        </div>
      </div>

      {tab === 'captions' && (
        <div className="ai-body">
          <div className="ai-actions">
            <button className="btn primary" onClick={() => void generateCaptions()} disabled={!asset}>Generate captions</button>
            <button className="btn" onClick={() => void importSubtitles()}>Import SRT / VTT</button>
            <button className="btn" onClick={() => void exportSubtitles()}>Export SRT</button>
            <label className="checkbox-field">
              <input
                type="checkbox"
                checked={timeline.settings.burnCaptions}
                onChange={(event) => updateSettings({ burnCaptions: event.target.checked })}
              />
              <span>Burn captions into the exported video</span>
            </label>
          </div>
          <div className="caption-list">
            {timeline.captions.length === 0 && (
              <p className="muted small">
                Generate captions from the selected clip's audio (needs a speech-to-text key in Settings), or import an SRT file.
              </p>
            )}
            {timeline.captions.map((caption) => (
              <div key={caption.id} className="caption-row">
                <button className="time" onClick={() => setPlayhead(caption.start)}>{formatTime(caption.start, true)}</button>
                <textarea
                  defaultValue={caption.text}
                  onBlur={(event) => updateCaption(caption.id, { text: event.target.value })}
                  rows={1}
                />
                <button className="btn tiny ghost" onClick={() => removeCaption(caption.id)}>x</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'autocut' && (
        <div className="ai-body">
          <div className="ai-actions column">
            <label className="slider-field">
              <span className="label">Silence threshold: {noiseDb} dB</span>
              <input type="range" min={-50} max={-10} step={1} value={noiseDb} onChange={(event) => setNoiseDb(Number(event.target.value))} />
            </label>
            <label className="slider-field">
              <span className="label">Minimum silence: {minSilence.toFixed(1)}s</span>
              <input type="range" min={0.2} max={2} step={0.1} value={minSilence} onChange={(event) => setMinSilence(Number(event.target.value))} />
            </label>
            <div className="row">
              <button className="btn primary" onClick={() => void analyzeSilence()} disabled={!asset}>Find silence</button>
              <button className="btn" onClick={removeFillers}>Remove filler words</button>
            </div>
            <p className="muted small">
              Silence detection runs locally with ffmpeg. Filler words use the transcript, so generate captions first.
              Nothing changes until you press Apply cuts.
            </p>
          </div>
          <div className="cut-list">
            {(pendingCuts ?? []).length === 0 && <p className="muted small">No cuts staged yet.</p>}
            {(pendingCuts ?? []).map((cut, index) => (
              <div key={`${cut.start}-${index}`} className="cut-row">
                <button className="time" onClick={() => setPlayhead(cut.start)}>{formatTime(cut.start, true)}</button>
                <span className="muted">→</span>
                <span className="mono">{formatTime(cut.end, true)}</span>
                <span className="muted small">{formatDuration(cut.end - cut.start)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'text' && (
        <div className="ai-body">
          <div className="ai-actions column">
            <button className="btn primary" onClick={() => addText(playhead)}>
              Add text at the playhead
            </button>
            <p className="muted small">
              Text sits over the picture and is burned into the export. Use it for titles, hooks and lower thirds.
            </p>
          </div>
          <div className="segment-list">
            {(timeline.texts ?? []).length === 0 && <p className="muted small">No text yet.</p>}
            {(timeline.texts ?? []).map((text) => (
              <div key={text.id} className="text-row">
                <textarea
                  defaultValue={text.text}
                  rows={1}
                  onBlur={(event) => updateText(text.id, { text: event.target.value })}
                />
                <select className="select" value={text.position} onChange={(event) => updateText(text.id, { position: event.target.value as 'top' | 'middle' | 'bottom' })}>
                  <option value="top">Top</option>
                  <option value="middle">Middle</option>
                  <option value="bottom">Bottom</option>
                </select>
                <input
                  className="number-input"
                  type="number"
                  min={16}
                  max={200}
                  value={text.fontSize}
                  onChange={(event) => updateText(text.id, { fontSize: Number(event.target.value) })}
                />
                <input
                  type="color"
                  className="color-input"
                  value={text.color}
                  onChange={(event) => updateText(text.id, { color: event.target.value })}
                />
                <button className="btn tiny ghost" onClick={() => removeText(text.id)}>x</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'transcript' && (
        <div className="ai-body">
          {!transcript ? (
            <p className="muted small">
              No transcript yet. Generate captions to unlock text-based editing: delete a line here and the matching
              video is cut out of the timeline.
            </p>
          ) : (
            <div className="segment-list">
              {segments.map((segment) => (
                <div key={segment.id} className="segment-row">
                  <button className="time" onClick={() => setPlayhead(segment.start + transcriptOffset)}>
                    {formatTime(segment.start + transcriptOffset, true)}
                  </button>
                  <span className="segment-text">{segment.text}</span>
                  <button
                    className="btn tiny"
                    title="Remove this line and the video with it"
                    onClick={() => {
                      stageSourceCuts(transcript.assetId, [{ start: segment.start, end: segment.end }]);
                      applyPendingCuts();
                    }}
                  >
                    Cut
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

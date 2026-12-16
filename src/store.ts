// One small store for the whole editor: the project, the selection, the
// playhead and undo history. No state library, just React's own subscription.

import { useSyncExternalStore } from 'react';
import { emptyTimeline } from '../core/defaults.ts';
import { newId } from '../core/ids.ts';
import {
  addClip as addClipToTimeline,
  clipDuration,
  clipEnd,
  clipsOnTrack,
  closeGaps,
  findClip,
  mapSourceRangeToTimeline,
  moveClip,
  removeClip,
  rippleDeleteRange,
  rippleDeleteRanges,
  setTransition as setTransitionOnTimeline,
  splitAt,
  timelineDuration,
  trackEnd,
  trimClip,
  updateClip,
  type TrimEdge,
} from '../core/timeline.ts';
import { wordsToCaptions } from '../core/transcript.ts';
import { normalizeCaptions } from '../core/captions.ts';
import type { Caption, MediaAsset, SourceCut, TextOverlay, Timeline, TimelineCut, TranscriptWord } from '../core/types.ts';

export interface BusyState {
  label: string;
  percent: number;
  cancellable?: boolean;
}

export interface EditorState {
  timeline: Timeline;
  selection: string[];
  playhead: number;
  playing: boolean;
  /** Timeline zoom, in pixels per second. */
  zoom: number;
  busy: BusyState | null;
  toast: { message: string; kind: 'info' | 'error' } | null;
  projectPath: string | null;
  dirty: boolean;
  transcript: { assetId: string; words: TranscriptWord[] } | null;
  pendingCuts: TimelineCut[] | null;
  past: Timeline[];
  future: Timeline[];
}

const MAX_HISTORY = 60;

let state: EditorState = {
  timeline: emptyTimeline(),
  selection: [],
  playhead: 0,
  playing: false,
  zoom: 60,
  busy: null,
  toast: null,
  projectPath: null,
  dirty: false,
  transcript: null,
  pendingCuts: null,
  past: [],
  future: [],
};

const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getState(): EditorState {
  return state;
}

function set(patch: Partial<EditorState>): void {
  state = { ...state, ...patch };
  emit();
}

export function useEditor<T>(selector: (value: EditorState) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => selector(state),
    () => selector(state),
  );
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;
export function toast(message: string, kind: 'info' | 'error' = 'info'): void {
  set({ toast: { message, kind } });
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => set({ toast: null }), kind === 'error' ? 9000 : 4000);
}

export function dismissToast(): void {
  set({ toast: null });
}

/** Every edit goes through here so undo works everywhere. */
export function commit(next: Timeline, options: { history?: boolean } = {}): void {
  if (options.history === false) {
    set({ timeline: next, dirty: true });
    return;
  }
  set({
    timeline: next,
    dirty: true,
    past: [...state.past, state.timeline].slice(-MAX_HISTORY),
    future: [],
  });
}

export function undo(): void {
  const previous = state.past[state.past.length - 1];
  if (!previous) return;
  set({
    timeline: previous,
    past: state.past.slice(0, -1),
    future: [state.timeline, ...state.future].slice(0, MAX_HISTORY),
    selection: [],
  });
}

export function redo(): void {
  const next = state.future[0];
  if (!next) return;
  set({
    timeline: next,
    future: state.future.slice(1),
    past: [...state.past, state.timeline].slice(-MAX_HISTORY),
    selection: [],
  });
}

export function loadTimeline(timeline: Timeline, projectPath: string | null): void {
  set({
    timeline,
    projectPath,
    dirty: false,
    selection: [],
    playhead: 0,
    playing: false,
    past: [],
    future: [],
    transcript: null,
    pendingCuts: null,
  });
}

export function setProjectPath(path: string | null): void {
  set({ projectPath: path, dirty: false });
}

export function addAssets(assets: MediaAsset[]): void {
  if (assets.length === 0) return;
  commit({ ...state.timeline, assets: [...state.timeline.assets, ...assets] });
  toast(`${assets.length} file${assets.length > 1 ? 's' : ''} imported`);
}

export function addAssetToTimeline(assetId: string, track = 0): void {
  try {
    const { timeline, clip } = addClipToTimeline(state.timeline, { assetId, track });
    commit(timeline);
    set({ selection: [clip.id] });
  } catch (error) {
    toast(String((error as Error).message), 'error');
  }
}

export function select(ids: string[]): void {
  set({ selection: ids });
}

export function setPlayhead(time: number): void {
  const max = Math.max(0, timelineDuration(state.timeline));
  set({ playhead: Math.min(Math.max(0, time), max) });
}

export function setPlaying(playing: boolean): void {
  set({ playing });
}

export function setZoom(zoom: number): void {
  set({ zoom: Math.min(240, Math.max(12, zoom)) });
}

export function patchClip(clipId: string, patch: Parameters<typeof updateClip>[2]): void {
  commit(updateClip(state.timeline, clipId, patch));
}

export function setClipTransition(clipId: string, type: 'none' | 'crossfade' | 'dissolve' | 'slide', duration: number): void {
  commit(setTransitionOnTimeline(state.timeline, clipId, type, duration));
}

export function setClipFilter(clipId: string, key: 'brightness' | 'contrast' | 'saturation', value: number): void {
  const clip = findClip(state.timeline, clipId);
  if (!clip) return;
  commit(updateClip(state.timeline, clipId, { filters: { ...clip.filters, [key]: value } }));
}

export function resetClipFilters(clipId: string): void {
  commit(updateClip(state.timeline, clipId, { filters: { brightness: 0, contrast: 1, saturation: 1 } }));
}

export function moveClipTo(clipId: string, start: number, track?: number): void {
  commit(moveClip(state.timeline, clipId, start, track));
}

export function trimClipTo(clipId: string, edge: TrimEdge, time: number): void {
  commit(trimClip(state.timeline, clipId, edge, time));
}

export function deleteSelected(): void {
  if (state.selection.length === 0) return;
  const next = state.selection.reduce((acc, id) => removeClip(acc, id), state.timeline);
  commit(next);
  set({ selection: [] });
}

export function splitAtPlayhead(): void {
  const next = splitAt(state.timeline, state.playhead);
  if (next === state.timeline) {
    toast('Nothing to split at the playhead', 'error');
    return;
  }
  commit(next);
}

export function closeGapsOnTrack(track: number): void {
  commit(closeGaps(state.timeline, track));
}

export function rippleCut(range: TimelineCut): void {
  commit(rippleDeleteRange(state.timeline, range));
}

export function rippleCuts(ranges: TimelineCut[]): void {
  if (ranges.length === 0) return;
  commit(rippleDeleteRanges(state.timeline, ranges));
}

export function updateSettings(patch: Partial<Timeline['settings']>): void {
  set({ timeline: { ...state.timeline, settings: { ...state.timeline.settings, ...patch } }, dirty: true });
}

export function setCaptions(captions: Caption[]): void {
  commit({ ...state.timeline, captions: normalizeCaptions(captions) });
}

export function updateCaption(id: string, patch: Partial<Caption>): void {
  setCaptions(state.timeline.captions.map((c) => (c.id === id ? { ...c, ...patch } : c)));
}

export function removeCaption(id: string): void {
  setCaptions(state.timeline.captions.filter((c) => c.id !== id));
}

export function addText(at: number): void {
  const overlay: TextOverlay = {
    id: newId('text'),
    start: Math.max(0, at),
    end: Math.max(0, at) + 3,
    text: 'Your text here',
    position: 'middle',
    fontSize: 64,
    color: '#FFFFFF',
    bold: true,
  };
  commit({ ...state.timeline, texts: [...(state.timeline.texts ?? []), overlay] });
}

export function updateText(id: string, patch: Partial<TextOverlay>): void {
  commit({
    ...state.timeline,
    texts: (state.timeline.texts ?? []).map((text) => (text.id === id ? { ...text, ...patch } : text)),
  });
}

export function removeText(id: string): void {
  commit({ ...state.timeline, texts: (state.timeline.texts ?? []).filter((text) => text.id !== id) });
}

export function setTranscript(assetId: string, words: TranscriptWord[]): void {
  const offset = firstClipStartForAsset(assetId);
  const captions = wordsToCaptions(words, { offset });
  commit({ ...state.timeline, captions: normalizeCaptions([...state.timeline.captions, ...captions]) });
  set({ transcript: { assetId, words } });
}

function firstClipStartForAsset(assetId: string): number {
  const clip = state.timeline.clips.filter((c) => c.assetId === assetId).sort((a, b) => a.start - b.start)[0];
  return clip ? clip.start - clip.inPoint : 0;
}

/** Turn source-time cuts (silence, fillers) into timeline cuts, ready to review. */
export function stageSourceCuts(assetId: string, cuts: SourceCut[]): void {
  const ranges: TimelineCut[] = cuts.flatMap((cut) =>
    mapSourceRangeToTimeline(state.timeline, assetId, cut.start, cut.end),
  );
  set({ pendingCuts: ranges });
  if (ranges.length === 0) toast('Nothing to cut', 'error');
}

export function applyPendingCuts(): void {
  const ranges = state.pendingCuts;
  if (!ranges || ranges.length === 0) return;
  const total = ranges.reduce((sum, r) => sum + (r.end - r.start), 0);
  commit(rippleDeleteRanges(state.timeline, ranges));
  set({ pendingCuts: null });
  toast(`Removed ${ranges.length} range${ranges.length > 1 ? 's' : ''} (${total.toFixed(1)}s)`);
}

export function clearPendingCuts(): void {
  set({ pendingCuts: null });
}

export function setBusy(busy: BusyState | null): void {
  set({ busy });
}

export function setBusyProgress(percent: number, stage?: string): void {
  if (!state.busy) return;
  set({ busy: { ...state.busy, percent, label: stage ?? state.busy.label } });
}

export function renameProject(name: string): void {
  set({ timeline: { ...state.timeline, name }, dirty: true });
}

export function newProject(): void {
  loadTimeline(emptyTimeline(), null);
}

export function selectionClip(): ReturnType<typeof findClip> {
  const id = state.selection[0];
  return id ? findClip(state.timeline, id) : undefined;
}

export function projectDuration(): number {
  return timelineDuration(state.timeline);
}

export function activeClipsAt(time: number): { clipId: string; track: number; localTime: number }[] {
  return state.timeline.clips
    .filter((clip) => time >= clip.start && time < clipEnd(clip))
    .sort((a, b) => a.track - b.track)
    .map((clip) => ({ clipId: clip.id, track: clip.track, localTime: (time - clip.start) * clip.speed + clip.inPoint }));
}

export function nextClipBoundary(time: number): number {
  const boundaries = state.timeline.clips.flatMap((clip) => [clip.start, clipEnd(clip)]);
  const next = boundaries.filter((b) => b > time + 0.001).sort((a, b) => a - b)[0];
  return next ?? time;
}

export function previousClipBoundary(time: number): number {
  const boundaries = state.timeline.clips.flatMap((clip) => [clip.start, clipEnd(clip)]);
  const previous = boundaries.filter((b) => b < time - 0.001).sort((a, b) => b - a)[0];
  return previous ?? 0;
}

export function duplicateSelected(): void {
  const clip = selectionClip();
  if (!clip) return;
  const copy = { ...clip, id: newId('clip'), start: clipEnd(clip) };
  commit({ ...state.timeline, clips: [...state.timeline.clips, copy] });
  set({ selection: [copy.id] });
}

export function clipLength(clipId: string): number {
  const clip = findClip(state.timeline, clipId);
  return clip ? clipDuration(clip) : 0;
}

export function trackCount(): number {
  const tracks = new Set(state.timeline.clips.map((c) => c.track));
  tracks.add(0);
  tracks.add(1);
  return Math.max(...tracks) + 1;
}

export function clipsForTrack(track: number): ReturnType<typeof clipsOnTrack> {
  return clipsOnTrack(state.timeline, track);
}

export function endOfTrack(track: number): number {
  return trackEnd(state.timeline, track);
}

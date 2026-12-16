// Pure timeline operations. No Electron, no ffmpeg: every edit the UI can make
// is a function here, which keeps the editing rules testable on their own.

import { defaultTransform, neutralFilters, noTransition } from './defaults.ts';
import { newId } from './ids.ts';
import type { Clip, MediaAsset, Timeline, TimelineCut, Transition } from './types.ts';

const EPSILON = 1e-6;

export function clipDuration(clip: Clip): number {
  return Math.max(0, (clip.outPoint - clip.inPoint) / (clip.speed || 1));
}

export function clipEnd(clip: Clip): number {
  return clip.start + clipDuration(clip);
}

export function tracks(timeline: Timeline): number[] {
  const set = new Set<number>(timeline.clips.map((c) => c.track));
  set.add(0);
  return [...set].sort((a, b) => a - b);
}

export function clipsOnTrack(timeline: Timeline, track: number): Clip[] {
  return timeline.clips
    .filter((c) => c.track === track)
    .sort((a, b) => a.start - b.start);
}

export function trackEnd(timeline: Timeline, track: number): number {
  return clipsOnTrack(timeline, track).reduce((max, c) => Math.max(max, clipEnd(c)), 0);
}

export function timelineDuration(timeline: Timeline): number {
  const clipMax = timeline.clips.reduce((max, c) => Math.max(max, clipEnd(c)), 0);
  const captionMax = timeline.captions.reduce((max, c) => Math.max(max, c.end), 0);
  return Math.max(clipMax, captionMax);
}

export function findClip(timeline: Timeline, clipId: string): Clip | undefined {
  return timeline.clips.find((c) => c.id === clipId);
}

export function assetFor(timeline: Timeline, clip: Clip): MediaAsset | undefined {
  return timeline.assets.find((a) => a.id === clip.assetId);
}

/** The clips that cover a moment on a track, in paint order. */
export function clipsAt(timeline: Timeline, time: number): Clip[] {
  return timeline.clips
    .filter((c) => time >= c.start - EPSILON && time < clipEnd(c) - EPSILON)
    .sort((a, b) => a.track - b.track);
}

export interface AddClipOptions {
  assetId: string;
  track?: number;
  /** Timeline position. Defaults to the end of that track (append). */
  at?: number;
  inPoint?: number;
  outPoint?: number;
}

export function addClip(timeline: Timeline, options: AddClipOptions): { timeline: Timeline; clip: Clip } {
  const asset = timeline.assets.find((a) => a.id === options.assetId);
  if (!asset) throw new Error(`Unknown asset: ${options.assetId}`);
  const track = options.track ?? 0;
  const inPoint = options.inPoint ?? 0;
  const outPoint = options.outPoint ?? (asset.kind === 'image' ? inPoint + 5 : asset.duration);
  if (outPoint <= inPoint) throw new Error('Clip out point must be after its in point');
  const start = options.at ?? trackEnd(timeline, track);
  const clip: Clip = {
    id: newId('clip'),
    assetId: asset.id,
    track,
    start: Math.max(0, start),
    inPoint,
    outPoint,
    speed: 1,
    volume: 1,
    muted: false,
    opacity: 1,
    transform: defaultTransform(timeline.settings.width, timeline.settings.height),
    filters: neutralFilters(),
    transition: noTransition(),
    duck: false,
  };
  return { timeline: { ...timeline, clips: [...timeline.clips, clip] }, clip };
}

export function updateClip(timeline: Timeline, clipId: string, patch: Partial<Clip>): Timeline {
  return {
    ...timeline,
    clips: timeline.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
  };
}

export function removeClip(timeline: Timeline, clipId: string): Timeline {
  return { ...timeline, clips: timeline.clips.filter((c) => c.id !== clipId) };
}

/** Split the clip under `time` on `track`. Returns the timeline unchanged if nothing is there. */
export function splitClip(timeline: Timeline, clipId: string, time: number): Timeline {
  const clip = findClip(timeline, clipId);
  if (!clip) return timeline;
  const offset = (time - clip.start) * (clip.speed || 1);
  const cutAt = clip.inPoint + offset;
  if (offset <= EPSILON || cutAt >= clip.outPoint - EPSILON) return timeline;
  const left: Clip = { ...clip, outPoint: cutAt };
  const right: Clip = {
    ...clip,
    id: newId('clip'),
    start: time,
    inPoint: cutAt,
  };
  return {
    ...timeline,
    clips: timeline.clips.flatMap((c) => (c.id === clipId ? [left, right] : [c])),
  };
}

/** Split every clip that a vertical playhead line crosses. */
export function splitAt(timeline: Timeline, time: number): Timeline {
  let next = timeline;
  for (const clip of timeline.clips) {
    if (time > clip.start + EPSILON && time < clipEnd(clip) - EPSILON) {
      next = splitClip(next, clip.id, time);
    }
  }
  return next;
}

export type TrimEdge = 'start' | 'end';

/**
 * Move one edge of a clip. Trimming the start also moves the clip's position on
 * the timeline, the way every editor does it.
 */
export function trimClip(timeline: Timeline, clipId: string, edge: TrimEdge, time: number): Timeline {
  const clip = findClip(timeline, clipId);
  if (!clip) return timeline;
  const speed = clip.speed || 1;
  const asset = assetFor(timeline, clip);
  const assetDuration = asset?.kind === 'image' ? Number.POSITIVE_INFINITY : asset?.duration ?? clip.outPoint;

  if (edge === 'start') {
    const clampedTime = Math.min(Math.max(0, time), clipEnd(clip) - 0.05);
    const delta = clampedTime - clip.start;
    const nextIn = clip.inPoint + delta * speed;
    if (nextIn < 0) return timeline;
    return updateClip(timeline, clipId, {
      start: clampedTime,
      inPoint: Math.min(nextIn, clip.outPoint - 0.05),
    });
  }

  const clampedTime = Math.max(clip.start + 0.05, time);
  const nextOut = clip.inPoint + (clampedTime - clip.start) * speed;
  return updateClip(timeline, clipId, {
    outPoint: Math.min(nextOut, assetDuration),
  });
}

/**
 * Set the transition into a clip. The clip is pulled left so it overlaps its
 * neighbour by the transition length, which is what the export renders.
 */
export function setTransition(
  timeline: Timeline,
  clipId: string,
  type: Transition['type'],
  duration: number,
): Timeline {
  const clip = findClip(timeline, clipId);
  if (!clip) return timeline;
  const previous = clipsOnTrack(timeline, clip.track).filter((c) => c.id !== clipId && c.start < clip.start).pop();
  const maxOverlap = previous ? Math.min(clipDuration(clip), clipDuration(previous)) * 0.8 : 0;
  const wanted = type === 'none' ? 0 : Math.min(Math.max(0.1, duration), maxOverlap || 0);
  const previousOffset = clip.transition?.type === 'none' ? 0 : clip.transition?.duration ?? 0;
  const start = clip.start + previousOffset - wanted;
  return updateClip(timeline, clipId, {
    start: Math.max(previous ? previous.start + 0.05 : 0, start),
    transition: { type, duration: wanted },
  });
}

/** Move a clip to a new position and/or track. Overlaps on the target track are pushed right. */
export function moveClip(timeline: Timeline, clipId: string, start: number, track?: number): Timeline {
  const clip = findClip(timeline, clipId);
  if (!clip) return timeline;
  const targetTrack = track ?? clip.track;
  const moved: Clip = { ...clip, start: Math.max(0, start), track: targetTrack };
  const others = timeline.clips.filter((c) => c.id !== clipId);
  const occupied = others.filter((c) => c.track === targetTrack);
  let start2 = moved.start;
  const duration = clipDuration(moved);
  // Nudge right until the clip no longer overlaps a neighbour on that track.
  for (const other of occupied.sort((a, b) => a.start - b.start)) {
    const oStart = other.start;
    const oEnd = clipEnd(other);
    if (start2 < oEnd - EPSILON && start2 + duration > oStart + EPSILON) {
      start2 = oEnd;
    }
  }
  const resolved: Clip = { ...moved, start: start2 };
  return { ...timeline, clips: [...others, resolved] };
}

/** Remove the empty space between clips on a track, keeping their order. */
export function closeGaps(timeline: Timeline, track: number): Timeline {
  let cursor = 0;
  const updated = new Map<string, Clip>();
  for (const clip of clipsOnTrack(timeline, track)) {
    updated.set(clip.id, { ...clip, start: cursor });
    cursor += clipDuration(clip);
  }
  return { ...timeline, clips: timeline.clips.map((c) => updated.get(c.id) ?? c) };
}

export function closeAllGaps(timeline: Timeline): Timeline {
  return tracks(timeline).reduce((acc, track) => closeGaps(acc, track), timeline);
}

/**
 * Remove a range from the timeline and pull everything after it left, on every
 * track. This is the operation behind text-based editing and auto-cut.
 */
export function rippleDeleteRange(timeline: Timeline, range: TimelineCut): Timeline {
  const start = Math.max(0, range.start);
  const end = Math.max(start, range.end);
  const length = end - start;
  if (length <= EPSILON) return timeline;

  const clips: Clip[] = [];
  for (const clip of timeline.clips) {
    const cStart = clip.start;
    const cEnd = clipEnd(clip);
    const speed = clip.speed || 1;

    if (cEnd <= start + EPSILON) {
      clips.push(clip);
      continue;
    }
    if (cStart >= end - EPSILON) {
      clips.push({ ...clip, start: cStart - length });
      continue;
    }

    const overlapsStart = cStart < start && cEnd > start + EPSILON;
    const overlapsEnd = cStart < end - EPSILON && cEnd > end;
    const fullyInside = cStart >= start - EPSILON && cEnd <= end + EPSILON;

    if (fullyInside) continue;

    if (overlapsStart && overlapsEnd) {
      // The cut sits inside this clip: keep the head, and move the tail in.
      const head: Clip = { ...clip, outPoint: clip.inPoint + (start - cStart) * speed };
      const tail: Clip = {
        ...clip,
        id: newId('clip'),
        start: start,
        inPoint: clip.inPoint + (end - cStart) * speed,
      };
      clips.push(head, tail);
      continue;
    }

    if (overlapsStart) {
      // The cut eats the clip's tail.
      clips.push({ ...clip, outPoint: clip.inPoint + (start - cStart) * speed });
      continue;
    }

    // The cut eats the clip's head.
    const trim = end - cStart;
    clips.push({
      ...clip,
      start: cStart,
      inPoint: clip.inPoint + trim * speed,
    });
  }

  const captions = timeline.captions
    .flatMap((caption) => {
      if (caption.end <= start + EPSILON) return [caption];
      if (caption.start >= end - EPSILON) return [{ ...caption, start: caption.start - length, end: caption.end - length }];
      // A cue that only partly overlaps the cut is clamped to what survives.
      const newStart = caption.start >= start - EPSILON ? start : caption.start;
      const newEnd = caption.end <= end + EPSILON ? start : caption.end - length;
      if (newEnd - newStart <= 0.01) return [];
      return [{ ...caption, start: newStart, end: newEnd }];
    });

  return { ...timeline, clips, captions };
}

export function rippleDeleteRanges(timeline: Timeline, ranges: TimelineCut[]): Timeline {
  // Latest first, so removing an earlier range cannot move a later one.
  const ordered = [...ranges].sort((a, b) => b.start - a.start);
  return ordered.reduce((acc, range) => rippleDeleteRange(acc, range), timeline);
}

/** Map a range in an asset's own seconds onto the timeline, for every clip using it. */
export function mapSourceRangeToTimeline(timeline: Timeline, assetId: string, start: number, end: number): TimelineCut[] {
  const out: TimelineCut[] = [];
  for (const clip of timeline.clips) {
    if (clip.assetId !== assetId) continue;
    const speed = clip.speed || 1;
    const from = Math.max(start, clip.inPoint);
    const to = Math.min(end, clip.outPoint);
    if (to - from <= EPSILON) continue;
    out.push({
      start: clip.start + (from - clip.inPoint) / speed,
      end: clip.start + (to - clip.inPoint) / speed,
    });
  }
  return out;
}

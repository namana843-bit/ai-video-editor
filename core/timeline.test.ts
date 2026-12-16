import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyTimeline } from './defaults.ts';
import {
  addClip,
  clipDuration,
  clipEnd,
  closeGaps,
  mapSourceRangeToTimeline,
  moveClip,
  rippleDeleteRange,
  rippleDeleteRanges,
  splitAt,
  splitClip,
  timelineDuration,
  trimClip,
} from './timeline.ts';
import type { MediaAsset, Timeline } from './types.ts';

function asset(id: string, duration = 10): MediaAsset {
  return {
    id,
    path: `/media/${id}.mp4`,
    name: `${id}.mp4`,
    kind: 'video',
    duration,
    width: 1920,
    height: 1080,
    fps: 30,
    hasAudio: true,
  };
}

function withClips(): Timeline {
  let timeline = emptyTimeline();
  timeline = { ...timeline, assets: [asset('a', 10), asset('b', 8)] };
  timeline = addClip(timeline, { assetId: 'a', track: 0 }).timeline;
  timeline = addClip(timeline, { assetId: 'b', track: 0 }).timeline;
  return timeline;
}

test('addClip appends to the end of a track', () => {
  const timeline = withClips();
  assert.equal(timeline.clips.length, 2);
  assert.equal(timeline.clips[0].start, 0);
  assert.equal(timeline.clips[1].start, 10);
  assert.equal(timelineDuration(timeline), 18);
});

test('splitClip cuts the clip and keeps both halves continuous', () => {
  const timeline = withClips();
  const first = timeline.clips[0];
  const split = splitClip(timeline, first.id, 4);
  const parts = split.clips.filter((c) => c.assetId === 'a').sort((x, y) => x.start - y.start);
  assert.equal(parts.length, 2);
  assert.equal(parts[0].start, 0);
  assert.equal(parts[0].outPoint, 4);
  assert.equal(parts[1].start, 4);
  assert.equal(parts[1].inPoint, 4);
  assert.equal(clipEnd(parts[1]), 10);
});

test('splitClip does nothing at a clip edge', () => {
  const timeline = withClips();
  const first = timeline.clips[0];
  assert.equal(splitClip(timeline, first.id, 0), timeline);
  assert.equal(splitClip(timeline, first.id, clipEnd(first)), timeline);
});

test('splitAt splits every track under the playhead', () => {
  let timeline = withClips();
  timeline = addClip(timeline, { assetId: 'b', track: 1, at: 2 }).timeline;
  const split = splitAt(timeline, 5);
  assert.equal(split.clips.length, 5);
});

test('trimClip moves the in point and keeps the clip on the timeline', () => {
  const timeline = withClips();
  const first = timeline.clips[0];
  const trimmed = trimClip(timeline, first.id, 'start', 3);
  const clip = trimmed.clips.find((c) => c.id === first.id)!;
  assert.equal(clip.start, 3);
  assert.equal(clip.inPoint, 3);
  assert.equal(clipDuration(clip), 7);
});

test('trimClip clamps the out point to the asset length', () => {
  const timeline = withClips();
  const first = timeline.clips[0];
  const trimmed = trimClip(timeline, first.id, 'end', 99);
  const clip = trimmed.clips.find((c) => c.id === first.id)!;
  assert.equal(clip.outPoint, 10);
});

test('moveClip pushes a clip right instead of overlapping', () => {
  const timeline = withClips();
  const second = timeline.clips[1];
  const moved = moveClip(timeline, second.id, 4);
  const clip = moved.clips.find((c) => c.id === second.id)!;
  assert.equal(clip.start, 10, 'should sit right after the first clip');
});

test('rippleDeleteRange removes a range in the middle and closes the gap', () => {
  const timeline = withClips();
  const cut = rippleDeleteRange(timeline, { start: 4, end: 6 });
  const first = cut.clips.find((c) => c.assetId === 'a' && c.start === 0)!;
  const tail = cut.clips.find((c) => c.assetId === 'a' && c.start === 4)!;
  const second = cut.clips.find((c) => c.assetId === 'b')!;
  assert.equal(first.outPoint, 4, 'head keeps 4s');
  assert.equal(tail.inPoint, 6, 'tail starts at the cut');
  assert.equal(second.start, 8, 'later clip pulled left by 2s');
  assert.equal(timelineDuration(cut), 16);
});

test('rippleDeleteRange handles a range covering a whole clip', () => {
  const timeline = withClips();
  const cut = rippleDeleteRange(timeline, { start: 10, end: 18 });
  assert.equal(cut.clips.filter((c) => c.assetId === 'b').length, 0);
  assert.equal(timelineDuration(cut), 10);
});

test('rippleDeleteRange keeps captions in sync', () => {
  const timeline: Timeline = {
    ...withClips(),
    captions: [
      { id: 'c1', start: 1, end: 2, text: 'before' },
      { id: 'c2', start: 5, end: 6, text: 'inside' },
      { id: 'c3', start: 12, end: 13, text: 'after' },
    ],
  };
  const cut = rippleDeleteRange(timeline, { start: 4, end: 6 });
  const texts = cut.captions.map((c) => c.text);
  assert.deepEqual(texts, ['before', 'after']);
  assert.equal(cut.captions[1].start, 10);
});

test('rippleDeleteRanges applies several cuts without drift', () => {
  const timeline = withClips();
  const cut = rippleDeleteRanges(timeline, [
    { start: 1, end: 2 },
    { start: 5, end: 6 },
  ]);
  assert.equal(timelineDuration(cut), 16);
});

test('mapSourceRangeToTimeline follows the clip position', () => {
  let timeline = withClips();
  timeline = addClip(timeline, { assetId: 'b', track: 1, at: 0, inPoint: 2, outPoint: 6 }).timeline;
  const ranges = mapSourceRangeToTimeline(timeline, 'b', 3, 5);
  assert.equal(ranges.length, 2);
  const overlay = ranges.find((r) => r.start < 10)!;
  assert.equal(overlay.start, 1);
  assert.equal(overlay.end, 3);
});

test('closeGaps removes empty space on a track', () => {
  const timeline = withClips();
  const gapped = { ...timeline, clips: timeline.clips.map((c, i) => (i === 1 ? { ...c, start: 20 } : c)) };
  const closed = closeGaps(gapped, 0);
  const second = closed.clips.find((c) => c.assetId === 'b')!;
  assert.equal(second.start, 10);
});

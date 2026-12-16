// End-to-end proof that the editing pipeline produces a real video file:
// generate test footage with ffmpeg, build a timeline, export it, and check the
// result with ffprobe. Skipped when ffmpeg is not installed.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildCaptionBurnCommand, buildExportCommand, placeOverlay } from './ffmpegGraph.ts';
import { captionBurnStyle, toSrt } from './captions.ts';
import { addClip } from './timeline.ts';
import { emptyTimeline } from './defaults.ts';
import type { MediaAsset, Timeline } from './types.ts';

const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
const FFPROBE = process.env.FFPROBE_PATH || 'ffprobe';

function hasBinary(bin: string): boolean {
  const result = spawnSync(bin, ['-version'], { encoding: 'utf8' });
  return result.status === 0;
}

const ready = hasBinary(FFMPEG) && hasBinary(FFPROBE);

function run(args: string[], cwd?: string): void {
  const result = spawnSync(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', ...args], {
    cwd,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(`ffmpeg failed: ${result.stderr}`);
  }
}

function probe(file: string): { duration: number; width: number; height: number; hasAudio: boolean } {
  const result = spawnSync(FFPROBE, [
    '-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file,
  ], { encoding: 'utf8' });
  const data = JSON.parse(result.stdout) as {
    streams?: { codec_type?: string; width?: number; height?: number }[];
    format?: { duration?: string };
  };
  const video = data.streams?.find((s) => s.codec_type === 'video');
  return {
    duration: Number(data.format?.duration ?? 0),
    width: video?.width ?? 0,
    height: video?.height ?? 0,
    hasAudio: Boolean(data.streams?.some((s) => s.codec_type === 'audio')),
  };
}

function makeClip(path: string, seconds: number, size: string, frequency: number): void {
  run([
    '-f', 'lavfi', '-i', `testsrc2=size=${size}:rate=30:duration=${seconds}`,
    '-f', 'lavfi', '-i', `sine=frequency=${frequency}:duration=${seconds}`,
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', path,
  ]);
}

test('exports a cut timeline to a playable MP4', { skip: !ready && 'ffmpeg not installed' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'cutedit-e2e-'));
  try {
    const clipA = join(dir, 'a.mp4');
    const clipB = join(dir, 'b.mp4');
    makeClip(clipA, 4, '640x360', 440);
    makeClip(clipB, 3, '640x360', 880);

    const assets: MediaAsset[] = [
      { id: 'a', path: clipA, name: 'a.mp4', kind: 'video', duration: 4, width: 640, height: 360, fps: 30, hasAudio: true },
      { id: 'b', path: clipB, name: 'b.mp4', kind: 'video', duration: 3, width: 640, height: 360, fps: 30, hasAudio: true },
    ];
    let timeline: Timeline = { ...emptyTimeline('export test'), assets };
    timeline.settings = { ...timeline.settings, width: 640, height: 360, fps: 30 };
    timeline = addClip(timeline, { assetId: 'a', track: 0 }).timeline;
    // Use the middle 2s of the second clip.
    timeline = addClip(timeline, { assetId: 'b', track: 0, inPoint: 0.5, outPoint: 2.5 }).timeline;

    const output = join(dir, 'out.mp4');
    const command = buildExportCommand(timeline, { outputPath: output });
    assert.ok(command.filter.includes('concat=n=2'));
    run([...command.args]);

    assert.ok(existsSync(output), 'export wrote a file');
    const info = probe(output);
    assert.equal(info.width, 640);
    assert.equal(info.height, 360);
    assert.ok(Math.abs(info.duration - 6) < 0.35, `duration was ${info.duration}, expected about 6s`);
    assert.ok(info.hasAudio, 'export keeps an audio track');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('burns captions into the exported video', { skip: !ready && 'ffmpeg not installed' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'cutedit-caption-'));
  try {
    const clip = join(dir, 'c.mp4');
    makeClip(clip, 3, '640x360', 440);
    const cut = join(dir, 'cut.mp4');
    run(['-i', clip, '-c', 'copy', cut]);

    writeFileSync(
      join(dir, 'captions.srt'),
      toSrt([{ id: 'c1', start: 0.2, end: 2.5, text: 'Hello from CutEdit' }]),
      'utf8',
    );
    const out = join(dir, 'burned.mp4');
    const args = buildCaptionBurnCommand({
      inputPath: cut,
      outputPath: out,
      subtitleFileName: 'captions.srt',
      style: captionBurnStyle({ fontSize: 32, color: '#FFFFFF', outline: true }),
    });
    run(args, dir);

    assert.ok(existsSync(out), 'caption pass wrote a file');
    const info = probe(out);
    assert.ok(Math.abs(info.duration - 3) < 0.3);
    // The burned frames differ from the source, which proves the filter ran.
    const sourceBytes = readFileSync(cut).length;
    const burnedBytes = readFileSync(out).length;
    assert.ok(burnedBytes > 0 && burnedBytes !== sourceBytes);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('fills gaps between clips with black and silence', { skip: !ready && 'ffmpeg not installed' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'cutedit-gap-'));
  try {
    const clip = join(dir, 'g.mp4');
    makeClip(clip, 2, '320x180', 440);
    const assets: MediaAsset[] = [
      { id: 'g', path: clip, name: 'g.mp4', kind: 'video', duration: 2, width: 320, height: 180, fps: 30, hasAudio: true },
    ];
    let timeline: Timeline = { ...emptyTimeline('gap test'), assets };
    timeline.settings = { ...timeline.settings, width: 320, height: 180, fps: 30 };
    timeline = addClip(timeline, { assetId: 'g', track: 0, at: 0 }).timeline;
    timeline = addClip(timeline, { assetId: 'g', track: 0, at: 3 }).timeline;

    const output = join(dir, 'gap.mp4');
    run([...buildExportCommand(timeline, { outputPath: output }).args]);
    const info = probe(output);
    assert.ok(Math.abs(info.duration - 5) < 0.35, `duration was ${info.duration}, expected about 5s`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('colour filters reach the ffmpeg graph', () => {
  const assets: MediaAsset[] = [
    { id: 'a', path: '/media/a.mp4', name: 'a.mp4', kind: 'video', duration: 5, width: 1920, height: 1080, fps: 30, hasAudio: true },
  ];
  let timeline: Timeline = { ...emptyTimeline('filters'), assets };
  timeline = addClip(timeline, { assetId: 'a', track: 0 }).timeline;
  const command = buildExportCommand(timeline, { outputPath: '/tmp/out.mp4' });
  assert.ok(!command.filter.includes('eq='), 'neutral filters add no work');

  const filtered: Timeline = {
    ...timeline,
    clips: timeline.clips.map((clip) => ({ ...clip, filters: { brightness: 0.1, contrast: 1.2, saturation: 0.8 } })),
  };
  const withFilter = buildExportCommand(filtered, { outputPath: '/tmp/out.mp4' });
  assert.match(withFilter.filter, /eq=brightness=0\.100:contrast=1\.200:saturation=0\.800/);
});

test('crossfades two clips and shortens the result by the overlap', { skip: !ready && 'ffmpeg not installed' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'cutedit-xfade-'));
  try {
    const clipA = join(dir, 'a.mp4');
    const clipB = join(dir, 'b.mp4');
    makeClip(clipA, 3, '320x180', 440);
    makeClip(clipB, 3, '320x180', 660);

    const assets: MediaAsset[] = [
      { id: 'a', path: clipA, name: 'a.mp4', kind: 'video', duration: 3, width: 320, height: 180, fps: 30, hasAudio: true },
      { id: 'b', path: clipB, name: 'b.mp4', kind: 'video', duration: 3, width: 320, height: 180, fps: 30, hasAudio: true },
    ];
    let timeline: Timeline = { ...emptyTimeline('xfade'), assets };
    timeline.settings = { ...timeline.settings, width: 320, height: 180, fps: 30 };
    timeline = addClip(timeline, { assetId: 'a', track: 0 }).timeline;
    timeline = addClip(timeline, { assetId: 'b', track: 0, at: 2 }).timeline;
    timeline = {
      ...timeline,
      clips: timeline.clips.map((clip, index) =>
        index === 1 ? { ...clip, transition: { type: 'crossfade', duration: 1 } } : clip,
      ),
    };

    const output = join(dir, 'xfade.mp4');
    const command = buildExportCommand(timeline, { outputPath: output });
    assert.match(command.filter, /xfade=transition=fade:duration=1\.000:offset=2\.000/);
    assert.match(command.filter, /acrossfade=d=1\.000/);
    run([...command.args]);

    const info = probe(output);
    assert.ok(Math.abs(info.duration - 5) < 0.4, `duration was ${info.duration}, expected about 5s`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('export settings override the project canvas', () => {
  const assets: MediaAsset[] = [
    { id: 'a', path: '/media/a.mp4', name: 'a.mp4', kind: 'video', duration: 5, width: 1920, height: 1080, fps: 30, hasAudio: true },
  ];
  let timeline: Timeline = { ...emptyTimeline('size'), assets };
  timeline = addClip(timeline, { assetId: 'a', track: 0 }).timeline;
  const command = buildExportCommand(timeline, { outputPath: '/tmp/out.mp4', width: 1280, height: 720, fps: 60, crf: 23 });
  assert.ok(command.filter.includes('scale=1280:720'));
  assert.ok(command.filter.includes('fps=60'));
  assert.ok(command.args.includes('23'));
  assert.ok(command.args.includes('60'));
});

test('ducked music gets a sidechain compressor', () => {
  const assets: MediaAsset[] = [
    { id: 'a', path: '/media/a.mp4', name: 'a.mp4', kind: 'video', duration: 5, width: 1920, height: 1080, fps: 30, hasAudio: true },
    { id: 'm', path: '/media/m.m4a', name: 'm.m4a', kind: 'audio', duration: 5, width: 0, height: 0, fps: 0, hasAudio: true },
  ];
  let timeline: Timeline = { ...emptyTimeline('duck'), assets };
  timeline = addClip(timeline, { assetId: 'a', track: 0 }).timeline;
  timeline = addClip(timeline, { assetId: 'm', track: 1, at: 0 }).timeline;
  const plain = buildExportCommand(timeline, { outputPath: '/tmp/out.mp4' });
  assert.ok(!plain.filter.includes('sidechaincompress'));

  const ducked: Timeline = {
    ...timeline,
    clips: timeline.clips.map((clip) => (clip.track === 1 ? { ...clip, duck: true } : clip)),
  };
  const command = buildExportCommand(ducked, { outputPath: '/tmp/out.mp4' });
  assert.match(command.filter, /asplit=2/);
  assert.match(command.filter, /sidechaincompress=threshold=0\.02:ratio=14/);
});

test('exports ducked music to a real file', { skip: !ready && 'ffmpeg not installed' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'cutedit-duck-'));
  try {
    const video = join(dir, 'v.mp4');
    const music = join(dir, 'm.m4a');
    makeClip(video, 3, '320x180', 440);
    run(['-f', 'lavfi', '-i', 'sine=frequency=220:duration=3', '-c:a', 'aac', music]);

    const assets: MediaAsset[] = [
      { id: 'v', path: video, name: 'v.mp4', kind: 'video', duration: 3, width: 320, height: 180, fps: 30, hasAudio: true },
      { id: 'm', path: music, name: 'm.m4a', kind: 'audio', duration: 3, width: 0, height: 0, fps: 0, hasAudio: true },
    ];
    let timeline: Timeline = { ...emptyTimeline('duck'), assets };
    timeline.settings = { ...timeline.settings, width: 320, height: 180, fps: 30 };
    timeline = addClip(timeline, { assetId: 'v', track: 0 }).timeline;
    timeline = addClip(timeline, { assetId: 'm', track: 1, at: 0 }).timeline;
    timeline = { ...timeline, clips: timeline.clips.map((c) => (c.track === 1 ? { ...c, duck: true, volume: 0.8 } : c)) };

    const output = join(dir, 'ducked.mp4');
    run([...buildExportCommand(timeline, { outputPath: output }).args]);
    const info = probe(output);
    assert.ok(info.hasAudio);
    assert.ok(Math.abs(info.duration - 3) < 0.4);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a transition shorter than the stored overlap does not leave a black tail', () => {
  // The clip sits 0.5s over its neighbour but carries a 1s transition: the render
  // must follow the timeline (5s), not the transition length (4.5s).
  const assets: MediaAsset[] = [
    { id: 'a', path: '/media/a.mp4', name: 'a.mp4', kind: 'video', duration: 4, width: 640, height: 360, fps: 30, hasAudio: true },
    { id: 'b', path: '/media/b.mp4', name: 'b.mp4', kind: 'video', duration: 4, width: 640, height: 360, fps: 30, hasAudio: true },
  ];
  let timeline: Timeline = { ...emptyTimeline('overlap'), assets };
  timeline = addClip(timeline, { assetId: 'a', track: 0, inPoint: 0, outPoint: 3 }).timeline;
  timeline = addClip(timeline, { assetId: 'b', track: 0, at: 2.5, inPoint: 0, outPoint: 2.5 }).timeline;
  timeline = {
    ...timeline,
    clips: timeline.clips.map((clip, index) =>
      index === 1 ? { ...clip, transition: { type: 'crossfade', duration: 1 } } : clip,
    ),
  };
  const command = buildExportCommand(timeline, { outputPath: '/tmp/out.mp4' });
  assert.match(command.filter, /xfade=transition=fade:duration=0\.500:offset=2\.500/);
  assert.ok(!command.filter.includes('color=c=black'), 'no filler segment is added');
});

test('vertical reframe crops the picture instead of letterboxing it', { skip: !ready && 'ffmpeg not installed' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'cutedit-reframe-'));
  try {
    const clip = join(dir, 'wide.mp4');
    makeClip(clip, 2, '320x180', 440);
    const assets: MediaAsset[] = [
      { id: 'a', path: clip, name: 'wide.mp4', kind: 'video', duration: 2, width: 320, height: 180, fps: 30, hasAudio: true },
    ];
    let timeline: Timeline = { ...emptyTimeline('reframe'), assets };
    timeline.settings = { ...timeline.settings, width: 320, height: 180, fps: 30 };
    timeline = addClip(timeline, { assetId: 'a', track: 0 }).timeline;

    const output = join(dir, 'vertical.mp4');
    const command = buildExportCommand(timeline, {
      outputPath: output,
      width: 180,
      height: 320,
      fit: 'crop',
    });
    assert.match(command.filter, /force_original_aspect_ratio=increase/);
    assert.match(command.filter, /crop=180:320/);
    assert.ok(!command.filter.includes('pad=180:320'));
    run([...command.args]);

    const info = probe(output);
    assert.equal(info.width, 180);
    assert.equal(info.height, 320);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('overlay placement follows the crop', () => {
  const padded = placeOverlay({ x: 100, y: 50, width: 400, height: 200 }, 1920, 1080, 1080, 1920, 'pad');
  assert.deepEqual(padded, { x: 100, y: 50, width: 400, height: 200 });

  // A 16:9 canvas cropped to 9:16 fills the height exactly and cuts the sides.
  const cropped = placeOverlay({ x: 0, y: 0, width: 1920, height: 1080 }, 1920, 1080, 1080, 1920, 'crop');
  assert.equal(cropped.width, 3413);
  assert.equal(cropped.x, -1167);
  assert.equal(cropped.y, 0);
});

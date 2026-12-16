import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { emptyTimeline } from './defaults.ts';
import { assColor, assTime, buildAss, hasBurnableText, positionY } from './overlays.ts';
import { buildCaptionBurnCommand } from './ffmpegGraph.ts';
import type { Timeline } from './types.ts';

test('assTime writes centiseconds', () => {
  assert.equal(assTime(0), '0:00:00.00');
  assert.equal(assTime(3661.5), '1:01:01.50');
  assert.equal(assTime(2.999), '0:00:03.00');
});

test('assColor converts to BGGRR order', () => {
  assert.equal(assColor('#FF0000'), '&H000000FF');
  assert.equal(assColor('#00FF00'), '&H0000FF00');
  assert.equal(assColor('#5B8CFF'), '&H00FF8C5B');
});

test('positionY maps the three anchors', () => {
  assert.ok(positionY('top', 1080, 64) < positionY('middle', 1080, 64));
  assert.ok(positionY('middle', 1080, 64) < positionY('bottom', 1080, 64));
});

test('buildAss includes captions and text overlays with their styles', () => {
  const timeline: Timeline = {
    ...emptyTimeline('ass'),
    captions: [{ id: 'c1', start: 0.5, end: 2, text: 'Hello there' }],
    texts: [
      { id: 't1', start: 0, end: 3, text: 'MY TITLE', position: 'top', fontSize: 96, color: '#FFCC00', bold: true },
    ],
  };
  const ass = buildAss(timeline);
  assert.match(ass, /PlayResX: 1920/);
  assert.match(ass, /Style: Caption,Arial,44/);
  assert.match(ass, /Dialogue: 0,0:00:00\.50,0:00:02\.00,Caption/);
  assert.match(ass, /Dialogue: 0,0:00:00\.00,0:00:03\.00,Title/);
  assert.match(ass, /\\pos\(960,\d+\)/);
  assert.match(ass, /\\fs96/);
  assert.match(ass, /\\b1/);
  assert.match(ass, /MY TITLE/);
});

test('buildAss escapes braces and newlines', () => {
  const timeline: Timeline = {
    ...emptyTimeline('ass'),
    texts: [{ id: 't', start: 0, end: 1, text: 'a {b}\nc', position: 'middle', fontSize: 40, color: '#FFFFFF', bold: false }],
  };
  const ass = buildAss(timeline);
  assert.match(ass, /a \\{b\\}\\Nc/);
});

test('hasBurnableText sees both sources', () => {
  assert.equal(hasBurnableText(emptyTimeline()), false);
  const withText: Timeline = {
    ...emptyTimeline(),
    texts: [{ id: 't', start: 0, end: 1, text: 'x', position: 'top', fontSize: 40, color: '#fff', bold: false }],
  };
  assert.equal(hasBurnableText(withText), true);
});

test('ffmpeg burns an ASS file with a text overlay', () => {
  const probe = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' });
  if (probe.status !== 0) return;
  const dir = mkdtempSync(join(tmpdir(), 'cutedit-ass-'));
  try {
    const source = join(dir, 'in.mp4');
    spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=navy:s=480x270:r=30:d=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', source]);
    const timeline: Timeline = {
      ...emptyTimeline('ass'),
      settings: { ...emptyTimeline().settings, width: 480, height: 270, captionFontSize: 24 },
      texts: [{ id: 't', start: 0.2, end: 1.8, text: 'CUTEDIT TITLE', position: 'middle', fontSize: 40, color: '#FFFFFF', bold: true }],
    };
    writeFileSync(join(dir, 'overlays.ass'), buildAss(timeline), 'utf8');
    const out = join(dir, 'out.mp4');
    const args = buildCaptionBurnCommand({
      inputPath: source,
      outputPath: out,
      subtitleFileName: 'overlays.ass',
      style: '',
      plainSubtitles: true,
    });
    const result = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], { cwd: dir, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const bytes = readFileSync(out).length;
    assert.ok(bytes > 1000, 'wrote a video with the title burned in');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

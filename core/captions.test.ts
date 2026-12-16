import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  captionBurnStyle,
  normalizeCaptions,
  parseSubtitles,
  secondsToTimestamp,
  timestampToSeconds,
  toSrt,
  toVtt,
} from './captions.ts';

test('timestamps round trip in SRT form', () => {
  assert.equal(secondsToTimestamp(0), '00:00:00,000');
  assert.equal(secondsToTimestamp(3661.5), '01:01:01,500');
  assert.equal(timestampToSeconds('01:01:01,500'), 3661.5);
  assert.equal(timestampToSeconds('00:00:02.250'), 2.25);
});

test('parseSubtitles reads SRT', () => {
  const srt = `1\n00:00:01,000 --> 00:00:02,500\nHello there\n\n2\n00:00:03,000 --> 00:00:04,000\nSecond line\nwith a wrap\n`;
  const captions = parseSubtitles(srt);
  assert.equal(captions.length, 2);
  assert.equal(captions[0].text, 'Hello there');
  assert.equal(captions[0].start, 1);
  assert.equal(captions[1].text, 'Second line\nwith a wrap');
});

test('parseSubtitles reads WebVTT and drops the header', () => {
  const vtt = 'WEBVTT\n\n00:00:00.500 --> 00:00:01.500\nHi\n';
  const captions = parseSubtitles(vtt);
  assert.equal(captions.length, 1);
  assert.equal(captions[0].start, 0.5);
});

test('parseSubtitles strips simple styling tags', () => {
  const captions = parseSubtitles('1\n00:00:00,000 --> 00:00:01,000\n<b>Bold</b> text\n');
  assert.equal(captions[0].text, 'Bold text');
});

test('toSrt writes sequential blocks that parse back', () => {
  const captions = [
    { id: 'a', start: 0, end: 1.25, text: 'one' },
    { id: 'b', start: 1.5, end: 2, text: 'two' },
  ];
  const srt = toSrt(captions);
  assert.match(srt, /^1\n00:00:00,000 --> 00:00:01,250\none/);
  const parsed = parseSubtitles(srt);
  assert.deepEqual(parsed.map((c) => c.text), ['one', 'two']);
});

test('toVtt starts with the WEBVTT header', () => {
  assert.ok(toVtt([{ id: 'a', start: 0, end: 1, text: 'x' }]).startsWith('WEBVTT'));
});

test('normalizeCaptions keeps cues in order and non-overlapping', () => {
  const normalized = normalizeCaptions([
    { id: 'b', start: 2, end: 4, text: 'second' },
    { id: 'a', start: 1, end: 3, text: 'first' },
  ]);
  assert.deepEqual(normalized.map((c) => c.text), ['first', 'second']);
  assert.equal(normalized[1].start, 3);
});

test('captionBurnStyle converts colours to libass order', () => {
  const style = captionBurnStyle({ fontSize: 40, color: '#FF0000', outline: true });
  assert.match(style, /FontSize=40/);
  assert.match(style, /PrimaryColour=&H000000FF/);
  assert.match(style, /Outline=2/);
});

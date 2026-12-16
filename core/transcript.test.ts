import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSegments, findFillerCuts, mergeRanges, wordsToCaptions } from './transcript.ts';
import type { TranscriptWord } from './types.ts';

const words: TranscriptWord[] = [
  { text: 'So', start: 0, end: 0.3 },
  { text: 'um', start: 0.3, end: 0.6 },
  { text: 'this', start: 0.7, end: 1.0 },
  { text: 'is', start: 1.0, end: 1.2 },
  { text: 'basically', start: 1.2, end: 1.7 },
  { text: 'the', start: 1.8, end: 2.0 },
  { text: 'idea.', start: 2.0, end: 2.5 },
];

test('findFillerCuts marks fillers and ignores real words', () => {
  const cuts = findFillerCuts(words);
  const reasons = cuts.map((c) => c.reason);
  assert.ok(reasons.some((r) => r?.includes('um')));
  assert.ok(reasons.some((r) => r?.includes('basically')));
  assert.equal(cuts.length, 2);
  assert.ok(cuts[0].start < 0.3, 'padding is applied');
});

test('findFillerCuts merges adjacent fillers', () => {
  const cuts = findFillerCuts([
    { text: 'um', start: 1, end: 1.2 },
    { text: 'uh', start: 1.22, end: 1.4 },
  ]);
  assert.equal(cuts.length, 1);
  assert.equal(Math.round(cuts[0].start * 100) / 100, 0.96);
});

test('findFillerCuts can be told which words to remove', () => {
  const cuts = findFillerCuts(words, { fillers: ['so'] });
  assert.equal(cuts.length, 1);
  assert.equal(cuts[0].reason, 'filler: so');
});

test('mergeRanges joins overlapping ranges', () => {
  const merged = mergeRanges([
    { start: 0, end: 1 },
    { start: 0.5, end: 2 },
    { start: 5, end: 6 },
  ]);
  assert.deepEqual(merged.map((m) => [m.start, m.end]), [[0, 2], [5, 6]]);
});

test('wordsToCaptions groups words into readable cues', () => {
  const captions = wordsToCaptions(words, { maxChars: 12 });
  assert.ok(captions.length > 1);
  assert.equal(captions[0].start, 0);
  for (const caption of captions) {
    assert.ok(caption.end > caption.start);
    assert.ok(caption.text.length <= 20);
  }
});

test('wordsToCaptions applies a timeline offset', () => {
  const captions = wordsToCaptions(words, { offset: 10 });
  assert.equal(captions[0].start, 10);
});

test('buildSegments carries the words of each cue', () => {
  const segments = buildSegments(words);
  assert.ok(segments.length > 0);
  assert.ok(segments[0].words.length > 0);
  assert.ok(segments[0].text.length > 0);
});

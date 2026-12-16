import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SILENCE_OPTIONS, parseSilenceLog, silenceToCuts } from './silence.ts';

const LOG = `
[silencedetect @ 0x55] silence_start: 1.5
[silencedetect @ 0x55] silence_end: 3.2 | silence_duration: 1.7
[silencedetect @ 0x55] silence_start: 8.0
[silencedetect @ 0x55] silence_end: 9.0 | silence_duration: 1
`;

test('parseSilenceLog reads each silence', () => {
  const silences = parseSilenceLog(LOG);
  assert.equal(silences.length, 2);
  assert.deepEqual(silences[0], { start: 1.5, end: 3.2 });
  assert.deepEqual(silences[1], { start: 8, end: 9 });
});

test('an unterminated silence runs to the end of the file', () => {
  const silences = parseSilenceLog('silence_start: 4.0');
  assert.equal(silences.length, 1);
  assert.equal(silences[0].end, Number.POSITIVE_INFINITY);
});

test('silenceToCuts pads both ends so words are not clipped', () => {
  const cuts = silenceToCuts([{ start: 1, end: 3 }], DEFAULT_SILENCE_OPTIONS, 10);
  assert.equal(cuts.length, 1);
  assert.equal(cuts[0].start, 1.12);
  assert.equal(cuts[0].end, 2.88);
});

test('silenceToCuts ignores short gaps', () => {
  const cuts = silenceToCuts([{ start: 1, end: 1.4 }], DEFAULT_SILENCE_OPTIONS, 10);
  assert.equal(cuts.length, 0);
});

test('silenceToCuts keeps the head and tail of the file', () => {
  const cuts = silenceToCuts(
    [
      { start: 0, end: 1.5 },
      { start: 8.5, end: 10 },
    ],
    DEFAULT_SILENCE_OPTIONS,
    10,
  );
  assert.equal(cuts[0].start, 0);
  assert.equal(cuts[1].end, 10);
});

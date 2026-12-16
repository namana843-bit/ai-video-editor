// Transcript helpers: filler-word removal, caption building and the mapping from
// a transcript edit to a timeline cut. This is what makes "delete the words,
// the video goes too" work.

import { newId } from './ids.ts';
import type { Caption, SourceCut, TranscriptSegment, TranscriptWord } from './types.ts';

/** Words people say that carry no meaning on camera. English and Hinglish. */
export const DEFAULT_FILLERS = [
  'um',
  'umm',
  'uh',
  'uhh',
  'uhm',
  'er',
  'erm',
  'ah',
  'ahh',
  'hmm',
  'mmm',
  'like',
  'you know',
  'i mean',
  'sort of',
  'kind of',
  'basically',
  'actually',
  'literally',
  'matlab',
  'yaar',
  'arre',
  'arey',
  'haina',
  'na',
  'toh',
  'wo',
  'kya',
  'achha',
  'accha',
];

export interface FillerOptions {
  fillers?: string[];
  /** Extra time removed on each side of the word, in seconds. */
  padding?: number;
  /** Words longer than this are never treated as fillers. */
  maxWordDuration?: number;
}

function normalize(word: string): string {
  return word
    .toLowerCase()
    .replace(/[.,!?;:"'()[\]{}…—–]/g, '')
    .trim();
}

/**
 * Find filler words in a transcript. Returns source-time ranges, merged when
 * two fillers sit next to each other.
 */
export function findFillerCuts(words: TranscriptWord[], options: FillerOptions = {}): SourceCut[] {
  const fillers = new Set((options.fillers ?? DEFAULT_FILLERS).map((f) => f.toLowerCase()));
  const padding = options.padding ?? 0.04;
  const maxWordDuration = options.maxWordDuration ?? 0.9;
  const ranges: SourceCut[] = [];

  for (const word of words) {
    const text = normalize(word.text);
    if (!text) continue;
    const duration = word.end - word.start;
    if (duration > maxWordDuration) continue;
    const isFiller = fillers.has(text) || (text.length <= 3 && fillers.has(text.replace(/(.)\1+/g, '$1')));
    if (!isFiller) continue;
    ranges.push({
      start: Math.max(0, word.start - padding),
      end: word.end + padding,
      reason: `filler: ${text}`,
    });
  }
  return mergeRanges(ranges);
}

/** Join overlapping or nearly-touching ranges. */
export function mergeRanges(ranges: SourceCut[], gap = 0.08): SourceCut[] {
  const sorted = ranges.slice().sort((a, b) => a.start - b.start);
  const merged: SourceCut[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end + gap) {
      last.end = Math.max(last.end, range.end);
      last.reason = last.reason ?? range.reason;
      continue;
    }
    merged.push({ ...range });
  }
  return merged;
}

/** Group words into caption cues of a readable length. */
export function wordsToCaptions(
  words: TranscriptWord[],
  options: { maxChars?: number; maxDuration?: number; offset?: number } = {},
): Caption[] {
  const maxChars = options.maxChars ?? 42;
  const maxDuration = options.maxDuration ?? 4;
  const offset = options.offset ?? 0;
  const captions: Caption[] = [];
  let current: TranscriptWord[] = [];

  const flush = () => {
    if (current.length === 0) return;
    const text = current.map((w) => w.text).join(' ').replace(/\s+/g, ' ').trim();
    if (text) {
      captions.push({
        id: newId('cap'),
        start: current[0].start + offset,
        end: current[current.length - 1].end + offset,
        text,
      });
    }
    current = [];
  };

  for (const word of words) {
    const candidate = [...current, word];
    const text = candidate.map((w) => w.text).join(' ');
    const span = candidate[candidate.length - 1].end - candidate[0].start;
    const endsSentence = /[.!?]$/.test(word.text);
    if (current.length > 0 && (text.length > maxChars || span > maxDuration)) flush();
    current.push(word);
    if (endsSentence) flush();
  }
  flush();
  return captions;
}

export interface TranscriptSegmentInfo {
  text: string;
  start: number;
  end: number;
  words: TranscriptWord[];
}

/** Build transcript segments from caption-sized cues. */
export function buildSegments(words: TranscriptWord[]): TranscriptSegment[] {
  return wordsToCaptions(words).map((caption) => ({
    id: newId('seg'),
    text: caption.text,
    start: caption.start,
    end: caption.end,
    words: words.filter((w) => w.start >= caption.start - 0.001 && w.end <= caption.end + 0.001),
  }));
}

/**
 * Turn "delete this sentence" into a source cut. Words are kept so the caller
 * can map them onto the timeline.
 */
export function segmentToCut(segment: TranscriptSegment, padding = 0.05): SourceCut {
  return {
    start: Math.max(0, segment.start - padding),
    end: segment.end + padding,
    reason: `text: ${segment.text.slice(0, 40)}`,
  };
}

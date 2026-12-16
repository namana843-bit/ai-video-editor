// Silence detection. ffmpeg prints silencedetect results on stderr; this reads
// them back into ranges that auto-cut can remove.

import type { SourceCut } from './types.ts';

export interface SilenceOptions {
  /** Anything quieter than this counts as silence, e.g. -30 for -30dB. */
  noiseDb: number;
  /** Only report silences at least this long, in seconds. */
  minSilence: number;
  /** Leave this much of the silence at each end so cuts do not clip words. */
  padding: number;
  /** Never produce a cut shorter than this. */
  minCut: number;
}

export const DEFAULT_SILENCE_OPTIONS: SilenceOptions = {
  noiseDb: -30,
  minSilence: 0.6,
  padding: 0.12,
  minCut: 0.25,
};

export interface RawSilence {
  start: number;
  end: number;
}

/** Parse the stderr of `ffmpeg -af silencedetect`. */
export function parseSilenceLog(log: string): RawSilence[] {
  const silences: RawSilence[] = [];
  let pendingStart: number | null = null;
  const lines = log.split(/\r?\n/);
  for (const line of lines) {
    const startMatch = line.match(/silence_start:\s*(-?\d+(?:\.\d+)?)/);
    if (startMatch) {
      pendingStart = Math.max(0, Number(startMatch[1]));
      continue;
    }
    const endMatch = line.match(/silence_end:\s*(-?\d+(?:\.\d+)?)/);
    if (endMatch && pendingStart !== null) {
      silences.push({ start: pendingStart, end: Number(endMatch[1]) });
      pendingStart = null;
    }
  }
  // A silence that runs to the end of the file has no silence_end line.
  if (pendingStart !== null) silences.push({ start: pendingStart, end: Number.POSITIVE_INFINITY });
  return silences;
}

export function silenceToCuts(
  silences: RawSilence[],
  options: SilenceOptions,
  assetDuration: number,
): SourceCut[] {
  const cuts: SourceCut[] = [];
  for (const silence of silences) {
    const end = Number.isFinite(silence.end) ? Math.min(silence.end, assetDuration) : assetDuration;
    // Keep a slice of the pause at both ends; a hard cut sounds abrupt.
    let start = silence.start + options.padding;
    let stop = end - options.padding;
    // Do not trim the very beginning or end of a clip to nothing.
    if (silence.start <= 0.001) start = silence.start;
    if (end >= assetDuration - 0.001) stop = end;
    if (stop - start < options.minCut) continue;
    cuts.push({ start, end: stop, reason: 'silence' });
  }
  return cuts;
}

export function ffmpegSilenceArgs(options: SilenceOptions): string[] {
  return ['-af', `silencedetect=noise=${options.noiseDb}dB:d=${options.minSilence}`, '-f', 'null', '-'];
}

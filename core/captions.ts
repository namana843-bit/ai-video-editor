// Subtitle parsing, writing and caption helpers. SRT and WebVTT both go in and out.

import { newId } from './ids.ts';
import type { Caption } from './types.ts';

export function secondsToTimestamp(seconds: number, separator = ','): string {
  const clamped = Math.max(0, seconds);
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const millis = Math.round((clamped - Math.floor(clamped)) * 1000);
  const pad = (n: number, size = 2) => String(n).padStart(size, '0');
  // Rounding the milliseconds can carry into the next second.
  const carry = millis === 1000 ? 1 : 0;
  return `${pad(hours)}:${pad(minutes)}:${pad(secs + carry)}${separator}${pad(millis === 1000 ? 0 : millis, 3)}`;
}

export function timestampToSeconds(value: string): number {
  const match = value.trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})$/);
  if (!match) {
    const loose = value.trim().match(/^(\d+):(\d{1,2}):(\d{1,2})$/);
    if (!loose) return Number.NaN;
    return Number(loose[1]) * 3600 + Number(loose[2]) * 60 + Number(loose[3]);
  }
  const [, h, m, s, ms] = match;
  return Number(h ?? 0) * 3600 + Number(m) * 60 + Number(s) + Number(ms.padEnd(3, '0')) / 1000;
}

/** Parse SRT or VTT text into captions. Tolerant of missing indices and CRLF. */
export function parseSubtitles(input: string): Caption[] {
  const text = input.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
  const blocks = text.split(/\n{2,}/);
  const captions: Caption[] = [];
  for (const block of blocks) {
    const lines = block.split('\n').filter((line) => line.trim() !== '');
    if (lines.length === 0) continue;
    if (/^WEBVTT/i.test(lines[0])) continue;
    const timeLineIndex = lines.findIndex((line) => line.includes('-->'));
    if (timeLineIndex === -1) continue;
    const [rawStart, rawEnd] = lines[timeLineIndex].split('-->');
    const start = timestampToSeconds(rawStart);
    const end = timestampToSeconds(rawEnd.split(/\s+/).filter(Boolean)[0] ?? '');
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    const body = lines
      .slice(timeLineIndex + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (!body) continue;
    captions.push({ id: newId('cap'), start, end: Math.max(end, start + 0.05), text: body });
  }
  return captions.sort((a, b) => a.start - b.start);
}

export function toSrt(captions: Caption[]): string {
  return captions
    .slice()
    .sort((a, b) => a.start - b.start)
    .map((caption, index) => {
      const text = caption.text.trim();
      return `${index + 1}\n${secondsToTimestamp(caption.start)} --> ${secondsToTimestamp(caption.end)}\n${text}\n`;
    })
    .join('\n');
}

export function toVtt(captions: Caption[]): string {
  const body = captions
    .slice()
    .sort((a, b) => a.start - b.start)
    .map(
      (caption, index) =>
        `${index + 1}\n${secondsToTimestamp(caption.start, '.')} --> ${secondsToTimestamp(caption.end, '.')}\n${caption.text.trim()}\n`,
    )
    .join('\n');
  return `WEBVTT\n\n${body}`;
}

/**
 * ffmpeg filter options for burning captions. The subtitle file itself is
 * passed separately so the caller can keep it next to the working directory.
 */
export function captionBurnStyle(options: {
  fontSize: number;
  color: string;
  outline: boolean;
}): string {
  const toAss = (hex: string) => {
    const clean = hex.replace('#', '').padEnd(6, 'F');
    const r = clean.slice(0, 2);
    const g = clean.slice(2, 4);
    const b = clean.slice(4, 6);
    // libass wants &HAABBGGRR (alpha last byte of the word).
    return `&H00${b}${g}${r}`.toUpperCase();
  };
  const parts = [
    `FontName=Arial`,
    `FontSize=${Math.round(options.fontSize)}`,
    `PrimaryColour=${toAss(options.color)}`,
    `Alignment=2`,
    `MarginV=48`,
  ];
  if (options.outline) {
    parts.push('Outline=2', 'Shadow=0', 'BorderStyle=1', 'OutlineColour=&H00000000');
  } else {
    parts.push('Outline=0', 'Shadow=0');
  }
  return parts.join(',');
}

/** Keep captions inside the timeline and non-overlapping, in order. */
export function normalizeCaptions(captions: Caption[]): Caption[] {
  const sorted = captions.slice().sort((a, b) => a.start - b.start);
  const out: Caption[] = [];
  for (const caption of sorted) {
    const prev = out[out.length - 1];
    const start = Math.max(0, prev ? Math.max(caption.start, prev.end) : caption.start);
    const end = Math.max(start + 0.05, caption.end);
    out.push({ ...caption, start, end });
  }
  return out;
}

/** Shift every caption in time, used when a caption track comes from one asset. */
export function shiftCaptions(captions: Caption[], offset: number): Caption[] {
  return captions.map((c) => ({ ...c, start: c.start + offset, end: c.end + offset }));
}

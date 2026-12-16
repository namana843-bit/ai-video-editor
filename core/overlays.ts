// Text overlays and captions both end up as one ASS (Advanced SubStation) file,
// which ffmpeg renders with libass. Doing it in one file keeps the burn pass to
// a single ffmpeg run and lets libass handle fonts, outlines and positioning.

import type { Caption, TextOverlay, TextPosition, Timeline } from './types.ts';

/** ASS wants H:MM:SS.cc (centiseconds), not milliseconds. */
export function assTime(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const centis = Math.round((clamped - Math.floor(clamped)) * 100);
  const carry = centis === 100 ? 1 : 0;
  const pad = (value: number, size = 2) => String(value).padStart(size, '0');
  return `${hours}:${pad(minutes)}:${pad(secs + carry)}.${pad(centis === 100 ? 0 : centis)}`;
}

/** #RRGGBB to the &HAABBGGRR form libass uses. */
export function assColor(hex: string): string {
  const clean = hex.replace('#', '').padEnd(6, 'F');
  const r = clean.slice(0, 2).toUpperCase();
  const g = clean.slice(2, 4).toUpperCase();
  const b = clean.slice(4, 6).toUpperCase();
  return `&H00${b}${g}${r}`;
}

function escapeText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/[{}]/g, (match) => `\\${match}`)
    .replace(/\r?\n/g, '\\N')
    .trim();
}

interface AssOptions {
  width: number;
  height: number;
  captionFontSize: number;
  captionColor: string;
  captionOutline: boolean;
}

/** Vertical anchor for a text position, in output pixels. */
export function positionY(position: TextPosition, height: number, fontSize: number): number {
  if (position === 'top') return Math.round(height * 0.08);
  if (position === 'middle') return Math.round(height * 0.45);
  return Math.round(height * 0.82) - Math.round(fontSize / 2);
}

function captionEvents(captions: Caption[]): string[] {
  return captions
    .slice()
    .sort((a, b) => a.start - b.start)
    .map((caption) => {
      const text = escapeText(caption.text);
      if (!text) return '';
      return `Dialogue: 0,${assTime(caption.start)},${assTime(caption.end)},Caption,,0,0,0,,${text}`;
    })
    .filter(Boolean);
}

function textEvents(texts: TextOverlay[], options: AssOptions): string[] {
  return texts
    .slice()
    .sort((a, b) => a.start - b.start)
    .map((overlay) => {
      const text = escapeText(overlay.text);
      if (!text) return '';
      const y = positionY(overlay.position, options.height, overlay.fontSize);
      const style = `{\\an5\\pos(${Math.round(options.width / 2)},${y})\\fs${Math.round(overlay.fontSize)}\\c${assColor(
        overlay.color,
      )}${overlay.bold ? '\\b1' : '\\b0'}}`;
      return `Dialogue: 0,${assTime(overlay.start)},${assTime(overlay.end)},Title,,0,0,0,,${style}${text}`;
    })
    .filter(Boolean);
}

/** Build a complete .ass document for the timeline's captions and text overlays. */
export function buildAss(timeline: Timeline): string {
  const { width, height, captionFontSize, captionColor, captionOutline } = timeline.settings;
  const options: AssOptions = { width, height, captionFontSize, captionColor, captionOutline };

  const header = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    'WrapStyle: 2',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Caption,Arial,${Math.round(captionFontSize)},${assColor(captionColor)},&H000000FF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,${
      captionOutline ? 2 : 0
    },0,2,40,40,48,1`,
    `Style: Title,Arial,64,${assColor('#FFFFFF')},&H000000FF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,2,0,5,40,40,40,1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  const events = [...captionEvents(timeline.captions), ...textEvents(timeline.texts ?? [], options)];
  return `${header.join('\n')}\n${events.join('\n')}\n`;
}

export function hasBurnableText(timeline: Timeline): boolean {
  return timeline.captions.length > 0 || (timeline.texts?.length ?? 0) > 0;
}

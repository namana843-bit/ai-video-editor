// Turns a timeline into an ffmpeg command. This is the whole export pipeline in
// one pure function so it can be asserted on in tests without spawning ffmpeg.

import { clipDuration, clipsOnTrack, timelineDuration, tracks } from './timeline.ts';
import type { Clip, MediaAsset, Timeline } from './types.ts';

export interface ExportOptions {
  outputPath: string;
  /** Video quality, lower is better quality. Default 20. */
  crf?: number;
  preset?: string;
  /** Limit the export to a range of the timeline. */
  range?: { start: number; end: number };
}

export interface BuiltCommand {
  args: string[];
  filter: string;
  duration: number;
  /** Files that must exist for the command to run (used for cleanup). */
  tempInputs: string[];
}

const FPS_FALLBACK = 30;

function assetInputArgs(asset: MediaAsset, usedDuration: number): string[] {
  if (asset.kind === 'image') {
    return ['-loop', '1', '-t', usedDuration.toFixed(3), '-i', asset.path];
  }
  return ['-i', asset.path];
}

function atempoChain(speed: number): string[] {
  // atempo only accepts 0.5 - 2.0 per instance, so chain it for extreme speeds.
  const filters: string[] = [];
  let remaining = speed;
  while (remaining > 2) {
    filters.push('atempo=2');
    remaining /= 2;
  }
  while (remaining < 0.5) {
    filters.push('atempo=0.5');
    remaining /= 0.5;
  }
  if (Math.abs(remaining - 1) > 1e-6) filters.push(`atempo=${remaining.toFixed(4)}`);
  return filters;
}

function escapeFilterPath(path: string): string {
  return path.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

interface InputPlan {
  args: string[];
  /** asset id -> ffmpeg input index */
  indexByAsset: Map<string, number>;
  /** asset id -> trim of that asset used, for image looping */
  usedDuration: Map<string, number>;
}

function planInputs(timeline: Timeline, clips: Clip[]): InputPlan {
  const args: string[] = [];
  const indexByAsset = new Map<string, number>();
  const usedDuration = new Map<string, number>();
  let nextIndex = 0;

  for (const clip of clips) {
    if (indexByAsset.has(clip.assetId)) {
      const used = usedDuration.get(clip.assetId) ?? 0;
      usedDuration.set(clip.assetId, used + clipDuration(clip));
      continue;
    }
    const asset = timeline.assets.find((a) => a.id === clip.assetId);
    if (!asset) continue;
    const duration = clipDuration(clip);
    usedDuration.set(asset.id, duration);
    args.push(...assetInputArgs(asset, duration));
    indexByAsset.set(asset.id, nextIndex);
    nextIndex += 1;
  }
  return { args, indexByAsset, usedDuration };
}

export function buildExportCommand(timeline: Timeline, options: ExportOptions): BuiltCommand {
  const rangeStart = options.range?.start ?? 0;
  const rangeEnd = options.range?.end ?? timelineDuration(timeline);
  const fps = timeline.settings.fps || FPS_FALLBACK;
  const width = timeline.settings.width;
  const height = timeline.settings.height;

  // Every clip that has any part inside the export range, shifted so the export
  // starts at zero.
  const allClips = timeline.clips
    .map((clip) => ({ ...clip, start: clip.start - rangeStart }))
    .filter((clip) => clip.start + clipDuration(clip) > 1e-6 && clip.start < rangeEnd - rangeStart + 1e-6)
    .map((clip) => (clip.start < 0 ? shiftClipToZero(clip) : clip));

  const mainClips = allClips.filter((c) => c.track === 0).sort((a, b) => a.start - b.start);
  const overlayClips = allClips.filter((c) => c.track !== 0).sort((a, b) => a.start - b.start);
  const plan = planInputs(timeline, allClips);

  const filters: string[] = [];
  const concatParts: string[] = [];
  let segment = 0;
  let cursor = 0;

  const pushBlack = (length: number) => {
    if (length <= 1e-6) return;
    filters.push(
      `color=c=black:s=${width}x${height}:r=${fps}:d=${length.toFixed(3)},format=yuv420p[vseg${segment}]`,
    );
    filters.push(
      `anullsrc=channel_layout=stereo:sample_rate=48000,atrim=0:${length.toFixed(3)},asetpts=PTS-STARTPTS[a${segment}]`,
    );
    concatParts.push(`[vseg${segment}][a${segment}]`);
    segment += 1;
  };

  for (const clip of mainClips) {
    if (clip.start > cursor + 1e-6) pushBlack(clip.start - cursor);
    const asset = timeline.assets.find((a) => a.id === clip.assetId);
    const inputIndex = plan.indexByAsset.get(clip.assetId);
    if (!asset || inputIndex === undefined) continue;
    const speed = clip.speed || 1;
    const duration = clipDuration(clip);

    const videoChain = [`trim=start=${clip.inPoint.toFixed(3)}:end=${clip.outPoint.toFixed(3)}`];
    if (Math.abs(speed - 1) > 1e-6) videoChain.push(`setpts=(PTS-STARTPTS)/${speed.toFixed(4)}`);
    else videoChain.push('setpts=PTS-STARTPTS');
    videoChain.push(
      `scale=${width}:${height}:force_original_aspect_ratio=decrease`,
      `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=black`,
      'setsar=1',
      `fps=${fps}`,
      'format=yuv420p',
    );
    if (clip.opacity < 1) videoChain.push(`colorchannelmixer=aa=${clip.opacity.toFixed(3)}`);
    filters.push(`[${inputIndex}:v]${videoChain.join(',')}[vseg${segment}]`);

    const audioChain = [`atrim=start=${clip.inPoint.toFixed(3)}:end=${clip.outPoint.toFixed(3)}`, 'asetpts=PTS-STARTPTS'];
    if (Math.abs(speed - 1) > 1e-6) audioChain.push(...atempoChain(speed));
    audioChain.push('aresample=48000', 'aformat=sample_fmts=fltp:channel_layouts=stereo');
    const gain = clip.muted ? 0 : clip.volume;
    audioChain.push(`volume=${gain.toFixed(3)}`);

    if (asset.hasAudio && asset.kind !== 'image') {
      filters.push(`[${inputIndex}:a]${audioChain.join(',')}[a${segment}]`);
    } else {
      filters.push(
        `anullsrc=channel_layout=stereo:sample_rate=48000,atrim=0:${duration.toFixed(3)},asetpts=PTS-STARTPTS[a${segment}]`,
      );
    }
    concatParts.push(`[vseg${segment}][a${segment}]`);
    cursor = clip.start + duration;
    segment += 1;
  }

  if (concatParts.length === 0) {
    pushBlack(Math.max(0.5, rangeEnd - rangeStart));
  } else if (rangeEnd - rangeStart > cursor + 1e-6) {
    pushBlack(rangeEnd - rangeStart - cursor);
  }

  filters.push(`${concatParts.join('')}concat=n=${concatParts.length}:v=1:a=1[vcat][acat]`);

  let videoOut = 'vcat';
  let audioOut = 'acat';
  let overlayIndex = 0;

  for (const clip of overlayClips) {
    const inputIndex = plan.indexByAsset.get(clip.assetId);
    const asset = timeline.assets.find((a) => a.id === clip.assetId);
    if (inputIndex === undefined || !asset) continue;
    const speed = clip.speed || 1;
    const duration = clipDuration(clip);
    const end = clip.start + duration;

    if (asset.kind !== 'audio') {
      const chain = [
        `trim=start=${clip.inPoint.toFixed(3)}:end=${clip.outPoint.toFixed(3)}`,
        'setpts=PTS-STARTPTS',
        `scale=${Math.round(clip.transform.width)}:${Math.round(clip.transform.height)}`,
        'setsar=1',
        `format=rgba`,
        `colorchannelmixer=aa=${clip.opacity.toFixed(3)}`,
        `setpts=PTS+${clip.start.toFixed(3)}/TB`,
      ];
      if (Math.abs(speed - 1) > 1e-6) chain.splice(1, 1, `setpts=(PTS-STARTPTS)/${speed.toFixed(4)}`);
      filters.push(`[${inputIndex}:v]${chain.join(',')}[ov${overlayIndex}]`);
      filters.push(
        `[${videoOut}][ov${overlayIndex}]overlay=x=${Math.round(clip.transform.x)}:y=${Math.round(
          clip.transform.y,
        )}:enable='between(t,${clip.start.toFixed(3)},${end.toFixed(3)})':format=auto[vout${overlayIndex}]`,
      );
      videoOut = `vout${overlayIndex}`;
    }

    if (asset.hasAudio) {
      const chain = [
        `atrim=start=${clip.inPoint.toFixed(3)}:end=${clip.outPoint.toFixed(3)}`,
        'asetpts=PTS-STARTPTS',
        ...(Math.abs(speed - 1) > 1e-6 ? atempoChain(speed) : []),
        'aresample=48000',
        'aformat=sample_fmts=fltp:channel_layouts=stereo',
        `volume=${(clip.muted ? 0 : clip.volume).toFixed(3)}`,
        `adelay=${Math.round(clip.start * 1000)}|${Math.round(clip.start * 1000)}`,
      ];
      filters.push(`[${inputIndex}:a]${chain.join(',')}[ova${overlayIndex}]`);
      filters.push(
        `[${audioOut}][ova${overlayIndex}]amix=inputs=2:duration=first:normalize=0[aout${overlayIndex}]`,
      );
      audioOut = `aout${overlayIndex}`;
    }
    overlayIndex += 1;
  }

  const filter = filters.join(';');
  const args = [
    '-y',
    '-hide_banner',
    '-nostdin',
    ...plan.args,
    '-filter_complex',
    filter,
    '-map',
    `[${videoOut}]`,
    '-map',
    `[${audioOut}]`,
    '-c:v',
    'libx264',
    '-preset',
    options.preset ?? 'medium',
    '-crf',
    String(options.crf ?? 20),
    '-pix_fmt',
    'yuv420p',
    '-r',
    String(fps),
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    '48000',
    '-movflags',
    '+faststart',
    options.outputPath,
  ];

  return { args, filter, duration: Math.max(0, rangeEnd - rangeStart), tempInputs: [] };
}

function shiftClipToZero(clip: Clip): Clip {
  // A clip that starts before the export range: trim its head.
  const cut = -clip.start;
  return {
    ...clip,
    start: 0,
    inPoint: clip.inPoint + cut * (clip.speed || 1),
  };
}

/** Second pass: burn a subtitle file into an already exported video. */
export function buildCaptionBurnCommand(options: {
  inputPath: string;
  outputPath: string;
  subtitleFileName: string;
  style: string;
  crf?: number;
}): string[] {
  return [
    '-y',
    '-hide_banner',
    '-nostdin',
    '-i',
    options.inputPath,
    '-vf',
    `subtitles=${escapeFilterPath(options.subtitleFileName)}:force_style='${options.style}'`,
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    String(options.crf ?? 20),
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'copy',
    '-movflags',
    '+faststart',
    options.outputPath,
  ];
}

/** Loudness-friendly settings used by the preview render (fast, small). */
export const PREVIEW_OPTIONS = { crf: 30, preset: 'veryfast' } as const;

export function usedTracks(timeline: Timeline): number[] {
  return tracks(timeline).filter((track) => clipsOnTrack(timeline, track).length > 0);
}

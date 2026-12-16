// Turns a timeline into an ffmpeg command. This is the whole export pipeline in
// one pure function so it can be asserted on in tests without spawning ffmpeg.

import { isNeutralFilters } from './defaults.ts';
import { clipDuration, clipsOnTrack, timelineDuration, tracks } from './timeline.ts';
import type { Clip, MediaAsset, Timeline } from './types.ts';

export interface ExportOptions {
  outputPath: string;
  /** Output size and rate. Default to the project's canvas settings. */
  width?: number;
  height?: number;
  fps?: number;
  /** 'pad' letterboxes into the output frame, 'crop' fills it and cuts the sides (9:16 reframe). */
  fit?: 'pad' | 'crop';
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
  const fps = options.fps ?? timeline.settings.fps ?? FPS_FALLBACK;
  const width = options.width ?? timeline.settings.width;
  const height = options.height ?? timeline.settings.height;

  const allClips = timeline.clips
    .map((clip) => ({ ...clip, start: clip.start - rangeStart }))
    .filter((clip) => clip.start + clipDuration(clip) > 1e-6 && clip.start < rangeEnd - rangeStart + 1e-6)
    .map((clip) => (clip.start < 0 ? shiftClipToZero(clip) : clip));

  const mainClips = allClips.filter((c) => c.track === 0).sort((a, b) => a.start - b.start);
  const overlayClips = allClips.filter((c) => c.track !== 0).sort((a, b) => a.start - b.start);
  const plan = planInputs(timeline, allClips);

  const filters: string[] = [];
  let counter = 0;
  const label = (prefix: string) => `${prefix}${counter++}`;

  /** Black picture + silence, used to fill a gap between clips. */
  const blackSegment = (length: number): { video: string; audio: string } => {
    const video = label('blk');
    const audio = label('blka');
    filters.push(`color=c=black:s=${width}x${height}:r=${fps}:d=${length.toFixed(3)},format=yuv420p[${video}]`);
    filters.push(
      `anullsrc=channel_layout=stereo:sample_rate=48000,atrim=0:${length.toFixed(3)},asetpts=PTS-STARTPTS[${audio}]`,
    );
    return { video, audio };
  };

  let chainVideo: string | null = null;
  let chainAudio: string | null = null;
  let chainLength = 0;
  let cursor = 0;

  const appendToChain = (video: string, audio: string, length: number) => {
    if (!chainVideo || !chainAudio) {
      chainVideo = video;
      chainAudio = audio;
      chainLength = length;
      return;
    }
    const outVideo = label('catv');
    const outAudio = label('cata');
    filters.push(`[${chainVideo}][${chainAudio}][${video}][${audio}]concat=n=2:v=1:a=1[${outVideo}][${outAudio}]`);
    chainVideo = outVideo;
    chainAudio = outAudio;
    chainLength += length;
  };

  for (const clip of mainClips) {
    const asset = timeline.assets.find((a) => a.id === clip.assetId);
    const inputIndex = plan.indexByAsset.get(clip.assetId);
    if (!asset || inputIndex === undefined) continue;

    // Empty space before this clip.
    if (clip.start > cursor + 1e-6) {
      const gap = clip.start - cursor;
      const segment = blackSegment(gap);
      appendToChain(segment.video, segment.audio, gap);
      cursor += gap;
    }

    const speed = clip.speed || 1;
    const duration = clipDuration(clip);

    const videoChain = [`trim=start=${clip.inPoint.toFixed(3)}:end=${clip.outPoint.toFixed(3)}`];
    if (Math.abs(speed - 1) > 1e-6) videoChain.push(`setpts=(PTS-STARTPTS)/${speed.toFixed(4)}`);
    else videoChain.push('setpts=PTS-STARTPTS');
    if (options.fit === 'crop') {
      videoChain.push(
        `scale=${width}:${height}:force_original_aspect_ratio=increase`,
        `crop=${width}:${height}`,
        'setsar=1',
      );
    } else {
      videoChain.push(
        `scale=${width}:${height}:force_original_aspect_ratio=decrease`,
        `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=black`,
        'setsar=1',
      );
    }
    videoChain.push(
      `fps=${fps}`,
      'format=yuv420p',
    );
    if (!isNeutralFilters(clip.filters)) {
      videoChain.push(
        `eq=brightness=${clip.filters.brightness.toFixed(3)}:contrast=${clip.filters.contrast.toFixed(3)}:saturation=${clip.filters.saturation.toFixed(3)}`,
      );
    }
    if (clip.opacity < 1) videoChain.push(`colorchannelmixer=aa=${clip.opacity.toFixed(3)}`);
    const clipVideo = label('cv');
    filters.push(`[${inputIndex}:v]${videoChain.join(',')}[${clipVideo}]`);

    const audioChain = [`atrim=start=${clip.inPoint.toFixed(3)}:end=${clip.outPoint.toFixed(3)}`, 'asetpts=PTS-STARTPTS'];
    if (Math.abs(speed - 1) > 1e-6) audioChain.push(...atempoChain(speed));
    audioChain.push('aresample=48000', 'aformat=sample_fmts=fltp:channel_layouts=stereo');
    audioChain.push(`volume=${(clip.muted ? 0 : clip.volume).toFixed(3)}`);
    const clipAudio = label('ca');
    if (asset.hasAudio && asset.kind !== 'image') {
      filters.push(`[${inputIndex}:a]${audioChain.join(',')}[${clipAudio}]`);
    } else {
      filters.push(
        `anullsrc=channel_layout=stereo:sample_rate=48000,atrim=0:${duration.toFixed(3)},asetpts=PTS-STARTPTS[${clipAudio}]`,
      );
    }

    // How far this clip already sits over the previous one on the timeline is the
    // real overlap; the transition length only caps it.
    const storedOverlap = Math.max(0, cursor - clip.start);
    const requested =
      clip.transition && clip.transition.type !== 'none' ? Math.max(0, clip.transition.duration) : 0;
    const overlap = Math.min(
      requested,
      storedOverlap,
      Math.max(0, chainLength - 0.1),
      Math.max(0, duration - 0.1),
    );

    if (!chainVideo || !chainAudio) {
      chainVideo = clipVideo;
      chainAudio = clipAudio;
      chainLength = duration;
    } else if (overlap > 0.02) {
      // Overlapping the two pictures is what a crossfade is.
      const offset = Math.max(0, chainLength - overlap);
      const outVideo = label('xf');
      const outAudio = label('xfa');
      filters.push(
        `[${chainVideo}][${clipVideo}]xfade=transition=${xfadeName(clip.transition?.type)}:duration=${overlap.toFixed(
          3,
        )}:offset=${offset.toFixed(3)}[${outVideo}]`,
      );
      filters.push(`[${chainAudio}][${clipAudio}]acrossfade=d=${overlap.toFixed(3)}:c1=tri:c2=tri[${outAudio}]`);
      chainVideo = outVideo;
      chainAudio = outAudio;
      chainLength = chainLength + duration - overlap;
    } else {
      appendToChain(clipVideo, clipAudio, duration);
    }

    cursor = clip.start + duration;
  }

  if (!chainVideo || !chainAudio) {
    const segment = blackSegment(Math.max(0.5, rangeEnd - rangeStart));
    chainVideo = segment.video;
    chainAudio = segment.audio;
    chainLength = Math.max(0.5, rangeEnd - rangeStart);
  } else if (rangeEnd - rangeStart > chainLength + 1e-6) {
    const segment = blackSegment(rangeEnd - rangeStart - chainLength);
    appendToChain(segment.video, segment.audio, rangeEnd - rangeStart - chainLength);
  }

  let videoOut = chainVideo;
  let audioOut = chainAudio;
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
        Math.abs(speed - 1) > 1e-6 ? `setpts=(PTS-STARTPTS)/${speed.toFixed(4)}` : 'setpts=PTS-STARTPTS',
        `scale=${Math.round(clip.transform.width)}:${Math.round(clip.transform.height)}`,
        'setsar=1',
        'format=rgba',
      ];
      if (!isNeutralFilters(clip.filters)) {
        chain.push(
          `eq=brightness=${clip.filters.brightness.toFixed(3)}:contrast=${clip.filters.contrast.toFixed(3)}:saturation=${clip.filters.saturation.toFixed(3)}`,
        );
      }
      chain.push(`colorchannelmixer=aa=${clip.opacity.toFixed(3)}`, `setpts=PTS+${clip.start.toFixed(3)}/TB`);
      filters.push(`[${inputIndex}:v]${chain.join(',')}[ov${overlayIndex}]`);
      const placed = placeOverlay(clip.transform, timeline.settings.width, timeline.settings.height, width, height, options.fit);
      filters.push(
        `[${videoOut}][ov${overlayIndex}]overlay=x=${placed.x}:y=${placed.y}:enable='between(t,${clip.start.toFixed(
          3,
        )},${end.toFixed(3)})':format=auto[vout${overlayIndex}]`,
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
      const overlayAudio = `ova${overlayIndex}`;
      filters.push(`[${inputIndex}:a]${chain.join(',')}[${overlayAudio}]`);
      if (clip.duck) {
        // Music that steps back whenever the main track has sound.
        const sidechain = `sc${overlayIndex}`;
        const mainCopy = `main${overlayIndex}`;
        const ducked = `duck${overlayIndex}`;
        filters.push(`[${audioOut}]asplit=2[${sidechain}][${mainCopy}]`);
        filters.push(
          `[${overlayAudio}][${sidechain}]sidechaincompress=threshold=0.02:ratio=14:attack=15:release=400[${ducked}]`,
        );
        filters.push(`[${mainCopy}][${ducked}]amix=inputs=2:duration=first:normalize=0[aout${overlayIndex}]`);
      } else {
        filters.push(`[${audioOut}][${overlayAudio}]amix=inputs=2:duration=first:normalize=0[aout${overlayIndex}]`);
      }
      audioOut = `aout${overlayIndex}`;
    }
    overlayIndex += 1;
  }

  const filter = filters.join(';');
  const args = [
    '-y', '-hide_banner', '-nostdin',
    ...plan.args,
    '-filter_complex', filter,
    '-map', `[${videoOut}]`,
    '-map', `[${audioOut}]`,
    '-c:v', 'libx264',
    '-preset', options.preset ?? 'medium',
    '-crf', String(options.crf ?? 20),
    '-pix_fmt', 'yuv420p',
    '-r', String(fps),
    '-c:a', 'aac',
    '-b:a', '192k',
    '-ar', '48000',
    '-movflags', '+faststart',
    options.outputPath,
  ];

  return { args, filter, duration: Math.max(0, rangeEnd - rangeStart), tempInputs: [] };
}

/**
 * Where an overlay lands in the output frame. With 'crop' the picture is scaled
 * up to fill the frame, so the overlay is scaled and re-centred to match.
 */
export function placeOverlay(
  transform: { x: number; y: number; width: number; height: number },
  canvasWidth: number,
  canvasHeight: number,
  outWidth: number,
  outHeight: number,
  fit: 'pad' | 'crop' = 'pad',
): { x: number; y: number; width: number; height: number } {
  if (fit === 'pad') {
    return {
      x: Math.round(transform.x),
      y: Math.round(transform.y),
      width: Math.round(transform.width),
      height: Math.round(transform.height),
    };
  }
  const scale = Math.max(outWidth / canvasWidth, outHeight / canvasHeight);
  const scaledWidth = transform.width * scale;
  const scaledHeight = transform.height * scale;
  const offsetX = (canvasWidth * scale - outWidth) / 2;
  const offsetY = (canvasHeight * scale - outHeight) / 2;
  return {
    x: Math.round(transform.x * scale - offsetX),
    y: Math.round(transform.y * scale - offsetY),
    width: Math.round(scaledWidth),
    height: Math.round(scaledHeight),
  };
}

/** ffmpeg's name for each transition the editor offers. */
function xfadeName(type: string | undefined): string {
  switch (type) {
    case 'slide':
      return 'slideleft';
    case 'dissolve':
      return 'dissolve';
    case 'crossfade':
    default:
      return 'fade';
  }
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
  /** Use the subtitle file's own styling (ASS carries it), instead of forcing a style. */
  plainSubtitles?: boolean;
}): string[] {
  const subtitleFilter = options.plainSubtitles
    ? `subtitles=${escapeFilterPath(options.subtitleFileName)}`
    : `subtitles=${escapeFilterPath(options.subtitleFileName)}:force_style='${options.style}'`;
  return [
    '-y',
    '-hide_banner',
    '-nostdin',
    '-i',
    options.inputPath,
    '-vf',
    subtitleFilter,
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

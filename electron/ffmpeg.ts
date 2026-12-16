// Every ffmpeg/ffprobe call lives here: probing, thumbnails, silence analysis,
// audio extraction, export and caption burning.

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildCaptionBurnCommand,
  buildExportCommand,
  type ExportOptions,
} from '../core/ffmpegGraph.ts';
import { captionBurnStyle } from '../core/captions.ts';
import { buildAss, hasBurnableText } from '../core/overlays.ts';
import { DEFAULT_SILENCE_OPTIONS, parseSilenceLog, silenceToCuts, type SilenceOptions } from '../core/silence.ts';
import type { MediaAsset, SourceCut, Timeline } from '../core/types.ts';

export interface ToolPaths {
  ffmpeg: string;
  ffprobe: string;
}

let cached: ToolPaths | null = null;

function firstExisting(candidates: (string | undefined)[]): string | undefined {
  return candidates.find((candidate) => candidate && existsSync(candidate));
}

/** Find usable binaries: explicit setting, then the bundled static builds, then PATH. */
export function resolveTools(overrides: Partial<ToolPaths> = {}): ToolPaths {
  if (cached && !overrides.ffmpeg && !overrides.ffprobe) return cached;
  const bundledFfmpeg = (() => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const mod = require('ffmpeg-static') as string | { default?: string } | null;
      return typeof mod === 'string' ? mod : mod?.default;
    } catch {
      return undefined;
    }
  })();
  const bundledFfprobe = (() => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const mod = require('ffprobe-static') as { path?: string } | null;
      return mod?.path;
    } catch {
      return undefined;
    }
  })();

  const ffmpeg = firstExisting([overrides.ffmpeg, process.env.FFMPEG_PATH, bundledFfmpeg]) ?? 'ffmpeg';
  const ffprobe = firstExisting([overrides.ffprobe, process.env.FFPROBE_PATH, bundledFfprobe]) ?? 'ffprobe';
  cached = { ffmpeg, ffprobe };
  return cached;
}

export interface RunOptions {
  cwd?: string;
  /** Expected output duration, used to turn ffmpeg progress into a percentage. */
  duration?: number;
  onProgress?: (percent: number, seconds: number) => void;
  signal?: AbortSignal;
}

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** Run a binary and collect its output. ffmpeg progress is parsed from stdout. */
export function run(bin: string, args: string[], options: RunOptions = {}): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { cwd: options.cwd, windowsHide: true });
    let stdout = '';
    let stderr = '';
    let buffer = '';

    child.stdout?.on('data', (chunk: Buffer) => {
      const text = chunk.toString();
      stdout += text;
      if (!options.onProgress) return;
      buffer += text;
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const [key, value] = line.split('=');
        if (key === 'out_time_us' || key === 'out_time_ms') {
          const seconds = Number(value) / 1_000_000;
          if (Number.isFinite(seconds) && options.duration) {
            options.onProgress(Math.min(99, (seconds / options.duration) * 100), seconds);
          }
        }
      }
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
      // Keep memory bounded on long exports; the tail is what matters for errors.
      if (stderr.length > 200_000) stderr = stderr.slice(-100_000);
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve({ code: 0, stdout, stderr });
      else reject(new Error(`${bin} exited with code ${code}\n${stderr.slice(-4000)}`));
    });

    if (options.signal) {
      const abort = () => {
        child.kill('SIGKILL');
        reject(new Error('Cancelled'));
      };
      if (options.signal.aborted) abort();
      else options.signal.addEventListener('abort', abort, { once: true });
    }
  });
}

interface ProbeStream {
  codec_type?: string;
  width?: number;
  height?: number;
  duration?: string;
  avg_frame_rate?: string;
  r_frame_rate?: string;
}

export interface ProbeResult {
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  hasVideo: boolean;
}

function parseFps(value?: string): number {
  if (!value) return 0;
  const [num, den] = value.split('/').map(Number);
  if (!den) return num || 0;
  return den === 0 ? 0 : num / den;
}

export async function probe(filePath: string): Promise<ProbeResult> {
  const { ffprobe } = resolveTools();
  const { stdout } = await run(ffprobe, [
    '-v',
    'error',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    filePath,
  ]);
  const data = JSON.parse(stdout) as {
    streams?: ProbeStream[];
    format?: { duration?: string };
  };
  const streams = data.streams ?? [];
  const video = streams.find((s) => s.codec_type === 'video');
  const audio = streams.find((s) => s.codec_type === 'audio');
  const duration = Number(data.format?.duration ?? video?.duration ?? audio?.duration ?? 0);
  return {
    duration: Number.isFinite(duration) ? duration : 0,
    width: video?.width ?? 0,
    height: video?.height ?? 0,
    fps: parseFps(video?.avg_frame_rate ?? video?.r_frame_rate) || 30,
    hasAudio: Boolean(audio),
    hasVideo: Boolean(video),
  };
}

/** A small JPEG thumbnail as a data URL, for the media bin. */
export async function thumbnail(filePath: string, atSeconds = 1): Promise<string> {
  const { ffmpeg } = resolveTools();
  const dir = mkdtempSync(join(tmpdir(), 'cutedit-thumb-'));
  const out = join(dir, 'thumb.jpg');
  try {
    await run(ffmpeg, [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-ss',
      String(Math.max(0, atSeconds)),
      '-i',
      filePath,
      '-frames:v',
      '1',
      '-vf',
      'scale=320:-2',
      out,
    ]);
    const bytes = readFileSync(out);
    return `data:image/jpeg;base64,${bytes.toString('base64')}`;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** A waveform picture as a data URL, drawn by ffmpeg's showwavespic. */
export async function waveform(filePath: string, seconds: number): Promise<string> {
  const { ffmpeg } = resolveTools();
  const dir = mkdtempSync(join(tmpdir(), 'cutedit-wave-'));
  const out = join(dir, 'wave.png');
  const width = Math.max(400, Math.min(2400, Math.round(seconds * 60)));
  try {
    await run(ffmpeg, [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      filePath,
      '-filter_complex',
      `aformat=channel_layouts=mono,showwavespic=s=${width}x120:colors=#8fb6ff`,
      '-frames:v',
      '1',
      out,
    ]);
    const bytes = readFileSync(out);
    return `data:image/png;base64,${bytes.toString('base64')}`;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Ranges of silence in a file, already padded down to removable cuts. */
export async function detectSilence(
  filePath: string,
  assetDuration: number,
  options: SilenceOptions = DEFAULT_SILENCE_OPTIONS,
): Promise<SourceCut[]> {
  const { ffmpeg } = resolveTools();
  const { stderr } = await run(ffmpeg, [
    '-hide_banner',
    '-nostdin',
    '-i',
    filePath,
    '-af',
    `silencedetect=noise=${options.noiseDb}dB:d=${options.minSilence}`,
    '-f',
    'null',
    '-',
  ]);
  const silences = parseSilenceLog(stderr);
  return silenceToCuts(silences, options, assetDuration);
}

/** Mono 16 kHz wav, which is what every speech-to-text API wants. */
export async function extractAudio(filePath: string): Promise<{ path: string; cleanup: () => void }> {
  const { ffmpeg } = resolveTools();
  const dir = mkdtempSync(join(tmpdir(), 'cutedit-audio-'));
  const out = join(dir, 'audio.wav');
  await run(ffmpeg, [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-i',
    filePath,
    '-vn',
    '-ac',
    '1',
    '-ar',
    '16000',
    '-c:a',
    'pcm_s16le',
    out,
  ]);
  return { path: out, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

export interface ExportRequest extends ExportOptions {
  timeline: Timeline;
  burnCaptions?: boolean;
  captionOptions?: { fontSize: number; color: string; outline: boolean };
  onProgress?: (percent: number, stage: string) => void;
  signal?: AbortSignal;
}

/**
 * Export the timeline. Two passes when captions are burned: the cut first, then
 * the subtitle render on top, so a caption problem can never lose the edit.
 */
export async function exportTimeline(request: ExportRequest): Promise<{ outputPath: string }> {
  const { ffmpeg } = resolveTools();
  const command = buildExportCommand(request.timeline, request);
  const workDir = mkdtempSync(join(tmpdir(), 'cutedit-export-'));
  const shouldBurn = Boolean(request.burnCaptions && hasBurnableText(request.timeline));

  try {
    const cutPath = shouldBurn ? join(workDir, 'cut.mp4') : request.outputPath;
    const args = command.args.map((arg) => (arg === request.outputPath ? cutPath : arg));
    await run(ffmpeg, ['-progress', 'pipe:1', '-nostats', ...args], {
      duration: command.duration,
      onProgress: (percent) => request.onProgress?.(shouldBurn ? percent * 0.85 : percent, 'rendering'),
      signal: request.signal,
    });

    if (shouldBurn) {
      const assName = 'overlays.ass';
      writeFileSync(join(workDir, assName), buildAss(request.timeline), 'utf8');
      const style = captionBurnStyle(request.captionOptions ?? { fontSize: 44, color: '#FFFFFF', outline: true });
      const burnArgs = buildCaptionBurnCommand({
        inputPath: cutPath,
        outputPath: request.outputPath,
        subtitleFileName: assName,
        style,
        crf: request.crf,
        plainSubtitles: true,
      });
      await run(ffmpeg, ['-progress', 'pipe:1', '-nostats', ...burnArgs], {
        cwd: workDir,
        duration: command.duration,
        onProgress: (percent) => request.onProgress?.(85 + percent * 0.15, 'burning captions'),
        signal: request.signal,
      });
    }

    return { outputPath: request.outputPath };
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

export function assetFromProbe(filePath: string, probeResult: ProbeResult, id: string, name: string): MediaAsset {
  return {
    id,
    path: filePath,
    name,
    kind: probeResult.hasVideo ? 'video' : 'audio',
    duration: probeResult.duration,
    width: probeResult.width,
    height: probeResult.height,
    fps: probeResult.fps,
    hasAudio: probeResult.hasAudio,
  };
}

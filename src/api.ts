// Typed access to the preload bridge. In a browser (design previews, tests)
// every call falls back to a stub so the UI still renders.

import type { MediaAsset, SourceCut, Timeline, TranscriptWord } from '../core/types.ts';

export interface AppSettings {
  openaiApiKey: string;
  openaiBaseUrl: string;
  whisperModel: string;
  language: string;
  ffmpegPath: string;
  ffprobePath: string;
  lastProjectPath: string;
  recentProjects: string[];
  autoAddToTimeline: boolean;
  shortcuts: Record<string, string>;
}

export interface ExportPayload {
  timeline: Timeline;
  outputPath: string;
  width?: number;
  height?: number;
  fps?: number;
  fit?: 'pad' | 'crop';
  burnCaptions: boolean;
  captionOptions: { fontSize: number; color: string; outline: boolean };
  crf?: number;
  preset?: string;
}

export interface Bridge {
  getSettings(): Promise<AppSettings>;
  setSettings(patch: Partial<AppSettings>): Promise<AppSettings>;
  chooseMedia(): Promise<string[]>;
  chooseProject(): Promise<string | null>;
  chooseSavePath(defaultName: string): Promise<string | null>;
  chooseSubtitles(): Promise<string | null>;
  importMedia(paths: string[]): Promise<MediaAsset[]>;
  thumbnail(path: string, at: number): Promise<string>;
  detectSilence(path: string, duration: number, options: unknown): Promise<SourceCut[]>;
  transcribe(path: string, language: string): Promise<TranscriptWord[]>;
  readProject(path: string): Promise<Timeline>;
  writeProject(path: string, timeline: Timeline): Promise<void>;
  readText(path: string): Promise<string>;
  writeText(path: string, text: string): Promise<void>;
  exportTimeline(payload: ExportPayload): Promise<{ outputPath: string }>;
  cancelExport(): Promise<boolean>;
  revealFile(path: string): Promise<void>;
  onExportProgress(callback: (payload: { percent: number; stage: string }) => void): () => void;
  getPathForFile(file: File): string;
  platform: string;
}

declare global {
  interface Window {
    api?: Bridge;
  }
}

const unavailable = async (): Promise<never> => {
  throw new Error('This action needs the desktop app. Run "npm run dev" or the installed CutEdit.');
};

export const bridge: Bridge = window.api ?? {
  getSettings: async () => ({
    openaiApiKey: '',
    openaiBaseUrl: 'https://api.openai.com/v1',
    whisperModel: 'whisper-1',
    language: '',
    ffmpegPath: '',
    ffprobePath: '',
    lastProjectPath: '',
    recentProjects: [],
    autoAddToTimeline: true,
    shortcuts: {},
  }),
  setSettings: async (patch) => ({
    openaiApiKey: '',
    openaiBaseUrl: 'https://api.openai.com/v1',
    whisperModel: 'whisper-1',
    language: '',
    ffmpegPath: '',
    ffprobePath: '',
    lastProjectPath: '',
    recentProjects: [],
    autoAddToTimeline: true,
    shortcuts: {},
    ...patch,
  }),
  chooseMedia: async () => [],
  chooseProject: async () => null,
  chooseSavePath: async () => null,
  chooseSubtitles: async () => null,
  importMedia: unavailable,
  thumbnail: async () => '',
  detectSilence: async () => [],
  transcribe: unavailable,
  readProject: unavailable,
  writeProject: unavailable,
  readText: unavailable,
  writeText: unavailable,
  exportTimeline: unavailable,
  cancelExport: async () => false,
  revealFile: async () => undefined,
  onExportProgress: () => () => undefined,
  getPathForFile: () => '',
  platform: 'browser',
};

export const isDesktop = Boolean(window.api);

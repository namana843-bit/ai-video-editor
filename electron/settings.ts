// App settings: API keys for transcription, tool paths, window state. Stored in
// the OS user-data folder, never in the repository.

import { app } from 'electron';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface AppSettings {
  openaiApiKey: string;
  openaiBaseUrl: string;
  whisperModel: string;
  language: string;
  ffmpegPath: string;
  ffprobePath: string;
  lastProjectPath: string;
  recentProjects: string[];
  /** Put newly imported media straight on the timeline. */
  autoAddToTimeline: boolean;
  /** Keyboard shortcut per action, e.g. { split: 'S' }. */
  shortcuts: Record<string, string>;
}

const DEFAULTS: AppSettings = {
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
};

function settingsPath(): string {
  return join(app.getPath('userData'), 'settings.json');
}

/** Read a plain KEY=VALUE .env file if one sits next to the app. */
function readDotEnv(): Record<string, string> {
  const candidates = [join(process.cwd(), '.env'), join(app.getAppPath(), '.env')];
  const values: Record<string, string> = {};
  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue;
    for (const line of readFileSync(candidate, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
      if (!match) continue;
      values[match[1]] = match[2].replace(/^["']|["']$/g, '');
    }
    break;
  }
  return values;
}

export function loadSettings(): AppSettings {
  let stored: Partial<AppSettings> = {};
  try {
    if (existsSync(settingsPath())) {
      stored = JSON.parse(readFileSync(settingsPath(), 'utf8')) as Partial<AppSettings>;
    }
  } catch {
    stored = {};
  }
  const env = readDotEnv();
  const merged: AppSettings = { ...DEFAULTS, ...stored };
  // A key in .env wins only when nothing was saved in the app.
  if (!merged.openaiApiKey && env.OPENAI_API_KEY) merged.openaiApiKey = env.OPENAI_API_KEY;
  if (env.OPENAI_BASE_URL) merged.openaiBaseUrl = env.OPENAI_BASE_URL;
  if (env.WHISPER_MODEL) merged.whisperModel = env.WHISPER_MODEL;
  if (!merged.ffmpegPath && env.FFMPEG_PATH) merged.ffmpegPath = env.FFMPEG_PATH;
  if (!merged.ffprobePath && env.FFPROBE_PATH) merged.ffprobePath = env.FFPROBE_PATH;
  return merged;
}

export function saveSettings(next: Partial<AppSettings>): AppSettings {
  const merged: AppSettings = { ...loadSettings(), ...next };
  writeFileSync(settingsPath(), JSON.stringify(merged, null, 2), 'utf8');
  return merged;
}

export function settingsFilePath(): string {
  return settingsPath();
}

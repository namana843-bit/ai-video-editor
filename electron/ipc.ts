// IPC handlers: the complete list of things the UI is allowed to ask the machine.

import { BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { readFile, writeFile } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import { newId } from '../core/ids.ts';
import type { MediaAsset, Timeline } from '../core/types.ts';
import { detectSilence, exportTimeline, probe, resolveTools, thumbnail, waveform } from './ffmpeg.ts';
import { readProject, writeProject, PROJECT_EXTENSION } from './project.ts';
import { loadSettings, saveSettings, type AppSettings } from './settings.ts';
import { transcribe } from './whisper.ts';
import { extractAudio } from './ffmpeg.ts';

const MEDIA_FILTERS = [
  { name: 'Video and audio', extensions: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v', 'mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg'] },
  { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] },
  { name: 'All files', extensions: ['*'] },
];

let exportController: AbortController | null = null;

function guessKind(filePath: string): MediaAsset['kind'] {
  const ext = extname(filePath).toLowerCase();
  if (['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif'].includes(ext)) return 'image';
  if (['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg'].includes(ext)) return 'audio';
  return 'video';
}

async function buildAsset(filePath: string): Promise<MediaAsset> {
  const kind = guessKind(filePath);
  if (kind === 'image') {
    const result = await probe(filePath);
    return {
      id: newId('asset'),
      path: filePath,
      name: basename(filePath),
      kind,
      duration: 0,
      width: result.width,
      height: result.height,
      fps: 30,
      hasAudio: false,
    };
  }
  const result = await probe(filePath);
  return {
    id: newId('asset'),
    path: filePath,
    name: basename(filePath),
    kind: result.hasVideo ? 'video' : 'audio',
    duration: result.duration,
    width: result.width,
    height: result.height,
    fps: result.fps,
    hasAudio: result.hasAudio,
  };
}

export function registerIpc(getWindow: () => BrowserWindow | null): void {
  ipcMain.handle('settings:get', () => loadSettings());
  ipcMain.handle('settings:set', (_event, patch: Partial<AppSettings>) => saveSettings(patch));

  ipcMain.handle('dialog:choose-media', async () => {
    const window = getWindow();
    const options: Electron.OpenDialogOptions = {
      title: 'Import video, audio or images',
      properties: ['openFile', 'multiSelections'],
      filters: MEDIA_FILTERS,
    };
    const result = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options);
    return result.canceled ? [] : result.filePaths;
  });

  ipcMain.handle('dialog:choose-project', async () => {
    const window = getWindow();
    const options: Electron.OpenDialogOptions = {
      title: 'Open project',
      properties: ['openFile'],
      filters: [{ name: 'CutEdit project', extensions: [PROJECT_EXTENSION] }],
    };
    const result = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options);
    return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0];
  });

  ipcMain.handle('dialog:save-path', async (_event, defaultName: string) => {
    const window = getWindow();
    const options: Electron.SaveDialogOptions = { title: 'Save as', defaultPath: defaultName };
    const result = window ? await dialog.showSaveDialog(window, options) : await dialog.showSaveDialog(options);
    return result.canceled || !result.filePath ? null : result.filePath;
  });

  ipcMain.handle('dialog:choose-subtitles', async () => {
    const window = getWindow();
    const options: Electron.OpenDialogOptions = {
      title: 'Import subtitles',
      properties: ['openFile'],
      filters: [{ name: 'Subtitles', extensions: ['srt', 'vtt'] }],
    };
    const result = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options);
    return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0];
  });

  ipcMain.handle('media:import', async (_event, paths: string[]) => {
    const settings = loadSettings();
    resolveTools({ ffmpeg: settings.ffmpegPath, ffprobe: settings.ffprobePath });
    const assets: MediaAsset[] = [];
    for (const path of paths) {
      try {
        const asset = await buildAsset(path);
        try {
          asset.thumbnail = await thumbnail(path, Math.min(1, Math.max(0, asset.duration / 3)));
        } catch {
          asset.thumbnail = undefined;
        }
        if (asset.hasAudio && asset.duration > 0 && asset.duration < 3600) {
          try {
            asset.waveform = await waveform(path, asset.duration);
          } catch {
            asset.waveform = undefined;
          }
        }
        assets.push(asset);
      } catch (error) {
        console.error(`Could not import ${path}:`, error);
      }
    }
    return assets;
  });

  ipcMain.handle('media:thumbnail', (_event, path: string, at: number) => thumbnail(path, at));

  ipcMain.handle('media:silence', async (_event, path: string, duration: number, options: unknown) => {
    return detectSilence(path, duration, options as never);
  });

  ipcMain.handle('captions:transcribe', async (_event, path: string, language: string) => {
    const settings = loadSettings();
    const audio = await extractAudio(path);
    try {
      return await transcribe(audio.path, {
        apiKey: settings.openaiApiKey,
        baseUrl: settings.openaiBaseUrl,
        model: settings.whisperModel,
        language: language || settings.language || undefined,
      });
    } finally {
      audio.cleanup();
    }
  });

  ipcMain.handle('project:read', (_event, path: string) => readProject(path));
  ipcMain.handle('project:write', (_event, path: string, timeline: Timeline) => {
    writeProject(path, timeline);
    const settings = loadSettings();
    const recent = [path, ...settings.recentProjects.filter((p) => p !== path)].slice(0, 8);
    saveSettings({ lastProjectPath: path, recentProjects: recent });
  });

  ipcMain.handle('file:read-text', (_event, path: string) => readFile(path, 'utf8'));
  ipcMain.handle('file:write-text', (_event, path: string, text: string) => writeFile(path, text, 'utf8'));

  ipcMain.handle('shell:reveal', (_event, path: string) => shell.showItemInFolder(path));

  ipcMain.handle('export:cancel', () => {
    exportController?.abort();
    return true;
  });

  ipcMain.handle('export:run', async (event, payload: {
    timeline: Timeline;
    outputPath: string;
    burnCaptions: boolean;
    captionOptions: { fontSize: number; color: string; outline: boolean };
    crf?: number;
    preset?: string;
    width?: number;
    height?: number;
    fps?: number;
    fit?: 'pad' | 'crop';
  }) => {
    exportController?.abort();
    exportController = new AbortController();
    const settings = loadSettings();
    resolveTools({ ffmpeg: settings.ffmpegPath, ffprobe: settings.ffprobePath });
    try {
      return await exportTimeline({
        timeline: payload.timeline,
        outputPath: payload.outputPath,
        burnCaptions: payload.burnCaptions,
        captionOptions: payload.captionOptions,
        crf: payload.crf,
        preset: payload.preset,
        width: payload.width,
        height: payload.height,
        fps: payload.fps,
        fit: payload.fit,
        signal: exportController.signal,
        onProgress: (percent, stage) => {
          if (!event.sender.isDestroyed()) event.sender.send('export:progress', { percent, stage });
        },
      });
    } finally {
      exportController = null;
    }
  });
}

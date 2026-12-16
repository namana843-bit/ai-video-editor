// The only bridge between the UI and the machine. Every function here maps to
// one explicit IPC channel; the renderer gets no Node access at all.

import { contextBridge, ipcRenderer, webUtils } from 'electron';

const api = {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch: Record<string, unknown>) => ipcRenderer.invoke('settings:set', patch),
  chooseMedia: () => ipcRenderer.invoke('dialog:choose-media') as Promise<string[]>,
  chooseProject: () => ipcRenderer.invoke('dialog:choose-project') as Promise<string | null>,
  chooseSavePath: (defaultName: string) => ipcRenderer.invoke('dialog:save-path', defaultName) as Promise<string | null>,
  chooseSubtitles: () => ipcRenderer.invoke('dialog:choose-subtitles') as Promise<string | null>,
  importMedia: (paths: string[]) => ipcRenderer.invoke('media:import', paths),
  thumbnail: (path: string, at: number) => ipcRenderer.invoke('media:thumbnail', path, at) as Promise<string>,
  detectSilence: (path: string, duration: number, options: unknown) =>
    ipcRenderer.invoke('media:silence', path, duration, options),
  transcribe: (path: string, language: string) => ipcRenderer.invoke('captions:transcribe', path, language),
  readProject: (path: string) => ipcRenderer.invoke('project:read', path),
  writeProject: (path: string, timeline: unknown) => ipcRenderer.invoke('project:write', path, timeline),
  readText: (path: string) => ipcRenderer.invoke('file:read-text', path) as Promise<string>,
  writeText: (path: string, text: string) => ipcRenderer.invoke('file:write-text', path, text) as Promise<void>,
  exportTimeline: (payload: unknown) => ipcRenderer.invoke('export:run', payload),
  cancelExport: () => ipcRenderer.invoke('export:cancel'),
  revealFile: (path: string) => ipcRenderer.invoke('shell:reveal', path),
  onExportProgress: (callback: (payload: { percent: number; stage: string }) => void) => {
    const listener = (_event: unknown, payload: { percent: number; stage: string }) => callback(payload);
    ipcRenderer.on('export:progress', listener);
    return () => ipcRenderer.removeListener('export:progress', listener);
  },
  /** Absolute path of a file the user dropped on the window. */
  getPathForFile: (file: File) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return '';
    }
  },
  platform: process.platform,
};

contextBridge.exposeInMainWorld('api', api);

export type CutEditApi = typeof api;

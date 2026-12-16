import { useCallback, useEffect, useRef, useState } from 'react';
import { bridge } from '../api.ts';
import type { ReactElement } from 'react';
import {
  addAssets,
  applyPendingCuts,
  deleteSelected,
  duplicateSelected,
  getState,
  loadTimeline,
  newProject,
  nextClipBoundary,
  previousClipBoundary,
  projectDuration,
  redo,
  setBusy,
  setBusyProgress,
  setPlayhead,
  setPlaying,
  splitAtPlayhead,
  toast,
  undo,
  useEditor,
  setProjectPath,
} from '../store.ts';
import { AiPanel } from './AiPanel.tsx';
import { Inspector } from './Inspector.tsx';
import { MediaBin } from './MediaBin.tsx';
import { Preview } from './Preview.tsx';
import { SettingsModal } from './SettingsModal.tsx';
import { ShortcutsModal } from './ShortcutsModal.tsx';
import { TimelineView } from './TimelineView.tsx';
import { TopBar } from './TopBar.tsx';

export function App(): ReactElement {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const timeline = useEditor((s) => s.timeline);
  const playing = useEditor((s) => s.playing);
  const busy = useEditor((s) => s.busy);
  const toastState = useEditor((s) => s.toast);
  const frameRef = useRef<number>(0);

  // Playback clock. The playhead is the source of truth; the preview follows it.
  useEffect(() => {
    if (!playing) return undefined;
    let last = performance.now();
    const step = (now: number) => {
      const delta = (now - last) / 1000;
      last = now;
      const state = getState();
      const next = state.playhead + delta;
      const duration = projectDuration();
      if (next >= duration) {
        setPlayhead(duration);
        setPlaying(false);
        return;
      }
      setPlayhead(next);
      frameRef.current = requestAnimationFrame(step);
    };
    frameRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameRef.current);
  }, [playing]);

  const importFiles = useCallback(async () => {
    const paths = await bridge.chooseMedia();
    if (paths.length === 0) return;
    try {
      setBusy({ label: 'Reading media', percent: 0 });
      const assets = await bridge.importMedia(paths);
      addAssets(assets);
    } catch (error) {
      toast(String((error as Error).message), 'error');
    } finally {
      setBusy(null);
    }
  }, []);

  const saveProject = useCallback(async () => {
    const state = getState();
    let path = state.projectPath;
    if (!path) {
      path = await bridge.chooseSavePath(`${state.timeline.name || 'project'}.cutedit`);
      if (!path) return;
    }
    await bridge.writeProject(path, state.timeline);
    setProjectPath(path);
    toast('Project saved');
  }, []);

  const openProject = useCallback(async () => {
    const path = await bridge.chooseProject();
    if (!path) return;
    try {
      const project = await bridge.readProject(path);
      loadTimeline(project, path);
      toast('Project opened');
    } catch (error) {
      toast(String((error as Error).message), 'error');
    }
  }, []);

  const exportVideo = useCallback(async () => {
    const state = getState();
    if (state.timeline.clips.length === 0) {
      toast('Add a clip to the timeline first', 'error');
      return;
    }
    const outputPath = await bridge.chooseSavePath(`${state.timeline.name || 'export'}.mp4`);
    if (!outputPath) return;
    const stop = bridge.onExportProgress(({ percent, stage }) => setBusyProgress(percent, stage));
    setBusy({ label: 'Rendering', percent: 0, cancellable: true });
    try {
      const result = await bridge.exportTimeline({
        timeline: state.timeline,
        outputPath,
        burnCaptions: state.timeline.settings.burnCaptions,
        captionOptions: {
          fontSize: state.timeline.settings.captionFontSize,
          color: state.timeline.settings.captionColor,
          outline: state.timeline.settings.captionOutline,
        },
      });
      toast(`Exported: ${result.outputPath}`);
      void bridge.revealFile(result.outputPath);
    } catch (error) {
      const message = String((error as Error).message);
      toast(message.includes('Cancelled') ? 'Export cancelled' : message, message.includes('Cancelled') ? 'info' : 'error');
    } finally {
      stop();
      setBusy(null);
    }
  }, []);

  // Keyboard shortcuts, the same ones people expect from an editor.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
        return;
      }
      if (mod && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void saveProject();
        return;
      }
      if (mod && event.key.toLowerCase() === 'i') {
        event.preventDefault();
        void importFiles();
        return;
      }
      switch (event.key) {
        case ' ':
          event.preventDefault();
          setPlaying(!getState().playing);
          break;
        case 's':
        case 'S':
          splitAtPlayhead();
          break;
        case 'Delete':
        case 'Backspace':
          deleteSelected();
          break;
        case 'd':
          duplicateSelected();
          break;
        case 'ArrowRight':
          setPlayhead(nextClipBoundary(getState().playhead));
          break;
        case 'ArrowLeft':
          setPlayhead(previousClipBoundary(getState().playhead));
          break;
        case 'Home':
          setPlayhead(0);
          break;
        case '?':
          setShortcutsOpen((open) => !open);
          break;
        case 'Escape':
          setShortcutsOpen(false);
          setSettingsOpen(false);
          break;
        default:
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [importFiles, saveProject]);

  const onApplyCuts = useCallback(() => {
    applyPendingCuts();
  }, []);

  return (
    <div className="app">
      <TopBar
        onImport={importFiles}
        onOpen={openProject}
        onSave={saveProject}
        onExport={exportVideo}
        onSettings={() => setSettingsOpen(true)}
        onShortcuts={() => setShortcutsOpen(true)}
        onNew={() => {
          newProject();
          toast('New project');
        }}
      />
      <div className="workspace">
        <MediaBin onImport={importFiles} />
        <Preview onImport={importFiles} onOpen={openProject} />
        <Inspector />
      </div>
      <TimelineView />
      <AiPanel onApplyCuts={onApplyCuts} />
      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
      {busy && (
        <div className="busy-bar">
          <span>{busy.label}</span>
          <div className="busy-track">
            <div className="busy-fill" style={{ width: `${busy.percent}%` }} />
          </div>
          <span>{Math.round(busy.percent)}%</span>
          {busy.cancellable && (
            <button className="btn ghost" onClick={() => void bridge.cancelExport()}>
              Cancel
            </button>
          )}
        </div>
      )}
      {toastState && (
        <div className={`toast ${toastState.kind}`}>
          <span>{toastState.message}</span>
        </div>
      )}
      <div className="status-bar">
        <span>{timeline.clips.length} clips</span>
        <span>{timeline.captions.length} captions</span>
        <span>{timeline.settings.width}x{timeline.settings.height} · {timeline.settings.fps}fps</span>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { bridge } from '../api.ts';
import type { DragEvent as ReactDragEvent, ReactElement } from 'react';
import {
  addAssetToTimeline,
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
import { DEFAULT_SHORTCUTS, keySpec, matchesShortcut, normalizeShortcuts, type ShortcutAction } from '../keys.ts';
import { AiPanel } from './AiPanel.tsx';
import { Inspector } from './Inspector.tsx';
import { MediaBin } from './MediaBin.tsx';
import { Preview } from './Preview.tsx';
import { ExportDialog, type ExportChoice } from './ExportDialog.tsx';
import { SettingsModal } from './SettingsModal.tsx';
import { ShortcutsModal } from './ShortcutsModal.tsx';
import { TimelineView } from './TimelineView.tsx';
import { TopBar } from './TopBar.tsx';

export function App(): ReactElement {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [autoAdd, setAutoAdd] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [shortcuts, setShortcuts] = useState<Record<ShortcutAction, string>>(DEFAULT_SHORTCUTS);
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

  useEffect(() => {
    void bridge.getSettings().then((settings) => {
      setAutoAdd(settings.autoAddToTimeline !== false);
      setShortcuts(normalizeShortcuts(settings.shortcuts as Partial<Record<ShortcutAction, string>>));
    });
  }, []);

  const importPaths = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) return;
      try {
        setBusy({ label: 'Reading media', percent: 0 });
        const assets = await bridge.importMedia(paths);
        addAssets(assets);
        if (autoAdd) {
          for (const asset of assets) addAssetToTimeline(asset.id, 0);
        }
      } catch (error) {
        toast(String((error as Error).message), 'error');
      } finally {
        setBusy(null);
      }
    },
    [autoAdd],
  );

  const importFiles = useCallback(async () => {
    const paths = await bridge.chooseMedia();
    await importPaths(paths);
  }, [importPaths]);

  const onDrop = useCallback(
    (event: ReactDragEvent) => {
      event.preventDefault();
      setDragging(false);
      const paths = Array.from(event.dataTransfer.files)
        .map((file) => bridge.getPathForFile(file))
        .filter((path) => Boolean(path));
      if (paths.length === 0) {
        toast('Could not read those files. Use Import instead.', 'error');
        return;
      }
      void importPaths(paths);
    },
    [importPaths],
  );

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

  const exportVideo = useCallback(() => {
    const state = getState();
    if (state.timeline.clips.length === 0) {
      toast('Add a clip to the timeline first', 'error');
      return;
    }
    setExportOpen(true);
  }, []);

  const runExport = useCallback(async (choice: ExportChoice) => {
    const state = getState();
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
        width: choice.width,
        height: choice.height,
        fps: choice.fps,
        fit: choice.fit,
        crf: choice.crf,
        preset: choice.preset,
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
      const spec = keySpec(event);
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
      if (matchesShortcut(spec, shortcuts, 'save')) {
        event.preventDefault();
        void saveProject();
        return;
      }
      if (matchesShortcut(spec, shortcuts, 'import')) {
        event.preventDefault();
        void importFiles();
        return;
      }
      if (matchesShortcut(spec, shortcuts, 'play')) {
        event.preventDefault();
        setPlaying(!getState().playing);
        return;
      }
      if (matchesShortcut(spec, shortcuts, 'split')) {
        event.preventDefault();
        splitAtPlayhead();
        return;
      }
      if (matchesShortcut(spec, shortcuts, 'delete')) {
        event.preventDefault();
        deleteSelected();
        return;
      }
      if (matchesShortcut(spec, shortcuts, 'duplicate')) {
        event.preventDefault();
        duplicateSelected();
        return;
      }
      switch (event.key) {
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
  }, [importFiles, saveProject, shortcuts]);

  const onApplyCuts = useCallback(() => {
    applyPendingCuts();
  }, []);

  return (
    <div
      className="app"
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
    >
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
        <MediaBin
          onImport={importFiles}
          autoAdd={autoAdd}
          onToggleAutoAdd={(value) => {
            setAutoAdd(value);
            void bridge.setSettings({ autoAddToTimeline: value });
          }}
        />
        <Preview onImport={importFiles} onOpen={openProject} />
        <Inspector />
      </div>
      <TimelineView />
      <AiPanel onApplyCuts={onApplyCuts} />
      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
      {exportOpen && (
        <ExportDialog
          onCancel={() => setExportOpen(false)}
          onExport={(choice) => {
            setExportOpen(false);
            void runExport(choice);
          }}
        />
      )}
      {dragging && (
        <div className="drop-overlay">
          <div className="drop-card">Drop video, audio or images to import</div>
        </div>
      )}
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

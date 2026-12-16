import type { ReactElement } from 'react';
import { redo, renameProject, undo, useEditor } from '../store.ts';
import {
  IconExport,
  IconFolder,
  IconImport,
  IconKeyboard,
  IconPlus,
  IconRedo,
  IconSave,
  IconSettings,
  IconUndo,
} from './Icons.tsx';

interface Props {
  onImport: () => void;
  onOpen: () => void;
  onSave: () => void;
  onExport: () => void;
  onSettings: () => void;
  onNew: () => void;
  onShortcuts: () => void;
}

export function TopBar({ onImport, onOpen, onSave, onExport, onSettings, onNew, onShortcuts }: Props): ReactElement {
  const name = useEditor((s) => s.timeline.name);
  const dirty = useEditor((s) => s.dirty);
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);

  return (
    <header className="topbar">
      <div className="brand">
        <span className="logo">CE</span>
        <div className="brand-text">
          <strong>CutEdit</strong>
          <span className="muted tiny">AI video editor</span>
        </div>
      </div>

      <div className="project-name-wrap">
        <input
          className="project-name"
          value={name}
          aria-label="Project name"
          onChange={(event) => renameProject(event.target.value)}
        />
        {dirty && <span className="dirty-dot" title="Unsaved changes" />}
      </div>

      <div className="topbar-actions">
        <div className="btn-group">
          <button className="btn icon" onClick={onNew} title="New project"><IconPlus /></button>
          <button className="btn icon" onClick={onOpen} title="Open project"><IconFolder /></button>
          <button className="btn icon" onClick={onSave} title="Save project (Ctrl+S)"><IconSave /></button>
        </div>
        <button className="btn" onClick={onImport} title="Import media (Ctrl+I)">
          <IconImport /> Import
        </button>
        <div className="btn-group">
          <button className="btn icon" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)"><IconUndo /></button>
          <button className="btn icon" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Y)"><IconRedo /></button>
        </div>
        <button className="btn primary" onClick={onExport} title="Export an MP4">
          <IconExport /> Export MP4
        </button>
        <div className="btn-group">
          <button className="btn icon" onClick={onShortcuts} title="Keyboard shortcuts (?)"><IconKeyboard /></button>
          <button className="btn icon" onClick={onSettings} title="Settings"><IconSettings /></button>
        </div>
      </div>
    </header>
  );
}

import type { ReactElement } from 'react';
import { redo, renameProject, undo, useEditor } from '../store.ts';

interface Props {
  onImport: () => void;
  onOpen: () => void;
  onSave: () => void;
  onExport: () => void;
  onSettings: () => void;
  onNew: () => void;
}

export function TopBar({ onImport, onOpen, onSave, onExport, onSettings, onNew }: Props): ReactElement {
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
          <span className="muted">AI video editor</span>
        </div>
      </div>
      <input
        className="project-name"
        value={name}
        aria-label="Project name"
        onChange={(event) => renameProject(event.target.value)}
      />
      <div className="topbar-actions">
        <button className="btn" onClick={onNew}>New</button>
        <button className="btn" onClick={onOpen}>Open</button>
        <button className="btn" onClick={onSave}>Save{dirty ? ' *' : ''}</button>
        <button className="btn" onClick={onImport}>Import</button>
        <span className="divider" />
        <button className="btn ghost" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)">Undo</button>
        <button className="btn ghost" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Y)">Redo</button>
        <span className="divider" />
        <button className="btn primary" onClick={onExport}>Export MP4</button>
        <button className="btn ghost" onClick={onSettings} title="Settings">Settings</button>
      </div>
    </header>
  );
}

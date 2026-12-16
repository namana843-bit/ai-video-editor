import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { bridge, type AppSettings } from '../api.ts';
import { DEFAULT_SHORTCUTS, SHORTCUT_LABELS, keySpec, normalizeShortcuts, type ShortcutAction } from '../keys.ts';

interface Props {
  onClose: () => void;
}

const BLANK: AppSettings = {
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

export function SettingsModal({ onClose }: Props): ReactElement {
  const [settings, setSettings] = useState<AppSettings>(BLANK);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void bridge.getSettings().then((loaded) => setSettings({ ...loaded, shortcuts: normalizeShortcuts(loaded.shortcuts) }));
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await bridge.setSettings(settings);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div className="modal" onClick={(event) => event.stopPropagation()} role="presentation">
        <h2>Settings</h2>
        <p className="muted small">
          Keys stay on this computer, in the app's own settings file. Nothing is uploaded except the audio you send for
          transcription.
        </p>
        <label className="field">
          <span className="label">Speech-to-text API key</span>
          <input
            type="password"
            value={settings.openaiApiKey}
            placeholder="sk-..."
            onChange={(event) => setSettings({ ...settings, openaiApiKey: event.target.value })}
          />
        </label>
        <label className="field">
          <span className="label">API base URL</span>
          <input
            value={settings.openaiBaseUrl}
            onChange={(event) => setSettings({ ...settings, openaiBaseUrl: event.target.value })}
          />
        </label>
        <div className="field-row">
          <label className="field">
            <span className="label">Model</span>
            <input
              value={settings.whisperModel}
              onChange={(event) => setSettings({ ...settings, whisperModel: event.target.value })}
            />
          </label>
          <label className="field">
            <span className="label">Language (optional)</span>
            <input
              value={settings.language}
              placeholder="en, hi, pa"
              onChange={(event) => setSettings({ ...settings, language: event.target.value })}
            />
          </label>
        </div>
        <div className="field-row">
          <label className="field">
            <span className="label">ffmpeg path (optional)</span>
            <input
              value={settings.ffmpegPath}
              placeholder="bundled"
              onChange={(event) => setSettings({ ...settings, ffmpegPath: event.target.value })}
            />
          </label>
          <label className="field">
            <span className="label">ffprobe path (optional)</span>
            <input
              value={settings.ffprobePath}
              placeholder="bundled"
              onChange={(event) => setSettings({ ...settings, ffprobePath: event.target.value })}
            />
          </label>
        </div>
        <label className="checkbox-field">
          <input
            type="checkbox"
            checked={settings.autoAddToTimeline}
            onChange={(event) => setSettings({ ...settings, autoAddToTimeline: event.target.checked })}
          />
          <span>Add imported media to the timeline automatically</span>
        </label>

        <div className="option-group">
          <span className="label">Keyboard shortcuts</span>
          <p className="muted tiny">Click a shortcut, then press the keys you want. Esc cancels.</p>
          {(Object.keys(SHORTCUT_LABELS) as ShortcutAction[]).map((action) => (
            <div key={action} className="shortcut-edit">
              <span>{SHORTCUT_LABELS[action]}</span>
              <input
                readOnly
                className="shortcut-input"
                value={(settings.shortcuts ?? {})[action] ?? DEFAULT_SHORTCUTS[action]}
                onKeyDown={(event) => {
                  event.preventDefault();
                  if (event.key === 'Escape') {
                    (event.target as HTMLInputElement).blur();
                    return;
                  }
                  const spec = keySpec(event);
                  if (!spec) return;
                  setSettings({ ...settings, shortcuts: { ...(settings.shortcuts ?? {}), [action]: spec } });
                  (event.target as HTMLInputElement).blur();
                }}
              />
            </div>
          ))}
          <button
            className="btn small ghost"
            onClick={() => setSettings({ ...settings, shortcuts: { ...DEFAULT_SHORTCUTS } })}
          >
            Reset shortcuts
          </button>
        </div>
        <div className="modal-actions">
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" onClick={() => void save()} disabled={saving}>
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}

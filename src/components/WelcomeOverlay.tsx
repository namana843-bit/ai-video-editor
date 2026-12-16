import type { ReactElement } from 'react';
import { IconCaptions, IconImport, IconWand } from './Icons.tsx';

interface Props {
  onImport: () => void;
  onOpen: () => void;
}

export function WelcomeOverlay({ onImport, onOpen }: Props): ReactElement {
  return (
    <div className="welcome">
      <div className="welcome-card">
        <div className="welcome-icon"><IconImport size={26} /></div>
        <h2>Start editing</h2>
        <p className="muted">
          Import a clip and drop it on the timeline. CutEdit handles the slow parts: silence, filler
          words and captions.
        </p>
        <div className="welcome-actions">
          <button className="btn primary" onClick={onImport}><IconImport /> Import media</button>
          <button className="btn" onClick={onOpen}>Open project</button>
        </div>
        <ul className="welcome-tips">
          <li><IconWand size={14} /><span><strong>Auto-cut</strong> finds silence and filler words, then cuts them for you.</span></li>
          <li><IconCaptions size={14} /><span><strong>Captions</strong> come from the audio and can be burned into the export.</span></li>
          <li><IconImport size={14} /><span><strong>Export</strong> makes a clean H.264 MP4 at 1080p.</span></li>
        </ul>
      </div>
    </div>
  );
}

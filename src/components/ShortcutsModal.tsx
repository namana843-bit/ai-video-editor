import type { ReactElement } from 'react';
import { IconClose } from './Icons.tsx';

interface Props {
  onClose: () => void;
}

const GROUPS: { title: string; items: [string, string][] }[] = [
  {
    title: 'Playback',
    items: [
      ['Space', 'Play or pause'],
      ['Left / Right', 'Jump to the previous or next clip edge'],
      ['Home', 'Go to the start'],
    ],
  },
  {
    title: 'Editing',
    items: [
      ['S', 'Split at the playhead'],
      ['D', 'Duplicate the selected clip'],
      ['Delete', 'Delete the selected clip'],
      ['Ctrl + Z', 'Undo'],
      ['Ctrl + Shift + Z', 'Redo'],
    ],
  },
  {
    title: 'Project',
    items: [
      ['Ctrl + S', 'Save the project'],
      ['Ctrl + I', 'Import media'],
      ['?', 'Show this list'],
    ],
  },
  {
    title: 'Timeline',
    items: [
      ['Drag a clip', 'Move it in time'],
      ['Drag an edge', 'Trim the in or out point'],
      ['Scroll', 'Move along the timeline'],
      ['Zoom slider', 'Change the timeline scale'],
    ],
  },
];

export function ShortcutsModal({ onClose }: Props): ReactElement {
  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div className="modal shortcuts-modal" onClick={(event) => event.stopPropagation()} role="presentation">
        <div className="modal-head">
          <h2>Keyboard shortcuts</h2>
          <button className="btn icon ghost" onClick={onClose} title="Close"><IconClose /></button>
        </div>
        <div className="shortcut-groups">
          {GROUPS.map((group) => (
            <section key={group.title}>
              <h3>{group.title}</h3>
              {group.items.map(([keys, description]) => (
                <div key={keys} className="shortcut-row">
                  <kbd>{keys}</kbd>
                  <span>{description}</span>
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

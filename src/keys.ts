// Keyboard shortcuts as plain strings ("Ctrl+S", "S", "Space"), so a person can
// rebind them and the settings file stays readable.

export type ShortcutAction = 'play' | 'split' | 'duplicate' | 'delete' | 'import' | 'save';

export const SHORTCUT_LABELS: Record<ShortcutAction, string> = {
  play: 'Play / pause',
  split: 'Split at the playhead',
  duplicate: 'Duplicate the clip',
  delete: 'Delete the clip',
  import: 'Import media',
  save: 'Save the project',
};

export const DEFAULT_SHORTCUTS: Record<ShortcutAction, string> = {
  play: 'Space',
  split: 'S',
  duplicate: 'D',
  delete: 'Delete',
  import: 'Ctrl+I',
  save: 'Ctrl+S',
};

const NAMED: Record<string, string> = {
  ' ': 'Space',
  Spacebar: 'Space',
  Escape: 'Esc',
  Delete: 'Delete',
  Backspace: 'Backspace',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  Enter: 'Enter',
  Tab: 'Tab',
  Home: 'Home',
};

/** The canonical string for a key event, e.g. "Ctrl+Shift+Z". */
export function keySpec(event: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}): string {
  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) parts.push('Ctrl');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');
  const raw = event.key;
  let name = NAMED[raw] ?? raw;
  if (name.length === 1) name = name.toUpperCase();
  // Ctrl+Shift+S should not also match a plain "S".
  if (parts.length === 0 && name.length > 1 && name !== 'Delete' && name !== 'Backspace' && name !== 'Space') {
    return name;
  }
  return [...parts, name].join('+');
}

export function matchesShortcut(spec: string, shortcuts: Record<string, string>, action: ShortcutAction): boolean {
  return spec.toLowerCase() === (shortcuts[action] ?? DEFAULT_SHORTCUTS[action]).toLowerCase();
}

export function normalizeShortcuts(input: Partial<Record<ShortcutAction, string>> | undefined): Record<ShortcutAction, string> {
  return { ...DEFAULT_SHORTCUTS, ...(input ?? {}) };
}

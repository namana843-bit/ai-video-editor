// Project files: plain JSON with a .cutedit extension.

import { readFileSync, writeFileSync } from 'node:fs';
import { emptyTimeline } from '../core/defaults.ts';
import type { Timeline } from '../core/types.ts';

export const PROJECT_EXTENSION = 'cutedit';

export function serializeProject(timeline: Timeline): string {
  return JSON.stringify(timeline, null, 2);
}

export function deserializeProject(text: string): Timeline {
  const parsed = JSON.parse(text) as Partial<Timeline>;
  const base = emptyTimeline(parsed.name ?? 'Untitled project');
  const timeline: Timeline = {
    ...base,
    ...parsed,
    assets: parsed.assets ?? [],
    clips: parsed.clips ?? [],
    captions: parsed.captions ?? [],
    texts: parsed.texts ?? [],
    settings: { ...base.settings, ...(parsed.settings ?? {}) },
  };
  return timeline;
}

export function readProject(path: string): Timeline {
  return deserializeProject(readFileSync(path, 'utf8'));
}

export function writeProject(path: string, timeline: Timeline): void {
  writeFileSync(path, serializeProject(timeline), 'utf8');
}

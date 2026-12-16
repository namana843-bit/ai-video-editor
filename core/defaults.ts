import type { ProjectSettings, Timeline, Transform } from './types.ts';

export const DEFAULT_SETTINGS: ProjectSettings = {
  width: 1920,
  height: 1080,
  fps: 30,
  burnCaptions: true,
  captionFontSize: 44,
  captionColor: '#FFFFFF',
  captionOutline: true,
};

export function defaultTransform(width: number, height: number): Transform {
  return { x: 0, y: 0, width, height };
}

export function emptyTimeline(name = 'Untitled project'): Timeline {
  return {
    name,
    assets: [],
    clips: [],
    captions: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

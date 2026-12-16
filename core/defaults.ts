import type { ClipFilters, ProjectSettings, Timeline, Transform, Transition } from './types.ts';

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

export function neutralFilters(): ClipFilters {
  return { brightness: 0, contrast: 1, saturation: 1 };
}

export function noTransition(): Transition {
  return { type: 'none', duration: 0.5 };
}

export function isNeutralFilters(filters: ClipFilters): boolean {
  return (
    Math.abs(filters.brightness) < 1e-6 &&
    Math.abs(filters.contrast - 1) < 1e-6 &&
    Math.abs(filters.saturation - 1) < 1e-6
  );
}

export function emptyTimeline(name = 'Untitled project'): Timeline {
  return {
    name,
    assets: [],
    clips: [],
    captions: [],
    texts: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

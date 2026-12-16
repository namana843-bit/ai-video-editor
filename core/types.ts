// The data model of a CutEdit project. Everything here is plain JSON so a
// project can be saved to disk, diffed and unit tested without Electron.

export type MediaKind = 'video' | 'audio' | 'image';

export interface MediaAsset {
  id: string;
  /** Absolute path on the machine that imported it. */
  path: string;
  name: string;
  kind: MediaKind;
  /** Seconds. For images this is 0. */
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  /** Data URL or file:// URL of a generated thumbnail. */
  thumbnail?: string;
  /** Data URL of a drawn waveform, used on audio clips in the timeline. */
  waveform?: string;
}

export interface Transform {
  /** Position and size on the canvas, in output pixels. */
  x: number;
  y: number;
  width: number;
  height: number;
}

export type TransitionType = 'none' | 'crossfade' | 'slide' | 'dissolve';

export interface Transition {
  type: TransitionType;
  /** Overlap with the previous clip on the same track, in seconds. */
  duration: number;
}

/** Colour and light adjustments for one clip. Neutral is 0 / 1 / 1. */
export interface ClipFilters {
  brightness: number;
  contrast: number;
  saturation: number;
}

export interface Clip {
  id: string;
  assetId: string;
  /** 0 is the main picture track; 1 and up are overlay tracks. */
  track: number;
  /** Where the clip starts on the timeline, in seconds. */
  start: number;
  /** Source in point, in the asset's own seconds. */
  inPoint: number;
  /** Source out point, in the asset's own seconds. Always > inPoint. */
  outPoint: number;
  /** Playback rate. 1 is normal speed. */
  speed: number;
  /** Linear gain, 1 = the file's own level. */
  volume: number;
  muted: boolean;
  opacity: number;
  transform: Transform;
  filters: ClipFilters;
  /** Transition into this clip from the one before it on the same track. */
  transition: Transition;
  /** Audio only: dip this clip's level while the main track has sound (music ducking). */
  duck: boolean;
}

export type TextPosition = 'top' | 'middle' | 'bottom';

/** A title or caption-style text placed over the picture for a stretch of time. */
export interface TextOverlay {
  id: string;
  /** Timeline seconds. */
  start: number;
  end: number;
  text: string;
  position: TextPosition;
  /** Font size in output pixels. */
  fontSize: number;
  color: string;
  bold: boolean;
}

export interface Caption {
  id: string;
  /** Timeline seconds. */
  start: number;
  end: number;
  text: string;
}

export interface ProjectSettings {
  width: number;
  height: number;
  fps: number;
  /** Burn captions into the exported picture. */
  burnCaptions: boolean;
  captionFontSize: number;
  captionColor: string;
  captionOutline: boolean;
}

export interface Timeline {
  name: string;
  assets: MediaAsset[];
  clips: Clip[];
  captions: Caption[];
  texts: TextOverlay[];
  settings: ProjectSettings;
}

/** A source-time range of one asset that should be removed (silence, filler). */
export interface SourceCut {
  start: number;
  end: number;
  reason?: string;
}

/** A timeline-time range that should be removed. */
export interface TimelineCut {
  start: number;
  end: number;
  reason?: string;
}

export interface TranscriptWord {
  text: string;
  /** Source (asset) seconds. */
  start: number;
  end: number;
}

export interface TranscriptSegment {
  id: string;
  text: string;
  start: number;
  end: number;
  words: TranscriptWord[];
}

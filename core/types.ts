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
}

export interface Transform {
  /** Position and size on the canvas, in output pixels. */
  x: number;
  y: number;
  width: number;
  height: number;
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

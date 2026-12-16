// Automatic captions through any OpenAI-compatible transcription endpoint
// (OpenAI, Groq, a local server). Nothing is sent anywhere without a key.

import { readFile } from 'node:fs/promises';
import type { TranscriptWord } from '../core/types.ts';

export interface TranscriptionConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  language?: string;
}

interface VerboseResponse {
  text?: string;
  words?: { word: string; start: number; end: number }[];
  segments?: { text: string; start: number; end: number }[];
}

/** Spread a segment's words evenly when the API does not return word timings. */
function approximateWords(segment: { text: string; start: number; end: number }): TranscriptWord[] {
  const tokens = segment.text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const span = Math.max(0.05, segment.end - segment.start);
  const step = span / tokens.length;
  return tokens.map((text, index) => ({
    text,
    start: segment.start + index * step,
    end: segment.start + (index + 1) * step,
  }));
}

export async function transcribe(filePath: string, config: TranscriptionConfig): Promise<TranscriptWord[]> {
  if (!config.apiKey) {
    throw new Error('No speech-to-text API key. Add one in Settings, or import an SRT file instead.');
  }
  const bytes = await readFile(filePath);
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(bytes)], { type: 'audio/wav' }), 'audio.wav');
  form.append('model', config.model);
  form.append('response_format', 'verbose_json');
  form.append('timestamp_granularities[]', 'word');
  form.append('timestamp_granularities[]', 'segment');
  if (config.language) form.append('language', config.language);

  const base = config.baseUrl.replace(/\/$/, '');
  const response = await fetch(`${base}/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.apiKey}` },
    body: form,
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Transcription failed (${response.status}): ${detail.slice(0, 500)}`);
  }

  const data = (await response.json()) as VerboseResponse;
  if (data.words?.length) {
    return data.words.map((word) => ({
      text: word.word.trim(),
      start: word.start,
      end: word.end,
    }));
  }
  if (data.segments?.length) {
    return data.segments.flatMap(approximateWords);
  }
  if (data.text) {
    return approximateWords({ text: data.text, start: 0, end: 0 });
  }
  return [];
}

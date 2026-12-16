# CutEdit

An AI video editor for Windows. Import your clips, cut them on a timeline, let it remove
silence and filler words, generate captions, and export an MP4. Built with Electron, React,
TypeScript and ffmpeg.

![CutEdit editor](screenshots/editor.png)

## Download and run (Windows 10/11, 64-bit)

1. Download **CutEdit-0.7.0-win-x64.zip** from
   [Releases](https://github.com/namana843-bit/ai-video-editor/releases/latest).
2. Right-click the zip, **Extract All**.
3. Open the `CutEdit` folder and double-click **CutEdit.exe**.

Nothing to install: the zip already contains the app, Electron and ffmpeg. Keep the folder
together; `CutEdit.exe` needs the files next to it.

The build is not code-signed, so Windows SmartScreen shows "Windows protected your PC" the first
time. Click **More info**, then **Run anyway**.

Automatic captions need a speech-to-text key: open **Settings** in the app and paste an OpenAI or
Groq key. Everything else (cutting, auto-cut, export) works offline.

## What it does

**Editing**
- Import video, audio and images (mp4, mov, mkv, webm, avi, mp3, wav, m4a, flac, png, jpg, webp),
  by the Import button or by dropping files on the window. New imports can go straight to the
  timeline.
- Timeline with a main track plus overlay tracks. Trim, split, move, duplicate and delete clips.
- Per-clip speed (0.25x - 4x), volume, mute, opacity, and position/size on the canvas.
- Per-clip look: brightness, contrast and saturation, previewed live and baked into the export.
- Transitions between clips on the main track: crossfade, dissolve, and a whip-style slide.
- Text overlays: titles and hooks over the picture, with position, size and colour, burned into the
  export through libass.
- Music ducking: mark a clip on an overlay track and it steps back automatically while the main track
  has sound (an ffmpeg sidechain compressor).
- Waveforms drawn on audio clips in the timeline, aligned to the trim, so you can cut to the beat.
- Live preview of the timeline with the caption overlay, plus a playhead you can scrub.
- Undo and redo for every edit.

**Automatic captions**
- Generate a transcript from a clip's audio with any OpenAI-compatible speech-to-text API
  (OpenAI Whisper, Groq's Whisper, a local server). Word-level timings are used when the API
  returns them.
- Edit each cue in place, import SRT/VTT, export SRT.
- Burn captions into the exported video, or keep them as a separate file.

**Auto-cut**
- Silence detection runs locally with ffmpeg. Pick the noise threshold and the minimum pause,
  preview the cuts on the timeline, then apply them.
- Filler-word removal uses the transcript (English and common Hinglish fillers). Both cut the
  video, the audio and the captions together, and close the gaps.
- Nothing changes until you press **Apply cuts**.

**Text-based editing**
- Delete a line in the transcript panel and the matching stretch of video is cut out of the
  timeline. This is the fastest way to tighten a talking-head clip.

**Export**
- H.264 MP4 with AAC audio. Pick the resolution (720p / 1080p / 4K), the frame rate (24 / 30 / 60)
  and the quality before you export.
- Vertical 9:16 export for Shorts and Reels: the picture is cropped to fill the frame instead of
  being letterboxed, and overlays follow the crop.
- Overlay tracks are composited, gaps are filled with black, and captions are burned in a
  second pass so a caption problem can never lose the edit.

### Auto-cut

Pick a silence threshold, preview the cuts on the timeline, then apply them. Filler words come from
the transcript and cut the same way.

![Auto-cut](screenshots/autocut.png)

### Export

Choose the frame, resolution, frame rate and quality. Vertical 9:16 crops the picture to fill the
frame for Shorts and Reels.

![Export](screenshots/export.png)

### Settings

API key, tool paths, and the shortcut editor.

![Settings](screenshots/settings.png)

### Text and look

Titles over the picture, plus per-clip brightness, contrast and saturation.

![Text](screenshots/text.png)

![Look](screenshots/look.png)

## Requirements

- Windows 10 or 11 (64-bit). It also runs on macOS and Linux from source.
- [Node.js 22.18 or newer](https://nodejs.org/) to build and run it.
- No separate ffmpeg install: the bundled `ffmpeg-static` and `ffprobe-static` packages provide
  the binaries, and you can point at your own build in Settings.

## Run it

```bash
npm install
npm run dev
```

`npm run dev` bundles the UI, serves it on http://localhost:5173 and opens the Electron window.
Edit a file under `src/` or `core/` and reload.

## Build it yourself

On Windows:

```bash
npm install
npm run dist        # installer + portable exe in release/
```

- `CutEdit Setup 0.7.0.exe` - installer with a desktop shortcut.
- `CutEdit 0.7.0.exe` - single portable exe.

Just a folder you can zip and copy (what the download above is):

```bash
npm run dist:zip    # release/CutEdit-0.7.0-win.zip
```

`npm start` builds and runs the packaged entry point without making an installer.

## Turn on automatic captions

Captions need a speech-to-text API key. Open **Settings** in the app and paste a key, or copy
`.env.example` to `.env` and fill it in:

```
OPENAI_API_KEY=sk-...
OPENAI_BASE_URL=https://api.openai.com/v1
WHISPER_MODEL=whisper-1
```

Groq works too and is much cheaper for long clips:

```
OPENAI_API_KEY=gsk_...
OPENAI_BASE_URL=https://api.groq.com/openai/v1
WHISPER_MODEL=whisper-large-v3-turbo
```

Keys are stored in the app's user-data folder on your own machine. The only network call the app
makes is the audio you send for transcription. Silence detection, editing and export run locally.
Without a key you can still import an SRT file and edit it.

## Keyboard shortcuts

Every shortcut below can be rebound in Settings: click the field, press the keys you want.

| Key | Action |
| --- | --- |
| Space | Play / pause |
| S | Split at the playhead |
| Delete | Delete the selected clip |
| D | Duplicate the selected clip |
| Left / Right | Jump to the previous / next clip edge |
| Home | Go to the start |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Ctrl+S | Save the project |
| Ctrl+I | Import media |

## How it is built

```
core/                 the editing engine - no Electron, no React, unit tested
  types.ts            the project model (assets, clips, captions, settings)
  timeline.ts         add, split, trim, move, ripple delete, close gaps
  captions.ts         SRT/VTT parsing and writing, burn-in styling
  overlays.ts         captions and text overlays as one ASS document for libass
  transcript.ts       filler detection, cue building, transcript -> cuts
  silence.ts          silencedetect log parsing and cut generation
  ffmpegGraph.ts      timeline -> ffmpeg filter graph (export, caption pass)
electron/             the desktop layer
  main.ts             window and app lifecycle
  preload.ts          the only bridge the UI gets (no Node in the renderer)
  ipc.ts              every file, ffmpeg and API call the UI can make
  ffmpeg.ts           probing, thumbnails, silence, audio extraction, export
  whisper.ts          OpenAI-compatible transcription client
  settings.ts         API keys and tool paths in the user-data folder
  project.ts          .cutedit project files
src/                  the React UI (esbuild, no framework toolchain)
  store.ts            one small store: project, selection, playhead, undo history
  components/         TopBar, MediaBin, Preview, TimelineView, Inspector, AiPanel, Settings
scripts/              dev server, build, test runner
```

Two design choices worth knowing:

- **Edits are pure functions.** Every timeline change (`splitClip`, `rippleDeleteRange`, ...) is a
  plain function in `core/`, so the editing rules are tested without a window or a video file.
- **Export is one filter graph.** `buildExportCommand` turns a timeline into a single ffmpeg
  command: trim and scale each clip, concat them, mix overlay audio, then optionally burn the
  subtitles in a second pass.

## Tests

```bash
npm test        # 55 tests
npm run typecheck
```


The suite covers the timeline operations, caption parsing, transcript cuts, silence parsing, colour
filters, transitions, ASS text rendering, ducking and command building. Seven of the tests are end
to end: they generate footage with ffmpeg, export a cut timeline, burn captions and a title, fill a
gap, crossfade two clips, duck music under a voice, and check the result with ffprobe.

## Project files

A project is a JSON file with the `.cutedit` extension: the media list (paths, not copies), the
clips with their in/out points, the captions, and the canvas settings. Media is linked, never
copied, so keep the source files where they are.

## Limitations

- Windows is the packaging target; the app itself runs anywhere Electron does.
- Caption quality depends on the speech-to-text API you point it at. Without a key you can only
  import SRT.
- Transitions are a straight crossfade, dissolve or slide. No effects, colour grading (LUTs),
  keyframes or multi-camera sync yet.
- Preview is a live composite of the source files; press **Export MP4** for the exact rendered
  picture.
- One project, one canvas size. Changing the canvas after adding clips does not rescale existing
  clips automatically.
- The 9:16 export crops the centre of the frame. It does not track a face, so keep the subject
  roughly centred.

## Credits

Built by Naman Arora. The feature set was inspired by [OpenFilm](https://github.com/openfilm/openfilm)
(MIT), which is a much bigger, browser-rendered film format; CutEdit is an independent
implementation that edits real footage with ffmpeg. Thanks to the ffmpeg, Electron and React
projects.

## License

MIT. See [LICENSE](LICENSE).

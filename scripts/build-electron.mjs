// Bundles the Electron main process and the preload script with esbuild.
import { build } from 'esbuild';

const common = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  sourcemap: true,
  external: ['electron', 'ffmpeg-static', 'ffprobe-static'],
  logLevel: 'info',
};

await build({ ...common, entryPoints: ['electron/main.ts'], outfile: 'dist/main.cjs' });
await build({ ...common, entryPoints: ['electron/preload.ts'], outfile: 'dist/preload.cjs' });
console.log('electron bundle done');

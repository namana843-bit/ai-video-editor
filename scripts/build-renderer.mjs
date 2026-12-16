// Bundles the React UI into dist/renderer with esbuild (no framework toolchain).
import { build } from 'esbuild';
import { cpSync, mkdirSync } from 'node:fs';

mkdirSync('dist/renderer', { recursive: true });

await build({
  entryPoints: ['src/main.tsx'],
  bundle: true,
  outfile: 'dist/renderer/app.js',
  platform: 'browser',
  target: 'chrome120',
  format: 'iife',
  jsx: 'automatic',
  sourcemap: true,
  loader: { '.css': 'css', '.png': 'dataurl', '.svg': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'info',
});

cpSync('src/index.html', 'dist/renderer/index.html');
cpSync('src/styles.css', 'dist/renderer/styles.css');
console.log('renderer bundle done');

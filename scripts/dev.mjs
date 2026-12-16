// Dev mode: esbuild rebuilds the UI on change, a tiny static server serves it,
// and Electron loads that server so reloads are instant.
import { context } from 'esbuild';
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, cpSync } from 'node:fs';
import { extname, join } from 'node:path';
import { spawn } from 'node:child_process';
import electronPath from 'electron';

const OUT = 'dist/renderer';
mkdirSync(OUT, { recursive: true });
cpSync('src/index.html', join(OUT, 'index.html'));
cpSync('src/styles.css', join(OUT, 'styles.css'));

const ctx = await context({
  entryPoints: ['src/main.tsx'],
  bundle: true,
  outfile: join(OUT, 'app.js'),
  platform: 'browser',
  target: 'chrome120',
  format: 'iife',
  jsx: 'automatic',
  sourcemap: true,
  define: { 'process.env.NODE_ENV': '"development"' },
  logLevel: 'info',
});
await ctx.watch();

const common = {
  bundle: true, platform: 'node', target: 'node20', format: 'cjs', sourcemap: true,
  external: ['electron', 'ffmpeg-static', 'ffprobe-static'], logLevel: 'warning',
};
const { build } = await import('esbuild');
await build({ ...common, entryPoints: ['electron/main.ts'], outfile: 'dist/main.cjs' });
await build({ ...common, entryPoints: ['electron/preload.ts'], outfile: 'dist/preload.cjs' });

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.map': 'application/json' };
const server = createServer((req, res) => {
  const url = (req.url ?? '/').split('?')[0];
  const file = join(OUT, url === '/' ? 'index.html' : url);
  if (!existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(5173, resolve));
console.log('UI at http://localhost:5173');

const child = spawn(electronPath, ['.'], {
  stdio: 'inherit',
  env: { ...process.env, VITE_DEV_SERVER_URL: 'http://localhost:5173' },
});
child.on('close', async () => { server.close(); await ctx.dispose(); process.exit(0); });

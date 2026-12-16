import { chromium } from 'playwright-core';
const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const page = browser.contexts().flatMap((c) => c.pages())[0];
const result = await page.evaluate(async () => {
  const assets = await window.api.importMedia([
    '/tmp/build/cutedit/demo/intro.mp4',
    '/tmp/build/cutedit/demo/broll.mp4',
  ]);
  if (!assets.length) return { error: 'import returned nothing' };
  const [a, b] = assets;
  const timeline = {
    name: 'e2e',
    assets,
    clips: [
      { id: 'c1', assetId: a.id, track: 0, start: 0, inPoint: 0.5, outPoint: 3.5, speed: 1, volume: 1, muted: false, opacity: 1, transform: { x: 0, y: 0, width: 1280, height: 720 }, filters: { brightness: 0.05, contrast: 1.1, saturation: 1 }, transition: { type: 'none', duration: 0 }, duck: false },
      { id: 'c2', assetId: b.id, track: 0, start: 2.5, inPoint: 0, outPoint: 2.5, speed: 1, volume: 1, muted: false, opacity: 1, transform: { x: 0, y: 0, width: 1280, height: 720 }, filters: { brightness: 0, contrast: 1, saturation: 1 }, transition: { type: 'crossfade', duration: 1 }, duck: false },
    ],
    captions: [{ id: 'k1', start: 0.2, end: 2, text: 'Real app export' }],
    texts: [{ id: 't1', start: 0.2, end: 2, text: 'CUTEDIT', position: 'top', fontSize: 90, color: '#FFE066', bold: true }],
    settings: { width: 640, height: 360, fps: 30, burnCaptions: true, captionFontSize: 40, captionColor: '#FFFFFF', captionOutline: true },
  };
  const out = await window.api.exportTimeline({
    timeline,
    outputPath: '/tmp/real-export.mp4',
    burnCaptions: true,
    captionOptions: { fontSize: 40, color: '#FFFFFF', outline: true },
    width: 640,
    height: 360,
    fps: 30,
    crf: 23,
    preset: 'veryfast',
  });
  return { imported: assets.map((x) => ({ name: x.name, duration: x.duration, hasThumb: Boolean(x.thumbnail) })), out };
});
console.log(JSON.stringify(result).slice(0, 800));
await browser.close();

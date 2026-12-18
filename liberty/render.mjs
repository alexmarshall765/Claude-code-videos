#!/usr/bin/env node
/**
 * Offline renderer for LIBERTY — EPIC CUT.
 *
 * Drives index.html in headless Chromium and calls LIBERTY.renderAt(t) for
 * every frame. The picture is a pure function of time (never real time), so
 * frames can be rendered in any order, in parallel, and always come out the
 * same. Frames are piped straight into FFmpeg, or written as numbered PNGs.
 *
 *   node render.mjs                              # -> out/liberty.mp4 (1080p30, picture only)
 *   node render.mjs --audio out/score.wav        # with the soundtrack (AAC 320k)
 *   node render.mjs --workers 4                  # render frames in 4 parallel pages
 *   node render.mjs --fps 60                     # 60 fps master
 *   node render.mjs --frames                     # PNG sequence in out/frames/ instead of MP4
 *   node render.mjs --start 78.75 --end 90       # a slice (here: Apollo); audio is offset to match
 *   node render.mjs --stills 3.75,46.9,82.5      # single PNG stills for review
 *   node render.mjs --scale 2                    # 3840×2160 (4K UHD) master
 *
 * Requires: Node 18+, Playwright (`npm i playwright`, or a preinstalled one), ffmpeg on PATH.
 * Set CHROMIUM_PATH to use a specific Chromium/Chrome binary.
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
// createRequire also resolves a globally installed Playwright (NODE_PATH).
const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const flag = name => args.includes(`--${name}`);

const fps = Number(opt('fps', 30));
const outDir = resolve(opt('out', join(here, 'out')));
const audio = opt('audio', null);
const stills = opt('stills', null);
const crf = opt('crf', '14');
const scale = Number(opt('scale', 1));
const workers = Math.max(1, Number(opt('workers', Math.min(4, cpus().length))));
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--force-color-profile=srgb', '--disable-gpu-vsync'],
});
const url = pathToFileURL(join(here, 'index.html')).href + `?render&scale=${scale}`;
let errors = 0;

/** One page per worker, each in its own context (its own renderer process). */
async function openPage(k) {
  const ctx = await browser.newContext({ viewport: { width: 1920 * scale, height: 1080 * scale }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', e => { errors++; console.error(`[page ${k} error]`, e.message); });
  await page.goto(url);
  await page.waitForFunction(() => window.LIBERTY);
  await page.evaluate(() => window.LIBERTY.ready);
  return page;
}
const pages = await Promise.all(Array.from({ length: stills ? 1 : workers }, (_, k) => openPage(k)));
const DURATION = await pages[0].evaluate(() => window.LIBERTY.DURATION);

/** Render time t on a page and return PNG bytes. */
async function frame(page, t) {
  const b64 = await page.evaluate(t => {
    window.LIBERTY.renderAt(t);
    return document.getElementById('c').toDataURL('image/png').slice(22);
  }, t);
  return Buffer.from(b64, 'base64');
}

/** Render frames [0, total) across all pages; `sink(i, png)` sees them in order. */
async function renderAll(total, time, sink) {
  for (let i = 0; i < total; i += pages.length) {
    const batch = await Promise.all(pages.map((p, k) => (i + k < total ? frame(p, time(i + k)) : null)));
    for (let k = 0; k < batch.length && i + k < total; k++) await sink(i + k, batch[k]);
  }
}

if (stills) {
  for (const s of stills.split(',').map(Number)) {
    const f = join(outDir, `still_${String(s).replace('.', '_')}s.png`);
    writeFileSync(f, await frame(pages[0], s));
    console.log('wrote', f);
  }
  await browser.close();
  process.exit(errors ? 1 : 0);
}

const start = Number(opt('start', 0));
const end = Math.min(Number(opt('end', DURATION)), DURATION);
const total = Math.round((end - start) * fps);
const t0 = Date.now();
const progress = i => {
  if (i % fps) return;
  const el = (Date.now() - t0) / 1000, eta = (el / (i + 1)) * (total - i);
  process.stdout.write(`\r  frame ${i}/${total}  ${(100 * i / total).toFixed(1)}%  eta ${eta.toFixed(0)}s   `);
};
const time = i => start + i / fps;

if (flag('frames')) {
  const dir = join(outDir, 'frames');
  mkdirSync(dir, { recursive: true });
  await renderAll(total, time, async (i, png) => {
    writeFileSync(join(dir, `f_${String(i).padStart(5, '0')}.png`), png);
    progress(i);
  });
  console.log(`\nPNG sequence in ${dir}`);
} else {
  const mp4 = join(outDir, opt('name', 'liberty.mp4'));
  const len = end - start;
  const ff = [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-',
  ];
  // The score is cut to the picture: seek it to the slice start.
  if (audio) ff.push('-ss', String(start), '-i', resolve(audio));
  ff.push('-c:v', 'libx264', '-preset', 'slow', '-crf', crf, '-pix_fmt', 'yuv420p',
    '-tune', 'animation', '-movflags', '+faststart', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709');
  if (audio) {
    // Short safety fades; the score already ends with its own fade under the picture's 1.4 s fade-out.
    ff.push('-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '320k', '-ar', '48000',
      '-af', `afade=t=in:d=0.02,afade=t=out:st=${Math.max(0, len - 1.5).toFixed(3)}:d=1.5`, '-t', String(len));
  }
  ff.push(mp4);
  const proc = spawn('ffmpeg', ff, { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((ok, fail) => proc.on('close', c => (c ? fail(new Error(`ffmpeg exited ${c}`)) : ok())));
  await renderAll(total, time, async (i, png) => {
    if (!proc.stdin.write(png)) await new Promise(r => proc.stdin.once('drain', r));
    progress(i);
  });
  proc.stdin.end();
  await done;
  console.log(`\nwrote ${mp4}  (${total} frames, ${workers} workers, ${((Date.now() - t0) / 1000).toFixed(0)} s, ${errors} page errors)`);
}
await browser.close();
process.exit(errors ? 1 : 0);

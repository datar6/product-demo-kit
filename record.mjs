// Record a demo flow in the BACKGROUND: invisible browser, frames captured by Chrome itself (CDP screencast).
// Your screen, mouse and keyboard stay free. Flows define setup/run/narration; writes <out>.timeline.json for montage.mjs.
// usage: node record.mjs <flow.mjs> <out.mp4> [--narration narration.json] [--mobile] [--size 1920x1080] [--scale 1] [--fps 60] [--gpu auto|none]
// --mobile: a phone (iPhone 15 Pro screen, 393x852 at 3x, touch input, mobile user agent); --size/--scale still override.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { dirname, resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Human } from './lib/human.mjs';
import { FFMPEG } from './lib/ffmpeg.mjs';


const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const [flowPath, out] = process.argv.slice(2);
if (!flowPath || !out) { console.error('usage: node record.mjs <flow.mjs> <out.mp4> [--narration file]'); process.exit(1); }
const MOBILE = process.argv.includes('--mobile');
const [W, H] = arg('--size', MOBILE ? '393x852' : '1920x1080').split('x').map(Number);
const SCALE = Number(arg('--scale', MOBILE ? '3' : '1')), FPS = Number(arg('--fps', '60'));
const narr = arg('--narration') ? JSON.parse(readFileSync(arg('--narration'), 'utf8')) : {};
const GAP = 0.35;
// project = the flow's folder: flows/<project>/{.env, project.json}
try { process.loadEnvFile(join(dirname(resolve(flowPath)), '.env')); } catch {}
let project = {}; try { project = JSON.parse(readFileSync(join(dirname(resolve(flowPath)), 'project.json'), 'utf8')); } catch {}
const flow = await import(pathToFileURL(resolve(flowPath)).href);
const outAbs = resolve(out); mkdirSync(dirname(outAbs), { recursive: true });
const frameDir = outAbs.replace(/\.mp4$/, '.frames'); rmSync(frameDir, { recursive: true, force: true }); mkdirSync(frameDir);

// GPU rendering keeps the recording smooth (software rendering froze 12% of moving frames on Linux).
const GPU = arg('--gpu', 'auto');  // auto: the OS's GPU backend; none: software rendering
const ANGLE = { linux: 'gl-egl', darwin: 'metal', win32: 'd3d11' }[process.platform];
const browser = await chromium.launch({ headless: true, channel: 'chromium',   // new headless = full Chrome renderer
  args: GPU === 'auto' && ANGLE ? ['--enable-gpu', '--use-gl=angle', `--use-angle=${ANGLE}`, '--ignore-gpu-blocklist'] : [] });
const { devices } = await import('playwright');
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE,
  ...(MOBILE ? { isMobile: true, hasTouch: true, userAgent: devices['iPhone 15 Pro'].userAgent } : {}),
  baseURL: process.env.DEMO_BASE_URL ?? flow.baseURL ?? project.baseURL ?? 'http://localhost:3000' });
const page = await context.newPage();
const h = new Human(page, { touch: MOBILE }); h.pos = { x: W / 2, y: H / 2 };
await h.install();
const moves = []; const _mv = h.moveTo.bind(h);
h.moveTo = async (x, y) => { const a = Date.now() / 1000; await _mv(x, y); moves.push([a, Date.now() / 1000]); };
await flow.setup?.(page, h);
if (!MOBILE) await page.mouse.move(h.pos.x, h.pos.y);
await new Promise((r) => setTimeout(r, 500));

// screencast: Chrome pushes a frame whenever the page repaints (with its own timestamp)
const cdp = await context.newCDPSession(page);
const frames = [];
cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
  const f = join(frameDir, `${String(frames.length).padStart(6, '0')}.jpg`);
  writeFile(f, Buffer.from(data, 'base64')).catch(() => {}); frames.push({ f, t: metadata.timestamp });
  cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: W * SCALE, maxHeight: H * SCALE, everyNthFrame: 1 });
await new Promise((r) => setTimeout(r, 300));
const t0 = Date.now() / 1000;
// Chrome only sends frames on repaint: a still page sends nothing. Seed the video with a screenshot at t0.
{ const f = join(frameDir, 'start.jpg'); writeFileSync(f, await page.screenshot({ type: 'jpeg', quality: 92 })); frames.unshift({ f, t: t0 }); }
const marks = []; let busyUntil = 0;
const now = () => Date.now() / 1000 - t0;
const mark = async (label) => {
  if (now() < busyUntil) await new Promise((r) => setTimeout(r, (busyUntil - now()) * 1000));
  const t = now(); marks.push({ t, label }); if (narr[label]) busyUntil = t + narr[label].dur + GAP;
  console.log(`[${t.toFixed(1)}s] ${label}`);
};
let failed;
try { await flow.run(page, h, mark); } catch (e) { failed = e; }
await mark('end');
await new Promise((r) => setTimeout(r, 1000));
await cdp.send('Page.stopScreencast');
await browser.close();

// frames -> constant-fps video, each frame held until the next one (ffmpeg concat with durations)
const fr = frames.filter((x) => x.t >= t0).sort((a, b) => a.t - b.t);
const end = t0 + now();
await new Promise((r) => setTimeout(r, 300));   // let pending frame writes finish
// snap each frame to its nearest 1/FPS slot (Chrome's timestamps jitter around 16.7 ms; resampling the raw
// times to a fixed grid duplicates one frame and drops the next = visible 30 fps judder). Later frame wins a slot.
const slot = new Map();
for (const x of fr) slot.set(Math.round((x.t - t0) * FPS), x);   // slots counted from t0, so marks line up
const slots = [...slot.keys()].sort((a, b) => a - b);
const lastSlot = Math.round((end - t0) * FPS);
// one numbered image per 1/FPS slot (held frames are hard links: no copies, and no admin rights needed on Windows)
// -> exact constant frame rate, no resampling
const seq = join(frameDir, 'seq'); mkdirSync(seq);
const { linkSync, copyFileSync } = await import('node:fs');
const place = (src, dst) => { try { linkSync(src, dst); } catch { copyFileSync(src, dst); } };
let cur = slot.get(slots[0]).f, si = 0;
for (let k = 0; k <= lastSlot; k++) {
  if (si < slots.length && slots[si] === k) { cur = slot.get(k).f; si++; }
  place(cur, join(seq, `${String(k).padStart(6, '0')}.jpg`));
}
execFileSync(FFMPEG, ['-v', 'error', '-y', '-framerate', String(FPS), '-i', join(seq, '%06d.jpg'),
  '-vf', 'crop=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', outAbs]);
const shift = 0;   // video time 0 = t0
writeFileSync(outAbs.replace(/\.mp4$/, '.timeline.json'), JSON.stringify(marks.map((m) => ({ ...m, t: m.t - shift })), null, 1));
const iv = fr.slice(1).map((x, i) => x.t - fr[i].t).sort((a, b) => a - b);
console.log(`frames ${fr.length} over ${(end - fr[0].t).toFixed(1)}s = ${(fr.length / (end - fr[0].t)).toFixed(1)} fps avg; frame gap median ${(iv[iv.length >> 1] * 1000).toFixed(0)} ms, 95th pct ${(iv[Math.floor(iv.length * .95)] * 1000).toFixed(0)} ms, max ${(iv.at(-1) * 1000).toFixed(0)} ms`);
if (process.env.DEBUG_FRAMES) writeFileSync(process.env.DEBUG_FRAMES, JSON.stringify({ frames: fr.map((x) => x.t), moves }));
rmSync(frameDir, { recursive: true, force: true });
if (failed) { console.error('flow failed:', failed.message); process.exit(1); }
console.log('wrote', outAbs);

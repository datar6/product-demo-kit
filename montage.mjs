// Combine a recording with its narration: each line starts at its step's mark.
// usage: node montage.mjs <video.mp4> <narration.json> <final.mp4> [--width N]   (default 1920 wide, or 1080 for portrait)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { FFMPEG, FFPROBE } from './lib/ffmpeg.mjs';
const [video, narrPath, out] = process.argv.slice(2);
const [vw, vh] = execFileSync(FFPROBE, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', video], { encoding: 'utf8' }).trim().split(',').map(Number);
const wi = process.argv.indexOf('--width'); const W = wi > 0 ? Number(process.argv[wi + 1]) : (vh > vw ? 1080 : 1920);
const narr = JSON.parse(readFileSync(narrPath, 'utf8'));
const marks = JSON.parse(readFileSync(video.replace(/\.mp4$/, '.timeline.json'), 'utf8'));
const dur = Number(execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video], { encoding: 'utf8' }));
const clips = marks.filter((m) => narr[m.label]).map((m) => ({ ...narr[m.label], t: Math.max(0, m.t) }));
const inputs = ['-i', video, ...clips.flatMap((c) => ['-i', c.file])];
const delayed = clips.map((c, i) => `[${i + 1}:a]aresample=48000,adelay=${Math.round(c.t * 1000)}:all=1[a${i}]`);
const filter = [
  `[0:v]scale=${W}:-2:flags=lanczos,fade=t=in:d=0.4,fade=t=out:st=${(dur - 0.6).toFixed(2)}:d=0.6,format=yuv420p[v]`,
  ...delayed,
  `${clips.map((_, i) => `[a${i}]`).join('')}amix=inputs=${clips.length}:normalize=0,apad,atrim=0:${dur.toFixed(3)},loudnorm=I=-16:TP=-1.5[a]`,
].join(';');
execFileSync(FFMPEG, ['-v', 'error', '-y', ...inputs, '-filter_complex', filter, '-map', '[v]', '-map', '[a]',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-r', '60', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out], { stdio: 'inherit' });
for (const c of clips) console.log(`${c.t.toFixed(1)}s  ${c.text}`);
console.log('wrote', out);

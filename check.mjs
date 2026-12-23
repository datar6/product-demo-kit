// Check a finished video: share of frozen frames during motion (under 5% looks smooth) and a contact sheet to look at.
// usage: node check.mjs <video.mp4> [sheet.png] [n_frames=8]
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { FFMPEG, FFPROBE } from './lib/ffmpeg.mjs';
import { PY, ROOT, needPython } from './lib/python.mjs';
needPython();
execFileSync(PY, ['-I', join(ROOT, 'voice', 'check.py'), ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, FFMPEG_PATH: FFMPEG, FFPROBE_PATH: FFPROBE } });

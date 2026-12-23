// ffmpeg and ffprobe binaries for this OS (bundled npm packages), or your own via FFMPEG_PATH / FFPROBE_PATH.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
export const FFMPEG = process.env.FFMPEG_PATH || require('ffmpeg-static');
export const FFPROBE = process.env.FFPROBE_PATH || require('ffprobe-static').path;

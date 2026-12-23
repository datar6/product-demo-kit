# Check a demo video: smoothness (frozen frames during motion) and a contact sheet to look at.
# usage: node check.mjs <video.mp4> [sheet.png] [n_frames=8]   (runs this with the voice environment's Python)
import os, subprocess, sys, numpy as np
FFMPEG = os.environ['FFMPEG_PATH']; FFPROBE = os.environ['FFPROBE_PATH']
p = sys.argv[1]; sheet = sys.argv[2] if len(sys.argv) > 2 else None; n = int(sys.argv[3]) if len(sys.argv) > 3 else 8
w0, h0 = map(int, subprocess.run([FFPROBE, '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', p],
                                 capture_output=True, text=True).stdout.strip().split(','))
w = 270; h = round(h0 * w / w0 / 2) * 2
raw = subprocess.run([FFMPEG, '-v', 'error', '-i', p, '-vf', f'scale={w}:{h},format=gray', '-f', 'rawvideo', '-'], capture_output=True).stdout
F = np.frombuffer(raw, np.uint8).reshape(-1, h, w).astype(np.int16)
d = np.abs(np.diff(F, axis=0)).mean((1, 2)); mv = d > 0.6
fz = sum(1 for i in range(1, len(d) - 1) if not mv[i] and mv[i - 1] and mv[i + 1])
print(f'{w0}x{h0}, {len(F)} frames ({len(F)/60:.1f}s at 60 fps), {mv.sum()} with motion, '
      f'frozen frames inside motion: {fz} ({fz / max(mv.sum(), 1) * 100:.1f}%; under 5% looks smooth)')
if sheet:
    idx = np.linspace(0, len(F) - 1, n + 2)[1:-1].astype(int)
    sel = '+'.join(f'eq(n\\,{i})' for i in idx)
    tw = 360 if h0 > w0 else 640
    subprocess.run([FFMPEG, '-v', 'error', '-y', '-i', p, '-vf', f"select='{sel}',scale={tw}:-2,tile={n}x1", '-frames:v', '1', sheet], check=True)
    print('contact sheet:', sheet, '(frames at', ', '.join(f'{i/60:.1f}s' for i in idx) + ')')

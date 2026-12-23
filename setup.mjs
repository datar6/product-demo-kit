// One-time setup, the same on Linux, macOS and Windows:  node setup.mjs [--no-skill] [--no-models]
// 1. npm packages (Playwright, bundled ffmpeg)   2. Chromium   3. the voice environment (uv)
// 4. downloads the voice and Whisper models with a test line   5. links the Claude Code skill
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, symlinkSync, lstatSync, rmSync, readlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = dirname(fileURLToPath(import.meta.url));
const win = process.platform === 'win32';
const flag = (f) => process.argv.includes(f);
const step = (s) => console.log(`\n== ${s}`);
const sh = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit', cwd: ROOT, shell: win, ...opts });
  if (r.status !== 0) { console.error(`\nFailed: ${cmd} ${args.join(' ')}`); process.exit(r.status ?? 1); }
};

const [maj, min] = process.versions.node.split('.').map(Number);
if (maj < 20 || (maj === 20 && min < 12)) { console.error(`Node 20.12 or newer is needed (you have ${process.versions.node}).`); process.exit(1); }

step('npm packages');
sh('npm', ['install', '--no-fund', '--no-audit']);
const require = createRequire(import.meta.url);
if (!existsSync(require('ffmpeg-static'))) sh(process.execPath, [join('node_modules', 'ffmpeg-static', 'install.js')]);

step('Chromium for Playwright');
sh('npx', ['playwright', 'install', 'chromium']);

step('Voice environment (Python 3.12 + Chatterbox, via uv)');
if (spawnSync('uv', ['--version'], { shell: win }).status !== 0) {
  console.error(`uv is not installed. Install it, open a new terminal, and run setup again:
  ${win ? 'powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"' : 'curl -LsSf https://astral.sh/uv/install.sh | sh'}`);
  process.exit(1);
}
sh('uv', ['sync', '--frozen'], { cwd: join(ROOT, 'voice') });

if (!flag('--no-models')) {
  step('Voice and Whisper models (first run downloads about 4 GB)');
  mkdirSync(join(ROOT, 'out'), { recursive: true });
  const py = join(ROOT, 'voice', '.venv', win ? 'Scripts/python.exe' : 'bin/python');
  sh(py, ['-I', join(ROOT, 'voice', 'speak.py'), 'The demo kit is ready.', '-o', join(ROOT, 'out', 'setup-check.wav'), '--takes', '1'], { shell: false });
  console.log(`Listen: ${join(ROOT, 'out', 'setup-check.wav')}`);
}

if (!flag('--no-skill')) {
  step('Claude Code skill');
  const dst = join(homedir(), '.claude', 'skills', 'product-demo');
  mkdirSync(dirname(dst), { recursive: true });
  let current = null; try { current = lstatSync(dst).isSymbolicLink() ? readlinkSync(dst) : 'not-a-link'; } catch {}
  if (current === 'not-a-link') console.log(`${dst} exists and is not a link; left alone.`);
  else {
    if (current) rmSync(dst);
    symlinkSync(join(ROOT, 'skill'), dst, win ? 'junction' : 'dir');   // a junction needs no admin rights on Windows
    console.log(`Linked ${dst} -> ${join(ROOT, 'skill')}`);
  }
}
console.log('\nDone. Try it:  node examples/site/serve.mjs   then, in another terminal:  node demo.mjs flows/example/sign-in.mjs');

// Checks everything the kit needs and installs what is missing. Safe to rerun: present pieces are only checked.
// Usually started by install.sh / install.cmd (which first make sure Node and uv exist).
//   node setup.mjs [--check] [--no-skill] [--no-models] [--force]
//   --check      report only, change nothing (exit code 1 if something required is missing)
//   --no-skill   don't link the Claude Code skill      --no-models  don't download the voice models
//   --force      redo the voice test line even if it was made before
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, symlinkSync, lstatSync, rmSync, readlinkSync, realpathSync, statfsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = dirname(fileURLToPath(import.meta.url));
const win = process.platform === 'win32';
const flag = (f) => process.argv.includes(f);
const CHECK = flag('--check');
const require = createRequire(import.meta.url);
const PY = join(ROOT, 'voice', '.venv', win ? 'Scripts/python.exe' : 'bin/python');
const SKILL = join(homedir(), '.claude', 'skills', 'product-demo');

// run a command; quiet = capture output instead of showing it
const run = (cmd, args, { quiet = false, cwd = ROOT, shell = win } = {}) => {
  const r = spawnSync(cmd, args, { cwd, shell, encoding: 'utf8', stdio: quiet ? 'pipe' : 'inherit', maxBuffer: 1 << 26 });
  return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim(), stdout: (r.stdout ?? '').trim() };
};
const has = (cmd) => run(cmd, ['--version'], { quiet: true }).ok;
const pyRun = (code) => run(PY, ['-c', code], { quiet: true, shell: false });
const VOICE = join(ROOT, 'voice');

// Each check: test() -> { ok, info }; fix() runs when not ok (unless --check). required: false = warning only.
const checks = [
  {
    name: 'Node.js 20.12+',
    test: () => { const [a, b] = process.versions.node.split('.').map(Number); return { ok: a > 20 || (a === 20 && b >= 12), info: process.versions.node }; },
    hint: 'Run install.sh (macOS/Linux) or install.cmd (Windows): they install Node.',
  },
  {
    name: 'Free disk space',
    required: false,
    test: () => {
      const s = statfsSync(ROOT), free = (s.bavail * s.bsize) / 2 ** 30, need = existsSync(PY) ? 2 : 15;
      return { ok: free >= need, info: `${free.toFixed(0)} GB free (about ${need} GB needed)` };
    },
  },
  {
    name: 'npm packages (Playwright, ffmpeg)',
    test: () => {
      try {
        const ff = require('ffmpeg-static'), fp = require('ffprobe-static').path;
        require.resolve('playwright');
        const v = run(ff, ['-version'], { quiet: true, shell: false }), p = run(fp, ['-version'], { quiet: true, shell: false });
        return { ok: v.ok && p.ok, info: v.ok ? v.out.split('\n')[0].slice(0, 40) : 'ffmpeg does not run' };
      } catch { return { ok: false, info: 'not installed' }; }
    },
    fix: () => {
      run('npm', ['install', '--no-fund', '--no-audit']);
      try { if (!existsSync(require('ffmpeg-static'))) run(process.execPath, [join('node_modules', 'ffmpeg-static', 'install.js')], { shell: false }); } catch {}
    },
  },
  {
    name: 'Chromium for Playwright',
    test: async () => {
      try { const { chromium } = await import('playwright'); const p = chromium.executablePath(); return { ok: existsSync(p), info: existsSync(p) ? 'installed' : 'not installed' }; }
      catch { return { ok: false, info: 'Playwright missing' }; }
    },
    fix: () => run('npx', ['playwright', 'install', 'chromium']),
  },
  {
    name: 'Chromium starts',
    test: async () => {
      try {
        const { chromium } = await import('playwright');
        const b = await chromium.launch({ headless: true, channel: 'chromium' }); await b.close();
        return { ok: true, info: 'ok' };
      } catch (e) { return { ok: false, info: String(e.message).split('\n').find((l) => /lib|error/i.test(l))?.slice(0, 100) ?? 'fails to start' }; }
    },
    // Linux only: system libraries. Playwright installs them on Debian/Ubuntu (asks for your password).
    fix: () => { if (process.platform === 'linux' && has('apt-get')) run('npx', ['playwright', 'install-deps', 'chromium']); },
    hint: 'On Linux, install the libraries Chromium reports as missing with your package manager.',
  },
  {
    name: 'uv (Python manager)',
    test: () => { const r = run('uv', ['--version'], { quiet: true }); return { ok: r.ok, info: r.ok ? r.out : 'not installed' }; },
    fix: () => {
      if (win) run('powershell', ['-NoProfile', '-ExecutionPolicy', 'ByPass', '-c', 'irm https://astral.sh/uv/install.ps1 | iex']);
      else run('sh', ['-c', 'curl -LsSf https://astral.sh/uv/install.sh | sh'], { shell: false });
      process.env.PATH = `${join(homedir(), '.local', 'bin')}${win ? ';' : ':'}${process.env.PATH}`;
    },
  },
  {
    name: 'Voice environment (Python 3.12, Chatterbox, Whisper)',
    test: () => {
      if (!existsSync(PY)) return { ok: false, info: 'not created' };
      const r = pyRun('import perth, chatterbox, faster_whisper; assert perth.PerthImplicitWatermarker; import torch; print(torch.__version__)');
      return { ok: r.ok, info: r.ok ? `torch ${r.stdout.split('\n').pop()}` : 'incomplete' };
    },
    fix: () => run('uv', ['sync', '--frozen'], { cwd: VOICE }),
  },
  {
    name: 'Voice hardware',
    required: false,
    test: () => {
      if (!existsSync(PY)) return { ok: false, info: 'voice environment missing' };
      const r = pyRun(`import sys; sys.path.insert(0, r'${VOICE}'); import speak, torch; d = speak.device(); print(d, torch.cuda.get_device_name(0) if d == 'cuda' else '')`);
      const dev = r.stdout.split('\n').pop().trim();
      if (dev.startsWith('cuda')) return { ok: true, info: `NVIDIA: ${dev.slice(5)}` };
      if (dev.startsWith('mps')) return { ok: true, info: 'Apple GPU (MPS)' };
      return { ok: false, info: has('nvidia-smi') ? 'NVIDIA card found but CUDA unavailable: update the driver (CUDA 12.8 support, version 570 or newer)'
        : 'no supported GPU: the voice runs on the CPU (works, much slower)' };
    },
  },
  {
    name: 'Voice and Whisper models',
    test: () => {
      if (flag('--no-models')) return { ok: true, info: 'skipped (--no-models)' };
      if (!existsSync(PY)) return { ok: false, info: 'voice environment missing' };
      const r = pyRun([
        `import sys, os; sys.path.insert(0, r'${VOICE}'); import speak`,
        'from huggingface_hub import try_to_load_from_cache as c',
        "w = os.environ.get('WHISPER_MODEL', 'large-v3' if speak.device() == 'cuda' else 'small.en')",
        "ok = all(isinstance(c(r, f), str) for r, f in [('ResembleAI/chatterbox', 't3_cfg.safetensors'), ('ResembleAI/chatterbox', 's3gen.safetensors'), ('Systran/faster-whisper-' + w, 'model.bin')])",
        "print('ok' if ok else 'missing', w)",
      ].join('\n'));
      const out = r.stdout.split('\n').pop() ?? '';
      const tested = existsSync(join(ROOT, 'out', 'setup-check.wav'));
      return { ok: out.startsWith('ok') && tested && !flag('--force'),
        info: out.startsWith('ok') ? (tested ? `downloaded and tested (Whisper ${out.split(' ')[1]})` : 'downloaded, not tested yet') : 'not downloaded (about 4 GB)' };
    },
    fix: () => {
      mkdirSync(join(ROOT, 'out'), { recursive: true });
      const wav = join(ROOT, 'out', 'setup-check.wav');
      console.log('   generating a test line (downloads the models the first time)...');
      const r = run(PY, ['-I', join(VOICE, 'speak.py'), 'The demo kit is ready.', '-o', wav, '--takes', '1'], { quiet: true, shell: false });
      if (r.ok && r.stdout.split('\n').pop().includes('"ok": true')) console.log(`   test line OK: ${wav}`);
      else { console.log(r.out.split('\n').slice(-15).join('\n')); rmSync(wav, { force: true }); }
      if (flag('--force')) process.argv = process.argv.filter((a) => a !== '--force');   // let the re-test pass
    },
  },
  {
    name: 'git (lets the skill find which project you are in)',
    required: false,
    test: () => { const r = run('git', ['--version'], { quiet: true }); return { ok: r.ok, info: r.ok ? r.out : 'not installed' }; },
    hint: process.platform === 'darwin' ? 'Install with: xcode-select --install' : 'Install git from https://git-scm.com',
  },
  {
    name: 'Claude Code (runs the product-demo skill)',
    required: false,
    test: () => { const r = run('claude', ['--version'], { quiet: true }); return { ok: r.ok, info: r.ok ? r.out.split('\n')[0] : 'not installed' }; },
    hint: 'Optional: without it, run the kit directly (node demo.mjs ...). To use the skill, install Claude Code: https://docs.claude.com/en/docs/claude-code',
  },
  {
    name: 'Claude Code skill link',
    required: false,
    test: () => {
      if (flag('--no-skill')) return { ok: true, info: 'skipped (--no-skill)' };
      try {
        if (!lstatSync(SKILL).isSymbolicLink()) return { ok: true, info: `${SKILL} is a folder of your own; left alone` };
        const target = resolve(dirname(SKILL), readlinkSync(SKILL));
        return { ok: realpathSync(target) === realpathSync(join(ROOT, 'skill')), info: `${SKILL} -> ${target}` };
      } catch { return { ok: false, info: 'not linked' }; }
    },
    fix: () => {
      mkdirSync(dirname(SKILL), { recursive: true });
      try { if (lstatSync(SKILL).isSymbolicLink()) rmSync(SKILL); } catch {}
      symlinkSync(join(ROOT, 'skill'), SKILL, win ? 'junction' : 'dir');   // a junction needs no admin rights on Windows
    },
  },
];

const results = [];
for (const c of checks) {
  console.log(`\n== ${c.name}`);
  let r = await c.test();
  let state = r.ok ? 'ok' : 'missing';
  if (!r.ok && !CHECK && c.fix) {
    console.log(`   ${r.info} -> installing`);
    await c.fix();
    r = await c.test();
    state = r.ok ? 'installed' : 'missing';
  }
  console.log(`   ${state === 'missing' ? (c.required === false ? 'warning' : 'MISSING') : state}: ${r.info}`);
  if (state === 'missing' && c.hint) console.log(`   ${c.hint}`);
  results.push({ name: c.name, state, required: c.required !== false });
}

console.log('\n== Summary');
for (const r of results) console.log(`   ${(r.state === 'missing' ? (r.required ? 'MISSING' : 'warning') : r.state).padEnd(9)}  ${r.name}`);
const failed = results.filter((r) => r.state === 'missing' && r.required);
if (failed.length) {
  console.log(`\n${failed.length} required item(s) missing.${CHECK ? ' Run without --check to install them.' : ' See the messages above.'}`);
  process.exit(1);
}
console.log('\nReady. Try it:  node examples/site/serve.mjs   then, in another terminal:  node demo.mjs flows/example/sign-in.mjs');
if (results.some((r) => r.state === 'installed')) console.log('Open a new terminal so newly installed tools are found.');

// Speak each step's narration line in the kit's voice, checked with Whisper.
// usage: node narrate.mjs <flow.mjs> <out_dir> [--seed N]
//   -> <out_dir>/narration.json { step: { file, dur, text, heard, ok } }
// Lines whose text is unchanged and that passed the check are reused; --seed N retakes the rest differently.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PY, ROOT, needPython } from './lib/python.mjs';

const [flowPath, dir] = process.argv.slice(2);
if (!flowPath || !dir) { console.error('usage: node narrate.mjs <flow.mjs> <out_dir> [--seed N]'); process.exit(1); }
try { process.loadEnvFile(join(dirname(resolve(flowPath)), '.env')); } catch {}   // flows may read it at import
const flow = await import(pathToFileURL(resolve(flowPath)).href);
const lines = Object.entries(flow.narration ?? {});
mkdirSync(dir, { recursive: true });
const narrPath = join(dir, 'narration.json');
const prev = existsSync(narrPath) ? JSON.parse(readFileSync(narrPath, 'utf8')) : {};
const slug = (l) => l.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'line';
const out = {}, todo = [];
for (const [label, text] of lines) {
  const p = prev[label];
  if (p && p.text === text && p.ok && existsSync(p.file)) out[label] = p;
  else todo.push({ id: slug(label), label, text });
}
if (todo.length) {
  needPython();
  const batch = join(dir, 'batch.json');
  writeFileSync(batch, JSON.stringify(todo.map(({ id, text }) => ({ id, text }))));
  const si = process.argv.indexOf('--seed');
  const res = JSON.parse(execFileSync(PY, ['-I', join(ROOT, 'voice', 'speak.py'), '--batch', batch, '--out-dir', resolve(dir),
    ...(si > 0 ? ['--seed', process.argv[si + 1]] : [])], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 26 })
    .trim().split('\n').pop());
  todo.forEach((t, i) => { const r = res[i]; out[t.label] = { file: r.file, dur: r.dur, text: r.text, heard: r.heard, ok: r.ok }; });
}
writeFileSync(narrPath, JSON.stringify(Object.fromEntries(lines.map(([l]) => [l, out[l]])), null, 1));
console.log(`${todo.length} line(s) generated, ${lines.length - todo.length} reused`);
for (const [k, o] of Object.entries(out)) console.log(`${o.ok ? 'ok ' : 'BAD'} ${o.dur.toFixed(1)}s  ${k}: ${o.ok ? o.text : `"${o.text}" heard as "${o.heard}"`}`);

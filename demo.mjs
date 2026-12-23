// One command: narration -> background recording -> edited video.
// usage: node demo.mjs flows/<project>/<name>.mjs [--mobile] [--staging | --url URL] [--seed N] [--no-voice] [record.mjs options]
//   -> out/<project>/<name>.final.mp4 (or <name>-mobile.final.mp4)
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, join, dirname, basename } from 'node:path';
import { ROOT } from './lib/python.mjs';

const args = process.argv.slice(2);
const flow = args.shift();
if (!flow) { console.error('usage: node demo.mjs flows/<project>/<name>.mjs [--mobile] [--staging | --url URL] [--seed N] [--no-voice]'); process.exit(1); }
const flowAbs = resolve(flow), name = basename(flowAbs, '.mjs'), project = basename(dirname(flowAbs));
let mobile = false, voice = true; const seed = [], rec = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--mobile') { mobile = true; rec.push(a); }
  else if (a === '--no-voice') voice = false;
  else if (a === '--seed') seed.push(a, args[++i]);
  else if (a === '--url') process.env.DEMO_BASE_URL = args[++i];
  else if (a === '--staging') {
    const p = JSON.parse(readFileSync(join(dirname(flowAbs), 'project.json'), 'utf8'));
    if (!p.staging) { console.error('No "staging" URL in project.json'); process.exit(1); }
    process.env.DEMO_BASE_URL = p.staging;
  } else rec.push(a);
}
const outDir = join(ROOT, 'out', project); mkdirSync(outDir, { recursive: true });
const narr = join(outDir, `${name}.narr`);                 // shared by desktop and mobile
const video = join(outDir, `${name}${mobile ? '-mobile' : ''}.mp4`);
const run = (script, ...a) => execFileSync(process.execPath, [join(ROOT, script), ...a], { stdio: 'inherit', env: process.env });

if (voice) {
  run('narrate.mjs', flowAbs, narr, ...seed);
  const n = JSON.parse(readFileSync(join(narr, 'narration.json'), 'utf8'));
  if (!Object.values(n).every((o) => o.ok)) {
    console.error(`Some narration lines were misheard (BAD above). Retake them: node demo.mjs ${flow}${mobile ? ' --mobile' : ''} --seed 1`);
    process.exit(1);
  }
  run('record.mjs', flowAbs, video, '--narration', join(narr, 'narration.json'), ...rec);
  run('montage.mjs', video, join(narr, 'narration.json'), video.replace(/\.mp4$/, '.final.mp4'));
  console.log(`final: ${video.replace(/\.mp4$/, '.final.mp4')}`);
} else {
  run('record.mjs', flowAbs, video, ...rec);
  console.log(`silent recording: ${video}`);
}

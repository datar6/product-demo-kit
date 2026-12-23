// The voice environment's Python (created by setup.mjs with uv in voice/.venv).
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const PY = process.env.DEMO_PYTHON || join(ROOT, 'voice', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
export function needPython() {
  if (!existsSync(PY)) { console.error(`Voice environment missing (${PY}). Run: node setup.mjs`); process.exit(1); }
}

// A tiny example app to try the kit without a real project: sign-in page -> dashboard. Accepts any email and password.
// usage: node examples/site/serve.mjs   (http://localhost:4321)
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = dirname(fileURLToPath(import.meta.url));
const pages = { '/': 'index.html', '/sign-in': 'index.html', '/dashboard': 'dashboard.html' };
const port = Number(process.env.PORT || 4321);
createServer((req, res) => {
  const f = pages[req.url.split('?')[0]];
  if (!f) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(readFileSync(join(dir, f)));
}).listen(port, () => console.log(`example app on http://localhost:${port}`));

#!/usr/bin/env node
/* Local preview of www/ (npm run serve), with the same response headers as production (vercel.json).
   Open http://localhost:5173 . The service worker and install prompt work on localhost;
   phones need the real HTTPS link. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WWW = path.join(root, 'www');
const port = +(process.env.PORT || process.argv[2] || 5173);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon',
};
let rules = [];
try {
  rules = (JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8')).headers || [])
    .map((r) => ({ re: new RegExp('^' + r.source.replace(/\./g, '\\.').replace(/\((\\\.)\*\)/g, '(.*)') + '$'), headers: r.headers }));
} catch (e) { /* no vercel.json: plain static server */ }

if (!fs.existsSync(path.join(WWW, 'index.html'))) { console.error('www/ is empty. Run "npm run build" first.'); process.exit(1); }

http.createServer((req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400).end(); return; }
  let file = path.normalize(path.join(WWW, pathname));
  if (!file.startsWith(WWW)) { res.writeHead(403).end(); return; }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found'); return; }
  const headers = { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'public, max-age=0, must-revalidate' };
  for (const r of rules) if (r.re.test(pathname)) for (const h of r.headers) headers[h.key] = h.value;
  res.writeHead(200, headers);
  fs.createReadStream(file).pipe(res);
}).listen(port, () => console.log(`Serving www/ at http://localhost:${port}`));

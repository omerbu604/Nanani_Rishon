#!/usr/bin/env node
/* Build: src/ -> www/   (npm run build)

   www/ is what gets hosted as the installable web app and what Capacitor wraps for the stores.
   The build
     1. copies src/ to www/
     2. stamps a version made from the files' contents into index.html and sw.js
        (so every change makes installed apps pick up the new files)
     3. writes the list of files the service worker caches for offline use
     4. adds the iOS launch-image tags and link-preview tags
     5. checks that every file the app refers to exists, and that the scripts parse.
   It needs nothing but Node. It fails loudly (exit code 1) instead of shipping something broken. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(root, 'src');
const OUT = path.join(root, 'www');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const posix = (p) => p.split(path.sep).join('/');
const errors = [];
const fail = (msg) => errors.push(msg);

const walk = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name), base) : [posix(path.relative(base, path.join(dir, e.name)))]))
  .sort();

// ---- 1. copy
fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(SRC, OUT, { recursive: true });
fs.rmSync(path.join(OUT, 'splash', 'index.json'), { force: true });           // build input, not a site file
// Capacitor's runtime, used only inside the native apps (js/pwa.js loads it there)
const capRuntime = path.join(root, 'node_modules', '@capacitor', 'core', 'dist', 'capacitor.js');
if (fs.existsSync(capRuntime)) fs.copyFileSync(capRuntime, path.join(OUT, 'js', 'capacitor.js'));
else console.warn('note: @capacitor/core is not installed, so www/js/capacitor.js was not added (only the store apps use it)');

// ---- 2. version = app version + hash of everything that ships
const hash = crypto.createHash('sha256');
for (const f of walk(OUT)) { hash.update(f); hash.update(fs.readFileSync(path.join(OUT, f))); }
const version = `${pkg.version}-${hash.digest('hex').slice(0, 8)}`;

// ---- 4. index.html
const site = (process.env.SITE_URL
  || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '')
  || (process.env.URL || '')                                                  // Netlify
  || pkg.homepage || '').replace(/\/+$/, '');
const splashIndex = path.join(SRC, 'splash', 'index.json');
const splash = fs.existsSync(splashIndex) ? JSON.parse(fs.readFileSync(splashIndex, 'utf8')) : [];
const indexFile = path.join(OUT, 'index.html');
let html = fs.readFileSync(indexFile, 'utf8');
const swap = (marker, value) => { if (!html.includes(marker)) fail(`index.html: marker ${marker} is missing`); html = html.split(marker).join(value); };
swap('__VERSION__', version);
swap('<!-- build:splash -->', splash.map((s) => `<link rel="apple-touch-startup-image" media="${s.media}" href="${s.href}">`).join('\n'));
swap('<!-- build:og -->', site
  ? `<meta property="og:url" content="${site}/">\n<meta property="og:image" content="${site}/icons/share.png">\n<meta property="og:image:width" content="600">\n<meta property="og:image:height" content="600">`
  : '<meta property="og:image" content="icons/share.png">');
fs.writeFileSync(indexFile, html);

// ---- 3. service worker
// Cached up front: everything the running app needs. Left out: images only the phone's installer
// fetches (launch images, large and maskable icons), font licences and the native-only runtime.
const skip = (f) => f === 'sw.js' || f === 'index.html' || f.startsWith('splash/') || f.endsWith('.txt')
  || f === 'js/capacitor.js' || /^icons\/(icon-512|icon-maskable-\d+|share)\.png$/.test(f);
const precache = ['./', ...walk(OUT).filter((f) => !skip(f))];
const swFile = path.join(OUT, 'sw.js');
let sw = fs.readFileSync(swFile, 'utf8');
if (!sw.includes("'__VERSION__'") || !sw.includes('__PRECACHE__')) fail('sw.js: build markers are missing');
sw = sw.replace("'__VERSION__'", JSON.stringify(version)).replace('__PRECACHE__', JSON.stringify(precache));
fs.writeFileSync(swFile, sw);

// ---- 5. checks
const files = new Set(walk(OUT));
const isLocal = (u) => u && !/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(u);
const has = (ref, from) => {
  const clean = ref.split('#')[0].split('?')[0];
  if (clean === '' || clean === './') return true;
  return files.has(posix(path.normalize(path.join(path.dirname(from), clean))));
};
const need = (ref, from) => { if (isLocal(ref) && !has(ref, from)) fail(`${from}: refers to "${ref}", which is not in www/`); };

for (const m of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) need(m[1], 'index.html');
for (const f of [...files].filter((x) => x.endsWith('.css'))) {
  for (const m of fs.readFileSync(path.join(OUT, f), 'utf8').matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) need(m[1], f);
}
for (const f of [...files].filter((x) => x.endsWith('.js') && x !== 'js/capacitor.js' && x !== 'sw.js')) {
  const code = fs.readFileSync(path.join(OUT, f), 'utf8');
  for (const m of code.matchAll(/['"`]((?:img|media|icons|js|css|fonts|splash)\/[\w./-]+\.\w+)['"`]/g)) need(m[1], 'index.html');
}
let manifest;
try { manifest = JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8')); } catch (e) { fail(`manifest.json is not valid JSON: ${e.message}`); }
if (manifest) {
  for (const key of ['name', 'short_name', 'start_url', 'display', 'icons']) if (!manifest[key]) fail(`manifest.json: "${key}" is missing`);
  for (const i of [...(manifest.icons || []), ...(manifest.screenshots || [])]) need(i.src, 'manifest.json');
  for (const size of ['192x192', '512x512']) if (!(manifest.icons || []).some((i) => i.sizes === size)) fail(`manifest.json: no ${size} icon`);
}
for (const f of precache.slice(1)) if (!files.has(f)) fail(`sw.js: precache entry "${f}" is not in www/`);
for (const f of [...files].filter((x) => x.endsWith('.js'))) {
  const r = spawnSync(process.execPath, ['--check', path.join(OUT, f)], { encoding: 'utf8' });
  if (r.status !== 0) fail(`${f}: does not parse\n${r.stderr.trim()}`);
}
if (/data:[a-z]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]{2000,}/.test(html)) fail('index.html: contains a large inline data: URI (put the file in src/img instead)');

if (errors.length) {
  console.error(`\nBuild failed, ${errors.length} problem${errors.length > 1 ? 's' : ''}:\n` + errors.map((e) => '  - ' + e).join('\n'));
  process.exit(1);
}
const kb = (n) => (n / 1024).toFixed(0).padStart(5) + ' KB';
const size = (list) => list.reduce((s, f) => s + fs.statSync(path.join(OUT, f)).size, 0);
console.log(`Built www/  version ${version}`);
console.log(`  ${String(files.size).padStart(3)} files      ${kb(size([...files]))}`);
console.log(`  ${String(precache.length).padStart(3)} cached for offline ${kb(size(precache.slice(1)) + fs.statSync(indexFile).size)}`);
console.log(`  link preview: ${site ? site + '/' : 'relative (set SITE_URL or "homepage" in package.json for absolute URLs)'}`);

// After a push: waits until the live site serves the version that was just built in www/.
//   node scripts/live.mjs            wait up to 5 minutes
//   node scripts/live.mjs --now      check once
import { readFileSync } from 'node:fs';
import { ROOT } from './lib/data.mjs';

const SITE = (process.env.SITE_URL || JSON.parse(readFileSync(ROOT + 'package.json', 'utf8')).homepage || '').replace(/\/+$/, '');
const pick = (html) => (/data-build="([^"]+)"/.exec(html) || [])[1] || null;
let want;
try { want = pick(readFileSync(ROOT + 'www/index.html', 'utf8')); } catch { /* not built */ }
if (!want) { console.error('✖ www/ is not built – run "npm run verify" first'); process.exit(1); }

const once = process.argv.includes('--now');
const until = Date.now() + (once ? 0 : 5 * 60e3);
let seen = null, reached = false;
for (;;) {
  try {
    const r = await fetch(SITE + '/?t=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout(15e3) });
    if (r.ok) { reached = true; seen = pick(await r.text()); }
  } catch { /* try again */ }
  if (seen === want || Date.now() >= until) break;
  await new Promise((r) => setTimeout(r, 15e3));
}
// (no process.exit here: on Windows it can crash Node while a network handle is closing)
if (seen === want) console.log(`✔ live: ${SITE} is on version ${want}`);
else if (!reached) console.log(`? could not reach ${SITE} from this machine – check the site by hand. Built version: ${want}`);
else { console.log(`✖ not live yet: the site shows ${seen}, the build here is ${want}. The site keeps the previous version until the publish finishes (or if it failed).`); if (!once) process.exitCode = 2; }

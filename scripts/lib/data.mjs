// Reads the app's data straight out of src/js/app.js, without a browser.
// The data lives there as plain literals (G, P, TT, OT, TB, M, BX, XN, FB, PV);
// this pulls each literal out and evaluates it on its own.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const APP_JS = ROOT + 'src/js/app.js';
export const INDEX_HTML = ROOT + 'src/index.html';

const OPEN = { '[': ']', '{': '}', '(': ')' };

// The text of the literal that follows `const NAME=` (or `,NAME=`), brackets matched, strings skipped.
export function literalOf(src, name) {
  const m = new RegExp('(?:\\bconst\\s+|,)' + name + '\\s*=\\s*').exec(src);
  if (!m) throw new Error(`"${name}" was not found in app.js`);
  const start = m.index + m[0].length;
  if (!OPEN[src[start]]) {
    // a plain value such as a string
    const end = src.indexOf(';', start);
    return src.slice(start, end);
  }
  const stack = [];
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (c === '"' || c === "'" || c === '`') {
      for (i++; i < src.length && src[i] !== c; i++) if (src[i] === '\\') i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue; }
    if (OPEN[c]) stack.push(OPEN[c]);
    else if (c === ']' || c === '}' || c === ')') {
      if (stack.pop() !== c) throw new Error(`Unbalanced brackets in "${name}"`);
      if (!stack.length) return src.slice(start, i + 1);
    }
  }
  throw new Error(`"${name}" never closes`);
}

export function loadData(file = APP_JS) {
  const src = readFileSync(file, 'utf8');
  const ctx = vm.createContext({});
  const get = (name) => vm.runInContext('(' + literalOf(src, name) + ')', ctx, { timeout: 2000 });
  const ME = get('ME');
  ctx.ME = ME;
  const raw = {};
  for (const k of ['TEAMS', 'G', 'P', 'TT', 'OT', 'TB', 'M', 'BX', 'XN', 'FB', 'PV']) raw[k] = get(k);
  // the same shapes the app builds
  const G = raw.G.map((a, i) => ({ i, d: a[0], t: a[1], c: a[2], r: a[3], o: a[4], h: !!a[5], us: a[6], th: a[7], note: a[8] || '', done: a[6] != null }));
  const M = raw.M.map((a) => ({ ty: a[0], iso: a[1], s: a[2], t: a[3], p: a[4], u: a[5], show: a[6] || '' }));
  return { ME, raw, G, M, P: raw.P, TT: raw.TT, OT: raw.OT, TB: raw.TB, BX: raw.BX, XN: raw.XN, FB: raw.FB, PV: raw.PV, TEAMS: raw.TEAMS, src };
}

// ---- Israel time ----
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export function ilParts(date = new Date()) {
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
// "2026-12-28", "20:05" on the clock in Israel -> the moment as a Date (handles summer time)
export function ilToDate(d, t = '20:00') {
  const guess = new Date(`${d}T${t || '20:00'}:00Z`);
  for (const off of [2, 3]) {
    const x = new Date(guess.getTime() - off * 3600e3);
    const p = ilParts(x);
    if (p.date === d && p.time === (t || '20:00')) return x;
  }
  return new Date(guess.getTime() - 2 * 3600e3);
}
export const addDays = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const roundNo = (g) => { const m = /מחזור (\d+)/.exec(g.r); return m ? +m[1] : null; };

// The two "data correct as of" notes in src/index.html
export function readNotes(file = INDEX_HTML) {
  const html = readFileSync(file, 'utf8');
  const table = /<p class="note">(מצב הטבלה ב־(\d{1,2})\.(\d{1,2})[^<]*)<\/p>/.exec(html);
  const foot = /<p class="note">(נתונים נכונים ל־(\d{1,2}) ב([א-ת]+) (\d{4})[^<]*)</.exec(html);
  return { html, table, foot };
}
export const HE_MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

// Opens the built app (www/) in a simulated browser and looks at every screen,
// every game sheet and every player sheet, at several moments in time
// (today, the morning of the next game, during it, the morning after the last one).
// Fails if anything throws or if a screen shows "undefined" / "NaN" / an empty list.
import { readFileSync, existsSync } from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';
import { ROOT, loadData, ilToDate, ilParts } from './lib/data.mjs';

const WWW = ROOT + 'www/';
if (!existsSync(WWW + 'index.html')) { console.error('✖ www/ is missing – run "npm run build" first'); process.exit(1); }
const html = readFileSync(WWW + 'index.html', 'utf8').replace(/<script\b[^>]*\bsrc=[^>]*><\/script>/g, '').replace(/<link\b[^>]*rel="stylesheet"[^>]*>/g, '');
const appJs = readFileSync(WWW + 'js/app.js', 'utf8');
let D;
try { D = loadData(WWW + 'js/app.js'); } catch (e) { console.error('✖ screen check: the data in app.js could not be read – ' + e.message); process.exit(1); }
const { G, P, M, TB, BX, FB, PV, ME } = D;
const sum = (a) => a.reduce((t, v) => t + v, 0);

const BAD = /\bundefined\b|\bNaN\b|\[object |\bInfinity\b|\bnull\b/;
const BAD_ATTR = /="(undefined|NaN|null)"|:\s*NaN|NaN%/;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = [];

async function scenario(label, when) {
  const fail = (m) => problems.push(`[${label}] ${m}`);
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { const m = String((e && (e.detail && e.detail.stack || e.detail || e.message)) || e); if (!/Not implemented/.test(String(e && e.message))) fail('error while running: ' + m.split('\n').slice(0, 3).join(' | ')); });
  vc.on('error', (m) => fail('console.error: ' + String(m).slice(0, 300)));
  const dom = new JSDOM(html, {
    url: 'https://nahanani.test/', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      const Real = w.Date, shift = when.getTime() - Real.now();
      w.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + shift); } static now() { return Real.now() + shift; } };
      w.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
      w.fetch = () => Promise.reject(new Error('offline'));
      w.scrollTo = () => {};
      w.HTMLMediaElement.prototype.play = () => Promise.resolve();
    },
  });
  const w = dom.window, doc = w.document;
  const $ = (id) => doc.getElementById(id);
  const look = (el, what) => {
    if (!el) return fail(`${what}: not on the page`);
    const t = el.textContent, bad = BAD.exec(t) || BAD_ATTR.exec(el.innerHTML);
    if (bad) fail(`${what}: shows "${bad[0]}" – …${(BAD.test(t) ? t : el.innerHTML).slice(Math.max(0, bad.index - 60), bad.index + 40).replace(/\s+/g, ' ')}…`);
    return t;
  };
  const click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
  try {
    w.eval(appJs);
  } catch (e) {
    fail('the app crashed while starting: ' + (e && e.stack ? e.stack.split('\n').slice(0, 2).join(' | ') : e));
    w.close();
    return;
  }
  const go = async (v) => { w.location.hash = '#' + v; await sleep(5); const s = $('v-' + v); if (!s || !s.classList.contains('on')) fail(`screen "${v}" did not open`); return s; };

  // home
  const lgDone = G.filter((g) => g.c === 'lg' && g.done), wins = lgDone.filter((g) => g.us > g.th).length;
  let t = look(await go('home'), 'home screen') || '';
  if (!$('rec').textContent.includes(`${wins}–${lgDone.length - wins}`)) fail(`home: record should read ${wins}–${lgDone.length - wins}, shows "${$('rec').textContent}"`);
  const nx = G.find((g) => !g.done);
  if (nx && !$('next').textContent.includes(nx.o)) fail(`home: next-game card does not show ${nx.o}`);
  if (lgDone.length && !$('last').textContent.includes(lgDone[lgDone.length - 1].o)) fail('home: last-result card is wrong');
  if (t.length < 200) fail('home screen is almost empty');

  // games + every game sheet
  look(await go('games'), 'games screen');
  const rows = [...doc.querySelectorAll('#gl [data-g]')];
  if (rows.length !== G.length) fail(`games: ${rows.length} rows for ${G.length} games`);
  for (const r of rows) {
    const g = G[+r.dataset.g];
    click(r);
    const s = look($('sp'), `game sheet ${g.d} ${g.o}`) || '';
    if (!$('sh').classList.contains('on')) fail(`game sheet ${g.d} did not open`);
    if (!s.includes(g.o)) fail(`game sheet ${g.d}: opponent name is missing`);
    if (g.done && !(s.includes(String(g.us)) && s.includes(String(g.th)))) fail(`game sheet ${g.d}: score is missing`);
    if (g.done && BX[g.i]) {
      if (!s.includes('רבע אחרי רבע')) fail(`game sheet ${g.d}: box score is not shown`);
      for (const k of [3, 4, 6, 2]) { const b = doc.querySelector(`#sp [data-pk="${k}"]`); if (!b) { fail(`game sheet ${g.d}: player chart buttons are missing`); break; } click(b); }
      look($('sp'), `game sheet ${g.d} ${g.o} (player charts)`);
    }
    if (g.done && BX[g.i] && FB[g.i]) {
      // the full statistics table: our team first, then the opponent's after a tap
      for (const side of ['u', 'o']) {
        if (side === 'o') { const b = doc.querySelector('#sp [data-fb="o"]'); if (!b) { fail(`game sheet ${g.d}: no button for the opponent's statistics`); break; } click(b); }
        const box = doc.querySelector('#sp #fb-s'), rows = FB[g.i][side], pl = rows.filter((r) => r[0] !== '');
        if (!box) { fail(`game sheet ${g.d}: the full statistics table is missing`); break; }
        const txt = look(box, `game sheet ${g.d} ${g.o} (full statistics, ${side === 'u' ? 'ours' : 'theirs'})`) || '';
        const on = box.querySelector('.seg button.on');
        if (!on || on.dataset.fb !== side) fail(`game sheet ${g.d}: the statistics did not switch to ${side === 'u' ? 'our team' : 'the opponent'}`);
        const got = box.querySelectorAll('tbody tr:not(.sub):not(.tm):not(.tot):not(.pct)').length;
        if (got !== pl.length) fail(`game sheet ${g.d}: ${got} player rows in the statistics table for ${pl.length} players`);
        for (const r of pl) if (!txt.includes(r[1])) { fail(`game sheet ${g.d}: ${r[1]} is missing from the statistics table`); break; }
        const tot = box.querySelector('tr.tot'), pts = sum(rows.map((r) => r[4]));
        if (!tot || +tot.cells[2].textContent !== pts || pts !== (side === 'u' ? g.us : g.th)) fail(`game sheet ${g.d}: the totals row of the statistics table does not show the final score`);
        const head = [...box.querySelectorAll('thead tr')], span = (tr) => [...tr.cells].reduce((n, c) => n + (c.colSpan || 1), 0), width = span(head[0]);
        if (head.length !== 2 || [...head[0].cells].filter((c) => c.colSpan > 1).reduce((n, c) => n + c.colSpan, 0) !== head[1].cells.length) fail(`game sheet ${g.d}: the two header rows of the statistics table do not line up`);
        const pc = (m, a) => (a ? Math.round((m / a) * 100) : 0), want = [[5, 6], [7, 8], [9, 10]].map(([m, a]) => `${sum(rows.map((r) => r[m]))}/${sum(rows.map((r) => r[a]))} ${pc(sum(rows.map((r) => r[m])), sum(rows.map((r) => r[a])))}`).join(' ');
        if (tot && [3, 5, 7].map((i) => `${tot.cells[i].textContent} ${tot.cells[i + 1].textContent}`).join(' ') !== want) fail(`game sheet ${g.d}: shooting totals or percentages in the statistics table are wrong (expected ${want})`);
        for (const tr of box.querySelectorAll('tbody tr')) { const n = [...tr.cells].reduce((s, c) => s + (c.colSpan || 1), 0); if (n !== width) { fail(`game sheet ${g.d}: a statistics row has ${n} cells, the header has ${width}`); break; } }
      }
    } else if (g.done && FB[g.i] === undefined && doc.querySelector('#sp #fb-s')) fail(`game sheet ${g.d}: a statistics table is shown without data`);
    click(doc.querySelector('#sp .x'));
  }
  for (const b of [...doc.querySelectorAll('#gf button')]) { click(doc.querySelector(`#gf [data-f="${b.dataset.f}"]`)); look($('gl'), `games filter ${b.dataset.f}`); }

  // stats
  t = look(await go('stats'), 'stats screen') || '';
  if (t.length < 400) fail('stats screen is almost empty');
  for (const id of ['cf', 'tf']) for (const b of [...doc.querySelectorAll(`#${id} button`)]) { const again = [...doc.querySelectorAll(`#${id} button`)].find((x) => x.textContent === b.textContent); if (again) click(again); }
  for (const th of [...doc.querySelectorAll('#v-stats th')].slice(0, 8)) click(th);
  look($('v-stats'), 'stats screen (after switching tabs)');

  // players + every player sheet
  look(await go('players'), 'players screen');
  const cards = [...doc.querySelectorAll('#pl [data-p]')];
  if (cards.length !== P.length) fail(`players: ${cards.length} cards for ${P.length} players`);
  for (const c of cards) { click(c); const s = look($('sp'), `player sheet #${c.dataset.p}`) || ''; const p = P.find((a) => a[0] === +c.dataset.p); if (!s.includes(p[1])) fail(`player sheet #${c.dataset.p}: name is missing`); click(doc.querySelector('#sp .x')); }

  // media
  look(await go('media'), 'media screen');
  if (doc.querySelectorAll('#md a').length !== M.length) fail(`media: ${doc.querySelectorAll('#md a').length} cards for ${M.length} items`);
  for (const a of doc.querySelectorAll('#md a')) if (!/^https:\/\//.test(a.getAttribute('href'))) fail('media: a card has no link');
  for (const b of [...doc.querySelectorAll('#mf button')]) { click(doc.querySelector(`#mf [data-m="${b.dataset.m}"]`)); look($('md'), `media filter ${b.dataset.m}`); }

  // table
  t = look(await go('table'), 'table screen') || '';
  if (doc.querySelectorAll('#tb tbody tr').length !== TB.length) fail('table: wrong number of rows');
  if (doc.querySelectorAll('#tb tbody tr.me').length !== 1 || !t.includes(ME)) fail('table: our row is not marked');

  // game day
  t = look(await go('gameday'), 'game-day screen') || '';
  // same rule as the app: today's game, or yesterday's result until 14:00, otherwise the next game
  const now = ilParts(when), yd = ilParts(new Date(when.getTime() - 864e5)).date;
  const gd = G.find((g) => g.d === now.date) || (+now.time.slice(0, 2) < 14 ? G.find((g) => g.d === yd && g.done) : null) || nx;
  if (gd && !t.includes(gd.o)) fail(`game-day screen does not show ${gd.o}`);
  if (gd && PV[gd.i] && !t.includes('שלושה מפתחות למשחק')) fail(`game-day screen: the preview for ${gd.o} is not shown`);
  if (gd && gd.done && BX[gd.i] && !t.includes('רבע אחרי רבע')) fail(`game-day screen: the box score for ${gd.o} is not shown`);
  if (gd && gd.done && BX[gd.i] && FB[gd.i]) { const o = doc.querySelector('#fb-g [data-fb="o"]'); if (!o) fail(`game-day screen: the full statistics table for ${gd.o} is not shown`); else { click(o); look(doc.querySelector('#fb-g'), 'game-day screen (opponent statistics)'); if (doc.querySelectorAll('#fb-g tbody tr:not(.sub):not(.tm):not(.tot):not(.pct)').length !== FB[gd.i].o.filter((r) => r[0] !== '').length) fail('game-day screen: the opponent statistics table has the wrong number of rows'); } }
  await sleep(30);
  w.close();
}

const at = (d, t) => ilToDate(d, t);
const plan = [['today', new Date()]];
const upcoming = G.filter((g) => !g.done);
for (const g of upcoming.filter((g, i) => i === 0 || PV[g.i]).slice(0, 4)) {
  plan.push([`morning of the game v ${g.o} (${g.d})`, at(g.d, '10:00')]);
  plan.push([`during the game v ${g.o} (${g.d})`, new Date(at(g.d, g.t || '20:00').getTime() + 30 * 60e3)]);
}
const last = G.filter((g) => g.done).pop();
if (last) {
  plan.push([`evening after the game v ${last.o} (${last.d})`, at(last.d, '23:30')]);
  plan.push([`morning after the game v ${last.o} (${last.d})`, new Date(at(last.d, '09:00').getTime() + 864e5)]);
}
for (const [label, when] of plan) await scenario(label, when);

if (problems.length) {
  console.error(`\n✖ screen check failed – ${problems.length} problem${problems.length > 1 ? 's' : ''}:`);
  for (const p of [...new Set(problems)].slice(0, 40)) console.error('  ✖ ' + p);
  process.exit(1);
}
console.log(`✔ screen check passed – all 7 screens, ${G.length} game sheets and ${P.length} player sheets, at ${plan.length} points in time`);
process.exit(0);

// Tells an update run where things stand: what day it is in Israel, which game is next,
// what is missing in the data, and which per-game scheduled tasks should exist.
//   node scripts/status.mjs            readable report
//   node scripts/status.mjs --json     the same as JSON
// Test with another clock:  NOW=2026-12-28T16:00:00Z node scripts/status.mjs
import { loadData, readNotes, ilParts, ilToDate, addDays, roundNo, HE_MONTHS } from './lib/data.mjs';

const now = process.env.NOW ? new Date(process.env.NOW) : new Date();
const { G, M, BX, PV, TB, ME } = loadData();
const il = ilParts(now), today = il.date;
const tip = (g) => ilToDate(g.d, g.t || '20:00');
const hrs = (ms) => Math.round(ms / 36e5);
const dmy = (iso) => { const [y, m, d] = iso.split('-'); return `${+d}.${+m}.${y}`; };
const where = (g) => (g.h ? 'home v ' : 'away at ') + g.o;

const lgDone = G.filter((g) => g.c === 'lg' && g.done), W = lgDone.filter((g) => g.us > g.th).length;
const next = G.find((g) => !g.done) || null;
const todays = G.find((g) => g.d === today) || null;
const tomorrows = G.find((g) => g.d === addDays(today, 1)) || null;
const { foot, table } = readNotes();
const stamp = foot ? `${foot[4]}-${String(HE_MONTHS.indexOf(foot[3]) + 1).padStart(2, '0')}-${String(foot[2]).padStart(2, '0')}` : null;
const stampAge = stamp ? Math.round((Date.parse(today) - Date.parse(stamp)) / 864e5) : null;
const newestMedia = M.map((m) => m.iso).sort().pop();

// what is missing right now
const pending = [];
for (const g of G) {
  if (!g.done && g.d < today) pending.push({ kind: 'score', i: g.i, text: `G[${g.i}] ${g.r} ${where(g)} (${g.d}): played, but the score is not in G yet` });
  if (g.done && !BX[g.i]) pending.push({ kind: 'box', i: g.i, text: `G[${g.i}] ${g.r} ${where(g)} (${g.d}): the box score is not in BX yet` });
}
for (const g of G) if (!g.done && g.d >= today && g.d <= addDays(today, 21) && !g.t) pending.push({ kind: 'time', i: g.i, text: `G[${g.i}] ${g.r} ${where(g)} (${g.d}): no tip-off time yet – check the league site` });
if (next && !PV[next.i] && next.d <= addDays(today, 1)) pending.push({ kind: 'preview', i: next.i, text: `G[${next.i}] ${next.r} ${where(next)} (${next.d}): no game-day preview in PV yet` });

// the one-off scheduled tasks every upcoming game should have (3 hours before, 2 hours after tip-off)
const iso = (d) => d.toISOString().replace(/\.\d+Z$/, 'Z');
const tasks = [];
for (const g of G) {
  if (g.done || !g.t || g.d < today || g.d > addDays(today, 21)) continue;
  const line = `${g.c === 'cup' ? 'Cup' : 'League'} game "${g.r}", ${where(g)}, ${dmy(g.d)}, tip-off ${g.t} Israel time (G index ${g.i}).`;
  for (const [kind, he, en, at] of [['pre', 'לפני המשחק', 'PRE-GAME', new Date(tip(g).getTime() - 3 * 36e5)], ['post', 'אחרי המשחק', 'POST-GAME', new Date(tip(g).getTime() + 2 * 36e5)]]) {
    if (at <= now) continue;
    tasks.push({
      kind, game: g.i, name: `אפליקציה · ${he} – ${g.r} מול ${g.o}`, run_once_at: iso(at), israel: `${ilParts(at).date} ${ilParts(at).time}`,
      prompt: `${en} UPDATE of the fan app in this repository. ${line} Read CLAUDE.md, then follow the "${en}" section of docs/updates.md exactly.`,
    });
  }
}

// what a run that starts now should do
let mode, why = [];
if (todays && !todays.done) { mode = 'GAME-DAY'; why.push(`there is a game today (${todays.r} ${where(todays)}, ${todays.t || 'time not set'}) – the daily update does not run on game days; the per-game tasks do the work`); }
else {
  mode = 'DAILY';
  if (pending.some((p) => p.kind === 'score' || p.kind === 'box')) why.push('a played game is missing its score or box score (catch-up)');
  if (tomorrows && !tomorrows.done) why.push(`game tomorrow (${tomorrows.r} ${where(tomorrows)}): refresh standings, news and the game-day preview`);
  if (stampAge != null && stampAge >= 3) why.push(`the "data correct as of" date is ${stampAge} days old`);
  if (!why.length) why.push('nothing is overdue – do the schedule check and the media sweep; publish only if they find something new');
}

const out = {
  israel: `${today} ${il.time}`, today, record: `${W}–${lgDone.length - W}`, rank: TB.slice().sort((a, b) => (b[1] * 2 + b[2]) - (a[1] * 2 + a[2]) || b[1] - a[1]).findIndex((r) => r[0] === ME) + 1,
  next: next && { i: next.i, round: next.r, opponent: next.o, home: next.h, date: next.d, time: next.t, hoursToTip: hrs(tip(next) - now), preview: !!PV[next.i] },
  gameToday: todays && { i: todays.i, round: todays.r, opponent: todays.o, time: todays.t, done: todays.done },
  stamp, stampAge, tableNote: table ? table[1].slice(0, 60) : null, newestMedia, mediaItems: M.length, mode, why, pending, tasks,
};

if (process.argv.includes('--json')) { console.log(JSON.stringify(out, null, 1)); process.exit(0); }
const L = [];
L.push(`Israel time now: ${out.israel}   (the clock of this machine may be UTC – always use this one)`);
L.push(`Record ${out.record} in the league, place ${out.rank}. Media items: ${M.length}, newest dated ${newestMedia}.`);
L.push(`"Data correct as of" date on the page: ${stamp || 'NOT FOUND'}${stampAge != null ? ` (${stampAge} day${stampAge === 1 ? '' : 's'} ago)` : ''}`);
if (next) L.push(`Next game: G[${next.i}] ${next.r}, ${where(next)}, ${next.d} ${next.t || '(time not set)'} – in about ${out.next.hoursToTip} hours. Preview in PV: ${PV[next.i] ? 'yes' : 'no'}.`);
L.push('', `IF THIS IS THE DAILY RUN: ${mode === 'DAILY' ? 'go ahead' : 'STOP – nothing to publish'}`);
for (const w of why) L.push(`  · ${w}`);
L.push('', pending.length ? 'Missing in the data:' : 'Missing in the data: nothing');
for (const p of pending) L.push(`  · ${p.text}`);
L.push('', tasks.length ? 'Per-game runs that should be waiting (name | run_once_at UTC | Israel time) – see docs/updates.md section 8:' : 'Per-game runs that should be waiting: none (no game with a final time in the next 21 days)');
for (const t of tasks) L.push(`  · ${t.name} | ${t.run_once_at} | ${t.israel}`, `      prompt: ${t.prompt}`);
console.log(L.join('\n'));

// Checks that the data in src/js/app.js is consistent with itself.
// Errors stop the build (so a bad update never goes live); warnings are only printed.
// Every error here is a rule that stays true whatever today's date is.
import { loadData, readNotes, ilParts, roundNo, HE_MONTHS } from './lib/data.mjs';

const errors = [], warnings = [];
const err = (m) => errors.push(m), warn = (m) => warnings.push(m);
const isInt = (v) => Number.isInteger(v) && v >= 0;
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T12:00:00Z')) && new Date(s + 'T12:00:00Z').toISOString().slice(0, 10) === s;
const isUrl = (s) => typeof s === 'string' && /^https:\/\/[^\s"'<>]+$/.test(s);
const sum = (a) => a.reduce((s, v) => s + v, 0);

let D;
try { D = loadData(); } catch (e) { console.error('✖ app.js data could not be read: ' + e.message); process.exit(1); }
const { ME, raw, G, P, TT, OT, TB, M, BX, XN, FB, PV, TEAMS } = D;
const today = ilParts().date;

// ---- G: games ----
const lg = G.filter((g) => g.c === 'lg'), lgDone = lg.filter((g) => g.done);
raw.G.forEach((a, i) => {
  const at = `G[${i}] (${a[0]} ${a[4]})`;
  if (!isDate(a[0])) err(`${at}: date must be YYYY-MM-DD`);
  if (a[1] !== '' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(a[1])) err(`${at}: time must be HH:MM or ''`);
  if (!['lg', 'cup'].includes(a[2])) err(`${at}: competition must be 'lg' or 'cup'`);
  if (typeof a[3] !== 'string' || !a[3]) err(`${at}: round label is missing`);
  if (!TEAMS[a[4]]) err(`${at}: opponent "${a[4]}" is not in TEAMS (spelling must match exactly)`);
  if (a[5] !== 0 && a[5] !== 1) err(`${at}: home flag must be 1 or 0`);
  if ((a[6] == null) !== (a[7] == null)) err(`${at}: a played game needs both scores`);
  if (a[6] != null && (!isInt(a[6]) || !isInt(a[7]) || a[6] === a[7] || a[6] < 30 || a[7] < 30 || a[6] > 180 || a[7] > 180)) err(`${at}: score ${a[6]}–${a[7]} is not a believable basketball result`);
  if (a[8] != null && typeof a[8] !== 'string') err(`${at}: note must be text`);
  if (a.length > 9) err(`${at}: too many fields`);
  if (i && raw.G[i - 1][0] > a[0]) err(`${at}: games must be in date order`);
  if (a[6] != null && a[0] > today) err(`${at}: has a score but the game is in the future`);
  if (a[6] == null && a[0] < today) warn(`${at}: the date has passed and there is no score yet`);
});
if (G.some((g, i) => !g.done && G.slice(i + 1).some((x) => x.done))) err('G: an unplayed game appears before a played one');
if (!G.some((g) => !g.done)) err('G: there is no upcoming game – the app needs one (add the next fixture, e.g. the playoff game)');
{
  const rn = lg.map(roundNo);
  rn.forEach((n, i) => { if (n == null) err(`G: league game on ${lg[i].d} has no "מחזור N" label`); else if (i && rn[i - 1] != null && n <= rn[i - 1]) err(`G: league rounds must go up (${lg[i].r} after ${lg[i - 1].r})`); });
}
const W = lgDone.filter((g) => g.us > g.th).length, L = lgDone.length - W;
const NG = lgDone.length;

// ---- P: players (season totals, league) ----
const COLS = ['FG', 'FGA', '3P', '3PA', 'FT', 'FTA', 'ORB', 'DRB', 'AST', 'STL', 'BLK', 'TOV', 'PF', 'PTS'];
const nos = new Set();
for (const a of P) {
  const at = `P #${a[0]} ${a[1]}`;
  if (!isInt(a[0])) err(`${at}: jersey number is missing`);
  if (nos.has(a[0])) err(`${at}: jersey number appears twice`);
  nos.add(a[0]);
  if (typeof a[1] !== 'string' || !a[1] || typeof a[2] !== 'string' || typeof a[3] !== 'string') err(`${at}: name, position and height must be text`);
  if (!isInt(a[4])) { err(`${at}: games played is missing`); continue; }
  if (a[4] === 0) { if (a.length > 5 && a.slice(5).some((v) => v)) err(`${at}: 0 games but has numbers`); continue; }
  if (a.length !== 21) { err(`${at}: expected 21 fields, found ${a.length}`); continue; }
  if (a[4] > NG) err(`${at}: ${a[4]} games played but only ${NG} league games were played`);
  if (!(a[5] > 0 && a[5] <= 50)) err(`${at}: minutes per game ${a[5]} is out of range`);
  for (let k = 6; k <= 19; k++) if (!isInt(a[k])) err(`${at}: ${COLS[k - 6]} must be a whole number`);
  if (a[6] > a[7] || a[8] > a[9] || a[10] > a[11]) err(`${at}: more makes than attempts`);
  if (a[8] > a[6] || a[9] > a[7]) err(`${at}: FG must include the threes`);
  if (2 * a[6] + a[8] + a[10] !== a[19]) err(`${at}: points ${a[19]} ≠ 2×FG + 3P + FT = ${2 * a[6] + a[8] + a[10]}`);
  if (typeof a[20] !== 'number') err(`${at}: index average is missing`);
}

// ---- TT / OT: team and opponent totals (league) ----
for (const [name, t] of [['TT', TT], ['OT', OT]]) {
  if (t.length !== 14 || !t.every(isInt)) { err(`${name}: expected 14 whole numbers`); continue; }
  if (t[0] > t[1] || t[2] > t[3] || t[4] > t[5] || t[2] > t[0]) err(`${name}: makes and attempts do not add up`);
  if (2 * t[0] + t[2] + t[4] !== t[13]) err(`${name}: points ${t[13]} ≠ 2×FG + 3P + FT = ${2 * t[0] + t[2] + t[4]}`);
}
const pf = sum(lgDone.map((g) => g.us)), pa = sum(lgDone.map((g) => g.th));
if (TT[13] !== pf) err(`TT: team points ${TT[13]} ≠ our league scores in G (${pf})`);
if (OT[13] !== pa) err(`OT: opponents' points ${OT[13]} ≠ their league scores in G (${pa})`);
{
  const full = P.filter((a) => a[4] > 0 && a.length === 21);
  // what the players did must add up to what the team did (rebounds excluded: team rebounds belong to no player)
  for (const k of [0, 1, 2, 3, 4, 5, 8, 9, 10, 13]) {
    const s = sum(full.map((a) => a[6 + k]));
    if (s !== TT[k]) err(`P/TT: players' ${COLS[k]} add up to ${s}, team total says ${TT[k]}`);
  }
  for (const k of [6, 7, 11, 12]) {
    const s = sum(full.map((a) => a[6 + k]));
    if (s > TT[k]) err(`P/TT: players' ${COLS[k]} (${s}) are more than the team total (${TT[k]})`);
  }
}

// ---- TB: standings ----
if (TB.length !== 14) err(`TB: expected 14 teams, found ${TB.length}`);
{
  const seen = new Set();
  for (const r of TB) {
    if (r[0] !== ME && !TEAMS[r[0]]) err(`TB: "${r[0]}" is not in TEAMS`);
    if (seen.has(r[0])) err(`TB: "${r[0]}" appears twice`);
    seen.add(r[0]);
    if (!isInt(r[1]) || !isInt(r[2])) err(`TB: "${r[0]}" needs wins and losses`);
  }
  const me = TB.find((r) => r[0] === ME);
  if (!me) err('TB: our own row is missing');
  else if (me[1] !== W || me[2] !== L) err(`TB: our record is ${me[1]}–${me[2]} in the table but ${W}–${L} by the scores in G`);
  const tw = sum(TB.map((r) => r[1])), tl = sum(TB.map((r) => r[2]));
  if (tw !== tl) err(`TB: total wins (${tw}) ≠ total losses (${tl}) – every game has one of each`);
}

// ---- M: media ----
{
  const urls = new Map();
  raw.M.forEach((a, i) => {
    const at = `M[${i}] "${String(a[3]).slice(0, 40)}"`;
    if (!['art', 'vid', 'pod'].includes(a[0])) err(`${at}: type must be art, vid or pod`);
    if (!isDate(a[1])) err(`${at}: date must be YYYY-MM-DD`);
    else if (a[1] > today) err(`${at}: date ${a[1]} is in the future`);
    for (const [k, n] of [[2, 'source'], [3, 'title'], [4, 'summary']]) if (typeof a[k] !== 'string' || !a[k].trim()) err(`${at}: ${n} is missing`);
    if (!isUrl(a[5])) err(`${at}: link must be a full https:// address`);
    if (a[6] != null && a[6] !== 'rbk') err(`${at}: 7th field can only be 'rbk'`);
    if (a.length > 7) err(`${at}: too many fields`);
    if (urls.has(a[5])) err(`${at}: same link as M[${urls.get(a[5])}]`);
    urls.set(a[5], i);
    if (typeof a[4] === 'string' && a[4].length > 600) warn(`${at}: summary is long (${a[4].length} characters)`);
    if (/מכבי ראשון לציון/.test(a[3] + a[4])) warn(`${at}: the app calls the team "${ME}"`);
  });
}

// ---- BX: box scores ----
const known = (no) => nos.has(no) || XN[no] != null;
const bxLg = { t: Array(12).fill(0), o: Array(12).fill(0), n: 0, pts: new Map(), gp: new Map() };
for (const [key, b] of Object.entries(BX)) {
  const i = +key, g = G[i], at = `BX[${key}]`;
  if (!g) { err(`${at}: there is no game with that index in G`); continue; }
  if (!g.done) { err(`${at}: game ${g.d} has a box score but no final score in G`); continue; }
  const here = `${at} (${g.d} ${g.o})`;
  if (!Array.isArray(b.q) || b.q.length !== 2 || b.q[0].length !== b.q[1].length || b.q[0].length < 4) err(`${here}: q needs two rows of at least 4 quarters`);
  else {
    if (sum(b.q[0]) !== g.us) err(`${here}: our quarters add up to ${sum(b.q[0])}, final score is ${g.us}`);
    if (sum(b.q[1]) !== g.th) err(`${here}: their quarters add up to ${sum(b.q[1])}, final score is ${g.th}`);
  }
  for (const [k, score] of [['t', g.us], ['o', g.th]]) {
    const t = b[k];
    if (!Array.isArray(t) || t.length !== 12 || !t.slice(0, 11).every(isInt) || typeof t[11] !== 'number') { err(`${here}: ${k} needs 12 numbers`); continue; }
    if (t[0] > t[1] || t[2] > t[3] || t[4] > t[5]) err(`${here}: ${k} has more makes than attempts`);
    // our own line must always be exact; the opponent's line of an old cup game may be incomplete on the league site
    if (2 * t[0] + 3 * t[2] + t[4] !== score) (k === 't' || g.c === 'lg' ? err : warn)(`${here}: ${k} gives ${2 * t[0] + 3 * t[2] + t[4]} points, final score is ${score}`);
  }
  if (!Array.isArray(b.p) || !b.p.length) err(`${here}: p (our players) is missing`);
  else {
    for (const r of b.p) {
      if (r.length !== 7 || !r.every((v) => typeof v === 'number')) err(`${here}: player row ${JSON.stringify(r)} needs 7 numbers`);
      else if (!known(r[0])) err(`${here}: #${r[0]} is not in P or XN`);
    }
    if (new Set(b.p.map((r) => r[0])).size !== b.p.length) err(`${here}: a player appears twice`);
    const pts = sum(b.p.map((r) => r[2]));
    if (pts !== g.us) err(`${here}: players' points add up to ${pts}, final score is ${g.us}`);
    if (Array.isArray(b.t) && b.t.length === 12) {
      if (sum(b.p.map((r) => r[4])) !== b.t[7]) err(`${here}: players' assists ≠ team assists`);
      if (sum(b.p.map((r) => r[5])) !== b.t[8]) err(`${here}: players' steals ≠ team steals`);
      if (sum(b.p.map((r) => r[3])) > b.t[6]) err(`${here}: players' rebounds are more than the team's`);
    }
  }
  if (!Array.isArray(b.x)) err(`${here}: x (opponent leaders) must be a list (it may be empty)`);
  else if (!b.x.length) warn(`${here}: no opponent leaders in x${g.us < g.th ? ' – after a loss the game has no MVP card without them' : ''}`);
  else for (const r of b.x) if (r.length !== 5 || typeof r[0] !== 'string' || !r[0] || !r.slice(1).every((v) => typeof v === 'number')) err(`${here}: opponent row ${JSON.stringify(r)} must be [name, pts, reb, ast, index]`);
  if (b.v != null && (!Array.isArray(b.v) || !isUrl(b.v[0]) || !b.v[1])) err(`${here}: v must be [https link, title]`);
  if (b.a != null && (!Array.isArray(b.a) || !isUrl(b.a[0]) || !b.a[1] || !b.a[2])) err(`${here}: a must be [https link, source, title]`);
  if (g.c === 'lg' && Array.isArray(b.t) && b.t.length === 12 && Array.isArray(b.o) && b.o.length === 12 && Array.isArray(b.p)) {
    bxLg.n++;
    b.t.forEach((v, k) => (bxLg.t[k] += v));
    b.o.forEach((v, k) => (bxLg.o[k] += v));
    for (const r of b.p) { bxLg.pts.set(r[0], (bxLg.pts.get(r[0]) || 0) + r[2]); if (r[1] > 0) bxLg.gp.set(r[0], (bxLg.gp.get(r[0]) || 0) + 1); }
  }
}
for (const g of G) if (g.done && !BX[g.i]) warn(`G[${g.i}] (${g.d} ${g.o}): played, but there is no box score in BX yet`);

// ---- FB: the full box scores of both teams (written by "npm run box" from the league's game page) ----
const BXCOLS = ['2-pointers made', '2-pointers tried', '3-pointers made', '3-pointers tried', 'free throws made', 'free throws tried', 'rebounds', 'assists', 'steals', 'blocks', 'turnovers', 'index'];
for (const [key, f] of Object.entries(FB)) {
  const i = +key, g = G[i], at = `FB[${key}]`;
  if (!g) { err(`${at}: there is no game with that index in G`); continue; }
  if (!g.done) { err(`${at}: game ${g.d} has a full box score but no final score in G`); continue; }
  const here = `${at} (${g.d} ${g.o})`, b = BX[i];
  if (!isInt(f.id) || f.id < 1) err(`${here}: id (the league's game id) is missing`);
  const periods = b && Array.isArray(b.q) && Array.isArray(b.q[0]) ? b.q[0].length : null;
  for (const [side, score, bk, whose] of [['u', g.us, 't', 'our'], ['o', g.th, 'o', 'their']]) {
    const rows = f[side];
    if (!Array.isArray(rows) || rows.length < 6) { err(`${here}: ${side} (${whose} rows) is missing or too short`); continue; }
    const badRow = rows.find((r) => !Array.isArray(r) || r.length !== 22 || !(r[0] === '' || isInt(r[0])) || typeof r[1] !== 'string' || !r[1] || !r.slice(2, 20).every(isInt) || !Number.isInteger(r[20]) || !Number.isInteger(r[21]));
    if (badRow) { err(`${here}: ${side} row ${JSON.stringify(badRow).slice(0, 70)} is not a full row (22 values) – run "npm run box -- ${i}" instead of typing it`); continue; }
    const pl = rows.filter((r) => r[0] !== '');
    if (rows.length - pl.length > 1) err(`${here}: ${side} has more than one team line`);
    if (new Set(pl.map((r) => r[0])).size !== pl.length) err(`${here}: ${side} has a shirt number twice`);
    if (pl.filter((r) => r[2] === 1).length !== 5 || pl.some((r) => r[2] !== 0 && r[2] !== 1)) err(`${here}: ${side} must mark exactly 5 starters`);
    for (const r of rows) {
      if (r[5] > r[6] || r[7] > r[8] || r[9] > r[10]) err(`${here}: ${r[1]} has more makes than attempts`);
      if (r[4] !== 2 * r[5] + 3 * r[7] + r[9]) warn(`${here}: ${r[1]} – the league lists ${r[4]} points but shots worth ${2 * r[5] + 3 * r[7] + r[9]} (shown as the league has it)`);
    }
    const col = (k) => sum(rows.map((r) => r[k]));
    if (col(4) !== score) err(`${here}: ${whose} points add up to ${col(4)}, final score is ${score}`);
    if (periods && col(3) !== 200 + 25 * (periods - 4)) err(`${here}: ${whose} minutes add up to ${col(3)}, a game of ${periods} periods has ${200 + 25 * (periods - 4)}`);
    if (b && Array.isArray(b[bk]) && b[bk].length === 12) {
      const tot = [col(5), col(6), col(7), col(8), col(9), col(10), col(11) + col(12), col(17), col(15), col(18), col(16), col(20)];
      tot.forEach((v, k) => { if (v !== b[bk][k]) err(`${here}: ${whose} ${BXCOLS[k]} add up to ${v}, BX[${i}].${bk} says ${b[bk][k]}`); });
    }
    if (side === 'u') {
      for (const r of pl) if (!known(r[0])) err(`${here}: our #${r[0]} ${r[1]} is not in P or XN`);
      if (b && Array.isArray(b.p)) {
        for (const p of b.p) {
          const r = pl.find((x) => x[0] === p[0]);
          if (!r) err(`${here}: #${p[0]} is in BX[${i}].p but not in the full box score`);
          else if ([r[3], r[4], r[11] + r[12], r[17], r[15], r[20]].some((v, k) => v !== p[k + 1])) err(`${here}: #${p[0]} ${r[1]} differs between BX[${i}].p and the full box score`);
        }
        for (const r of pl) if (r[3] > 0 && !b.p.some((p) => p[0] === r[0])) err(`${here}: #${r[0]} ${r[1]} played but is not in BX[${i}].p`);
      }
    } else if (b && Array.isArray(b.x)) {
      for (const x of b.x) {
        const r = pl.find((y) => y[1] === x[0]);
        if (!r) warn(`${here}: "${x[0]}" from BX[${i}].x is not in the full box score under that spelling`);
        else if ([r[4], r[11] + r[12], r[17], r[20]].some((v, k) => v !== x[k + 1])) err(`${here}: ${x[0]} differs between BX[${i}].x and the full box score`);
      }
    }
  }
}
for (const g of G) if (g.done && !FB[g.i]) warn(`G[${g.i}] (${g.d} ${g.o}): played, but the full box score is missing – run "npm run box"`);
// when every league game has its box score, the season totals must be the sum of the games
if (bxLg.n === NG && NG > 0) {
  const map = [[2, 2, '3P'], [3, 3, '3PA'], [4, 4, 'FT'], [5, 5, 'FTA'], [7, 8, 'AST'], [8, 9, 'STL'], [9, 10, 'BLK'], [10, 11, 'TOV']];
  for (const [name, tot, bx] of [['TT', TT, bxLg.t], ['OT', OT, bxLg.o]]) {
    for (const [b, t, label] of map) if (bx[b] !== tot[t]) err(`${name}: ${label} is ${tot[t]}, the league box scores in BX add up to ${bx[b]}`);
    if (bx[0] + bx[2] !== tot[0]) err(`${name}: FG is ${tot[0]}, the league box scores in BX add up to ${bx[0] + bx[2]}`);
    if (bx[1] + bx[3] !== tot[1]) err(`${name}: FGA is ${tot[1]}, the league box scores in BX add up to ${bx[1] + bx[3]}`);
    if (bx[6] !== tot[6] + tot[7]) err(`${name}: rebounds are ${tot[6] + tot[7]}, the league box scores in BX add up to ${bx[6]}`);
  }
  for (const a of P) {
    if (!(a[4] > 0) || a.length !== 21) continue;
    const pts = bxLg.pts.get(a[0]) || 0, gp = bxLg.gp.get(a[0]) || 0;
    if (pts !== a[19]) err(`P #${a[0]} ${a[1]}: ${a[19]} points, the league box scores in BX add up to ${pts}`);
    if (gp !== a[4]) err(`P #${a[0]} ${a[1]}: ${a[4]} games, but he played in ${gp} league box scores in BX`);
  }
}

// ---- PV: game-day previews ----
const PKEYS = ['pts', 'reb', 'ast', 'stl', 'blk', 'min', 'fg', 'p2', 'tp', 'ft'];
for (const [key, v] of Object.entries(PV)) {
  const g = G[+key], at = `PV[${key}]`;
  if (!g) { err(`${at}: there is no game with that index in G`); continue; }
  const here = `${at} (${g.d} ${g.o})`;
  for (const k of ['venue', 'tv', 'coach', 'last', 'prevS', 'src']) if (typeof v[k] !== 'string' || !v[k]) err(`${here}: ${k} is missing`);
  const o = v.opp;
  if (!o || !isInt(o.g) || o.g < 1) err(`${here}: opp.g is missing`);
  else {
    for (const k of ['pts', 'pa', 'reb', 'orb', 'ast', 'stl', 'tov']) if (!isInt(o[k])) err(`${here}: opp.${k} must be a whole number`);
    for (const k of ['fg', 'tp', 'ft']) if (!Array.isArray(o[k]) || o[k].length !== 2 || !o[k].every(isInt) || o[k][0] > o[k][1] || !o[k][1]) err(`${here}: opp.${k} must be [made, attempted]`);
    if (Array.isArray(o.fg) && Array.isArray(o.tp) && Array.isArray(o.ft) && 2 * o.fg[0] + o.tp[0] + o.ft[0] !== o.pts) err(`${here}: opp.pts ${o.pts} ≠ 2×FG + 3P + FT = ${2 * o.fg[0] + o.tp[0] + o.ft[0]}`);
  }
  if (!Array.isArray(v.prev) || v.prev.some((x) => !isDate(x[0]) || !isInt(x[2]) || !isInt(x[3]))) err(`${here}: prev must be rows of [date, home?, us, them]`);
  if (!Array.isArray(v.all) || v.all.length !== 2 || !v.all.every(isInt)) err(`${here}: all must be [our wins, their wins]`);
  if (!Array.isArray(v.watch) || !v.watch.length || v.watch.some((w) => w.length < 4 || w.slice(0, 4).some((s) => typeof s !== 'string'))) err(`${here}: watch must be rows of 4 texts`);
  if (!Array.isArray(v.duel) || !v.duel.length) err(`${here}: duel is missing`);
  else for (const d of v.duel) {
    if (!nos.has(d[0])) err(`${here}: duel player #${d[0]} is not in P`);
    else if (!(P.find((a) => a[0] === d[0])[4] > 0)) err(`${here}: duel player #${d[0]} has no games this season`);
    if (typeof d[1] !== 'string' || typeof d[2] !== 'string' || !Array.isArray(d[3]) || !d[3].length) err(`${here}: duel must be [our #, opponent name, label, rows]`);
    else for (const r of d[3]) if (!PKEYS.includes(r[1]) || typeof r[2] !== 'number') err(`${here}: duel row ${JSON.stringify(r)} must be [label, one of ${PKEYS.join('/')}, number]`);
  }
  for (const k of ['them', 'us']) if (!Array.isArray(v[k]) || v[k].some((s) => typeof s !== 'string')) err(`${here}: ${k} must be a list of texts`);
  if (!Array.isArray(v.art) || v.art.some((a) => a.length !== 5 || !isUrl(a[4]) || (a[0] !== '' && !isDate(a[0])))) err(`${here}: art must be rows of [date or '', source, title, summary, https link]`);
}

// ---- the two date notes in src/index.html ----
{
  const { table, foot } = readNotes();
  if (!table) err('src/index.html: the note under the table ("מצב הטבלה ב־…") is missing');
  if (!foot) err('src/index.html: the footer note ("נתונים נכונים ל־…") is missing');
  else if (!HE_MONTHS.includes(foot[3])) err(`src/index.html: unknown month "${foot[3]}" in the footer note`);
}

for (const w of warnings) console.log('  ! ' + w);
if (errors.length) {
  console.error(`\n✖ data check failed – ${errors.length} problem${errors.length > 1 ? 's' : ''}:`);
  for (const e of errors) console.error('  ✖ ' + e);
  process.exit(1);
}
console.log(`✔ data check passed – ${G.length} games (${W}–${L} in the league), ${P.length} players, ${M.length} media items, ${Object.keys(BX).length} box scores (${Object.keys(FB).length} with full tables), ${Object.keys(PV).length} previews${warnings.length ? `, ${warnings.length} warning${warnings.length > 1 ? 's' : ''}` : ''}`);

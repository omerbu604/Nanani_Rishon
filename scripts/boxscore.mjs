// Full box scores (both teams) for the game pages, read from the league's own game page.
//
//   npm run box                 every played game that has no full box score yet
//   npm run box -- 14           the game at G index 14, read again even if it is already stored
//   npm run box -- --all        every played game, read again
//   npm run box -- --check      compare what is stored with the league site; change nothing
//   add --dry to print without writing, --from <folder> to read saved pages (team.html, g<ID>.html)
//
// It writes the `FB` data in src/js/app.js and prints the matching `BX` lines (quarters, team
// totals, our players, their top three) so nothing has to be copied by hand.
// Nothing is written unless the league's page is complete and adds up.
import { readFileSync, writeFileSync } from 'node:fs';
import { loadData, literalOf, APP_JS } from './lib/data.mjs';
import { TEAM_URL, gameUrl, getPage, parseTeamPage, parseGamePage, isOurs, OURS } from './lib/league.mjs';

const args = process.argv.slice(2);
const flag = f => args.includes(f);
const fromI = args.indexOf('--from'), from = fromI >= 0 ? args[fromI + 1] : null;
const wanted = args.filter((a, i) => /^\d+$/.test(a) && !(fromI >= 0 && i === fromI + 1)).map(Number);
const dry = flag('--dry') || flag('--check');

const D = loadData();
const sum = (rows, k) => rows.reduce((t, r) => t + r[k], 0);

/** What the league's page says about one game, in the app's shapes. */
export function fromLeague(page, g, leagueGame) {
  const ours = page.teams.findIndex(isOurs);
  if (ours < 0 || page.teams.filter(isOurs).length !== 1) throw new Error(`cannot tell which team is ours ("${OURS}") on the league page`);
  if ((ours === 0) !== g.h) throw new Error(`the league lists us as the ${ours === 0 ? 'home' : 'away'} team, the app says ${g.h ? 'home' : 'away'}`);
  const us = page.teams[ours], th = page.teams[1 - ours];
  const need = 200 + 25 * (page.periods - 4);
  for (const t of [us, th]) if (t.total[3] !== need) throw new Error(`the game does not look finished: ${t.title} has ${t.total[3]} minutes played, a full game has ${need}`);
  if (us.total[4] === th.total[4]) throw new Error('the box scores show a tie – the game is not over');
  const order = rows => [...rows.filter(r => r[0] !== ''), ...rows.filter(r => r[0] === '')];
  const fb = { id: leagueGame.id, u: order(us.rows), o: order(th.rows) };
  const tot = rows => [sum(rows, 5), sum(rows, 6), sum(rows, 7), sum(rows, 8), sum(rows, 9), sum(rows, 10), sum(rows, 11) + sum(rows, 12), sum(rows, 17), sum(rows, 15), sum(rows, 18), sum(rows, 16), sum(rows, 20)];
  const bx = {
    q: [us.q, th.q], t: tot(fb.u), o: tot(fb.o),
    p: fb.u.filter(r => r[0] !== '' && r[3] > 0).sort((a, b) => a[0] - b[0]).map(r => [r[0], r[3], r[4], r[11] + r[12], r[17], r[15], r[20]]),
    x: fb.o.filter(r => r[0] !== '').sort((a, b) => b[20] - a[20] || b[4] - a[4]).slice(0, 3).map(r => [r[1], r[4], r[11] + r[12], r[17], r[20]]),
  };
  return { fb, bx, score: [us.total[4], th.total[4]], notes: [...us.notes, ...th.notes], names: [us.title, th.title] };
}

const rowsText = rows => '[' + rows.map(r => JSON.stringify(r)).join(',') + ']';
export const fbText = FB => 'const FB={\n' + Object.keys(FB).map(Number).sort((a, b) => a - b)
  .map(i => ` ${i}:{id:${FB[i].id},\n  u:${rowsText(FB[i].u)},\n  o:${rowsText(FB[i].o)}}`).join(',\n') + '\n};';
const bxText = (i, b) => ` ${i}:{q:${JSON.stringify(b.q)},t:${JSON.stringify(b.t)},o:${JSON.stringify(b.o)},\n  p:${JSON.stringify(b.p)},\n  x:${JSON.stringify(b.x)}}`;

function writeFB(FB) {
  let src = readFileSync(APP_JS, 'utf8');
  const lit = literalOf(src, 'FB'), at = src.indexOf('const FB=' + lit);
  if (at < 0) throw new Error('could not find the FB data in app.js');
  let end = at + ('const FB=' + lit).length;
  if (src[end] === ';') end++;
  src = src.slice(0, at) + fbText(FB) + src.slice(end);
  writeFileSync(APP_JS, src);
}

async function main() {
  const played = D.G.filter(g => g.done).map(g => g.i);
  let todo = wanted.length ? wanted : flag('--all') || flag('--check') ? played : played.filter(i => !D.FB[i]);
  for (const i of todo) if (!D.G[i]) throw new Error(`there is no game with G index ${i}`);
  if (!todo.length) { console.log('✔ every played game already has its full box score'); return; }

  const list = parseTeamPage(await getPage(from ? `${from}/team.html` : TEAM_URL));
  const FB = { ...D.FB }; let changed = 0, bad = 0;
  for (const i of todo) {
    const g = D.G[i], lg = list.filter(x => x.date === g.d), label = `G[${i}] ${g.r} ${g.h ? 'home v' : 'away at'} ${g.o} (${g.d})`;
    try {
      if (lg.length !== 1) throw new Error(`the league's list has ${lg.length} games on ${g.d}`);
      const r = fromLeague(parseGamePage(await getPage(from ? `${from}/g${lg[0].id}.html` : gameUrl(lg[0].id))), g, lg[0]);
      if (g.done && (g.us !== r.score[0] || g.th !== r.score[1])) throw new Error(`the league's box score says ${r.score[0]}–${r.score[1]}, the app has ${g.us}–${g.th}`);
      const same = JSON.stringify(D.FB[i] || null) === JSON.stringify(r.fb);
      console.log(`\n${same ? '=' : flag('--check') ? '≠' : '+'} ${label} – league game ${lg[0].id}: ${r.names[0]} ${r.score[0]}–${r.score[1]} ${r.names[1]}, ${r.fb.u.length} + ${r.fb.o.length} rows` + (same ? ' (already stored, unchanged)' : flag('--check') ? ' – DIFFERS from what is stored' : ''));
      r.notes.forEach(n => console.log(`   note: ${n}`));
      if (!g.done) console.log(`   the app has no score for this game yet – put ${r.score[0]} (us) and ${r.score[1]} (them) into G[${i}]`);
      const b = D.BX[i], diff = b ? ['q', 't', 'o', 'p'].filter(k => JSON.stringify(b[k]) !== JSON.stringify(r.bx[k])) : null;
      if (!b) console.log(`   BX has no entry for this game. From the league page (add v and a yourself):\n${bxText(i, r.bx)}`);
      else if (diff.length) { console.log(`   BX[${i}] differs from the league page in: ${diff.join(', ')}. The league page gives:\n${bxText(i, r.bx)}`); }
      if (!same) { FB[i] = r.fb; changed++; }
    } catch (e) { bad++; console.error(`\n✖ ${label}: ${e.message}`); }
  }
  if (flag('--check')) { console.log(`\n${changed || bad ? '✖' : '✔'} checked ${todo.length} games: ${changed} differ, ${bad} could not be read`); process.exitCode = changed || bad ? 1 : 0; return; }
  if (changed && !dry) { writeFB(FB); console.log(`\n✔ wrote ${changed} full box score${changed > 1 ? 's' : ''} into src/js/app.js`); }
  else console.log(`\n${changed ? `(dry run – ${changed} not written)` : 'nothing to write'}`);
  if (bad) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) main().catch(e => { console.error('✖ ' + e.message); process.exitCode = 1; });

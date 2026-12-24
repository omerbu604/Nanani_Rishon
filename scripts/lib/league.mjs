// Reads the league's own pages (basket.co.il): the team's game list and a game's full box score.
// Nothing here guesses – a page that does not look as expected throws, so a wrong number never reaches the app.
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';

export const LEAGUE = 'https://basket.co.il';
export const TEAM_ID = 2122;
export const TEAM_URL = `${LEAGUE}/team.asp?TeamId=${TEAM_ID}`;
export const gameUrl = id => `${LEAGUE}/game-zone.asp?GameId=${id}`;
/** How the league writes our club's name (the app calls it נהנהני ראשון לציון). */
export const OURS = 'ראשון לציון';

/** One row of a box score, as the app stores it. */
export const ROW = ['no', 'name', 'st', 'min', 'pts', 'm2', 'a2', 'm3', 'a3', 'ftm', 'fta', 'dr', 'or', 'pf', 'fd', 'stl', 'tov', 'ast', 'blk', 'blka', 'idx', 'pm'];
export const TEAM_ROW = 'קבוצתי';

const clean = s => String(s ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const int = (s, what) => {
  const t = clean(s);
  if (!/^-?\d+$/.test(t)) throw new Error(`expected a whole number for ${what}, got "${t}"`);
  return +t;
};
const pair = (s, what) => {
  const m = /^(\d+)\/(\d+)$/.exec(clean(s));
  if (!m) throw new Error(`expected made/attempted for ${what}, got "${clean(s)}"`);
  return [+m[1], +m[2]];
};

/** Get a page as text – from the web, or from a saved file when `src` is a path. */
export async function getPage(src, { tries = 3 } = {}) {
  if (!/^https?:/.test(src)) return readFile(src, 'utf8');
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(src, { headers: { 'user-agent': 'Mozilla/5.0 (fan app data check)', 'accept-language': 'he' }, signal: AbortSignal.timeout(40000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const t = await r.text();
      if (t.length < 2000) throw new Error('the page came back almost empty');
      return t;
    } catch (e) { last = e; await new Promise(r => setTimeout(r, 1500 * (i + 1))); }
  }
  throw new Error(`could not read ${src}: ${last.message}`);
}

const cells = tr => [...tr.children].map(c => clean(c.textContent));

/**
 * The team's page: every game of the season with its league id.
 * → [{id, date:'YYYY-MM-DD', time:'HH:MM'|'' , final:boolean, comp, home, away, score:[home,away]|null, ot}]
 */
export function parseTeamPage(html) {
  const doc = new JSDOM(html).window.document, out = [], seen = new Set();
  for (const a of doc.querySelectorAll('a[href*="game-zone.asp?GameId="]')) {
    const id = +/GameId=(\d+)/i.exec(a.getAttribute('href'))[1], tr = a.closest('tr');
    if (!tr || seen.has(id)) continue;
    const c = cells(tr).filter(Boolean), txt = c.join(' | '), d = /(\d{2})\/(\d{2})\/(\d{4})/.exec(txt);
    const ci = c.findIndex(x => /גביע|ליגת/.test(x));
    if (!d || ci < 0 || !c[ci + 2]) continue;
    seen.add(id);
    const tm = /(?:^|[^\d:])(\d{1,2}:\d{2})(?!\d)/.exec(txt), sc = /^(\d+)-(\d+)(?:\s*\((\d+)\))?$/.exec(c[ci + 3] || '');
    // the page prints a score as visitors-hosts
    out.push({ id, date: `${d[3]}-${d[2]}-${d[1]}`, time: tm ? tm[1].padStart(5, '0') : '', final: !/לא סופי/.test(txt),
      comp: c[ci], home: c[ci + 1], away: c[ci + 2], score: sc ? [+sc[2], +sc[1]] : null, ot: sc && sc[3] ? +sc[3] : 0 });
  }
  if (out.length < 10) throw new Error(`the team page lists only ${out.length} games – its layout may have changed`);
  return out;
}

function parsePlayers(table) {
  const trs = [...table.querySelectorAll('tr')], title = clean(trs[0]?.textContent);
  const head = trs.map(cells).find(c => c[1] === 'שם שחקן');
  const want = ['#', 'שם שחקן', 'חמ', 'דק', 'נק', 'זרק/קלע', '%', 'זרק/קלע', '%', 'זרק/קלע', '%', 'הג', 'הת', 'סהכ', 'של', 'על', 'חט', 'אב', 'אס', 'של', 'על', 'מדד', '+/-'];
  if (!head || head.join('|') !== want.join('|')) throw new Error(`unexpected columns in the box score of "${title}": ${head ? head.join(' ') : 'no header row'}`);
  const rows = []; let total = null;
  for (const tr of trs) {
    const c = cells(tr);
    if (c.length !== want.length || c[1] === 'שם שחקן') continue;
    const who = c[1], w = `${title} / ${who}`;
    const [m2, a2] = pair(c[5], w), [m3, a3] = pair(c[7], w), [ftm, fta] = pair(c[9], w);
    const r = [c[0] === '' ? '' : int(c[0], w), who, c[2] === '*' ? 1 : 0, int(c[3], w), int(c[4], w), m2, a2, m3, a3, ftm, fta,
      int(c[11], w), int(c[12], w), int(c[14], w), int(c[15], w), int(c[16], w), int(c[17], w), int(c[18], w), int(c[19], w), int(c[20], w), int(c[21], w), int(c[22], w)];
    if (int(c[13], w) !== r[11] + r[12]) throw new Error(`${w}: rebounds ${c[13]} are not ${r[11]} + ${r[12]}`);
    if (/^סה"כ$|^סה״כ$/.test(who)) total = r; else rows.push(r);
  }
  if (!total) throw new Error(`no totals row in the box score of "${title}"`);
  if (rows.length < 6) throw new Error(`only ${rows.length} rows in the box score of "${title}"`);
  // the league's totals row is the control: every column we keep must add up to it (+/- has no total)
  for (let k = 3; k <= 20; k++) {
    const s = rows.reduce((t, r) => t + r[k], 0);
    if (s !== total[k]) throw new Error(`"${title}": column ${ROW[k]} adds up to ${s}, the league's total says ${total[k]}`);
  }
  const notes = rows.filter(r => r[4] !== 2 * r[5] + 3 * r[7] + r[9]).map(r => `${r[1]}: the league lists ${r[4]} points, the shots it lists give ${2 * r[5] + 3 * r[7] + r[9]}`);
  const m = /^(.*?)\s*\(\s*מאמן:\s*(.*?)\s*\)\s*$/.exec(title);
  return { title: m ? m[1] : title, coach: m ? m[2] : '', rows, total, notes };
}

/**
 * A game's page → both box scores and the quarter scores.
 * → {teams:[{title, coach, rows, total, notes, q:[..per period..]}, {…}], periods}
 *   teams[0] is the home team, as on the page. A row is ROW; the "קבוצתי" row has no = ''.
 */
export function parseGamePage(html) {
  const doc = new JSDOM(html).window.document;
  const box = [...doc.querySelectorAll('table.stats_tbl')].filter(t => cells(t.querySelectorAll('tr')[2] || t).includes('שם שחקן') || [...t.querySelectorAll('tr')].some(tr => cells(tr)[1] === 'שם שחקן'));
  if (box.length !== 2) throw new Error(`expected 2 box-score tables, found ${box.length} – no statistics yet, or the page changed`);
  const teams = box.map(parsePlayers);
  const qt = [...doc.querySelectorAll('table.stats_tbl.categories')].find(t => clean(t.querySelector('tr')?.textContent).startsWith('תוצאת רבע'));
  if (!qt) throw new Error('no quarter-by-quarter table');
  const qrows = [...qt.querySelectorAll('tr')].map(cells).slice(1).filter(c => c.length > 1);
  if (qrows.length !== 2) throw new Error('the quarter table does not have two teams');
  qrows.forEach((c, i) => { teams[i].q = c.slice(1).filter(x => x !== '').map(x => int(x, 'quarter score')); });
  teams.forEach(t => {
    const s = t.q.reduce((a, b) => a + b, 0);
    if (s !== t.total[4]) throw new Error(`"${t.title}": quarters add up to ${s}, the box score to ${t.total[4]}`);
  });
  if (teams[0].q.length !== teams[1].q.length || teams[0].q.length < 4) throw new Error('quarter scores are incomplete');
  return { teams, periods: teams[0].q.length };
}

export const isOurs = t => t.title.includes(OURS);

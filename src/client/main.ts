/** NBA Weekly Fantasy's screens: Lineup (court, player picker, results), Standings, Leagues, Rules. Runs with no server. */
import config from '../../app.config.json';
import { bestLineup, DEFAULT_RULES as R, HOUSE, lastWeek, lineupError, lineupScore, linePoints, playerScore, pricedNow, season as S, weekCards, weekDone, type Card, type Entry } from '../app';
import { showBuildStamp } from './build_stamp';
import { dateWords, phaseOf, today, weekWords, type Phase } from './calendar';
import { cleanName, entryCode, leagueCode, LIMITS, mergeEntries, readCode, type NamedEntry } from './codes';
import { enter, load, save } from './store';
import { el, render } from './ui';

type Tab = 'lineup' | 'standings' | 'leagues' | 'rules';
type Sort = 'salary' | 'recent' | 'week';
const SORTS: Record<Sort, { label: string; by: (c: Card) => number }> = {
  salary: { label: 'Salary', by: (c) => c.salary },
  recent: { label: 'Last 5', by: (c) => c.recent },
  week: { label: 'Week outlook', by: (c) => c.average * c.games.length },
};
const POS_WORDS = { G: 'Guard', F: 'Forward', C: 'Center' };
const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const LIST_SIZE = 60;

const day = today(S.monday);
const saved = load();
const nextWeek = Math.min(Math.max(Math.floor(day / 7) + 1, R.firstWeek), lastWeek(S));
const phase = (week: number): Phase => phaseOf(week, day, weekDone(S, week));
const weeks: number[] = [];
for (let w = nextWeek; w >= R.firstWeek; w--) weeks.push(w);

const state = { tab: 'lineup' as Tab, week: nextWeek, slot: -1, sort: 'salary' as Sort, search: '', note: '', league: 0, share: '' };

const cardCache = new Map<string, Map<number, Card>>();
/** Cards at the prices of day `priced`: today's by default, an entry's own once it is in. */
function cardsOf(week: number, priced: number = pricedNow(R, S, week)): Map<number, Card> {
  const key = `${week}/${priced}`;
  let m = cardCache.get(key);
  if (!m) { m = new Map(weekCards(R, S, week, priced).map((c) => [c.id, c])); cardCache.set(key, m); }
  return m;
}
const houseCache = new Map<number, number[][]>();
function houseOf(week: number): number[][] {
  let h = houseCache.get(week);
  if (!h) { const cards = [...cardsOf(week).values()]; h = HOUSE.map((b) => bestLineup(R, cards, (c) => b.value(R, c))); houseCache.set(week, h); }
  return h;
}

const money = (n: number): string => `$${n.toLocaleString('en-US')}`;
const pts = (n: number): string => n.toFixed(1);
const lastName = (name: string): string => name.split(' ').slice(1).join(' ') || name;
const initials = (name: string): string => name.split(/[\s-]+/).filter((w) => /^\p{L}/u.test(w) && !/^(jr|sr|ii|iii|iv)\.?$/i.test(w)).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
const playerName = (id: number): string => S.players.find((p) => p.id === id)?.name ?? 'Unknown';
const myName = (): string => saved.name || 'You';

/** appendChild for several nodes (the Workers types redefine Element.append, so the DOM one doesn't type-check here). */
function put(parent: Node, ...children: Node[]): void {
  for (const c of children) parent.appendChild(c);
}

/** Initials in a circle. No photos, logos or team colors. */
function badge(name: string): HTMLElement {
  const node = el('span', { className: 'badge', text: initials(name) });
  node.setAttribute('aria-hidden', 'true');
  return node;
}

function button(text: string, onClick: () => void, className = '', disabled = false): HTMLButtonElement {
  const b = el('button', { text, className, onClick });
  b.type = 'button';
  b.disabled = disabled;
  return b;
}

function draftOf(week: number): number[] {
  const known = cardsOf(week);
  return (saved.drafts[week] ?? R.slots.map(() => 0)).map((id) => (known.has(id) ? id : 0));
}

function keep(): void {
  if (!save(saved)) state.note = "This browser isn't saving, so your picks last until you close the page.";
}

function go(change: Partial<typeof state>): void {
  Object.assign(state, { note: '', share: '' }, change);
  draw();
}

// ---- Lineup ------------------------------------------------------------------------------------------------------

function weekPicker(): HTMLElement {
  const select = el('select');
  select.id = 'week';
  select.setAttribute('aria-label', 'Week');
  for (const w of weeks) {
    const o = el('option', { text: weekWords(S.monday, w) });
    o.value = String(w);
    o.selected = w === state.week;
    select.appendChild(o);
  }
  select.addEventListener('change', () => go({ week: Number(select.value) }));
  return el('div', { className: 'week' }, [select]);
}

/** The half court, hoop at the top, as thin lines. */
const COURT_LINES = ['M0 1H390', 'M127 1V190H263V1', 'M145 190a50 50 0 0 0 100 0', 'M8 1V166C8 332 382 332 382 166V1', 'M170 23H220', 'M186 33a9 9 0 1 0 18 0a9 9 0 1 0 -18 0'];
function courtLines(): Element {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 390 430');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of COURT_LINES) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  return svg;
}

function court(ids: number[], entry?: Entry): HTMLElement {
  const locked = !!entry;
  const known = cardsOf(state.week, entry?.priced);
  const showScore = locked && phase(state.week) !== 'next';
  const spots = R.slots.map((pos, i) => {
    const id = ids[i] ?? 0;
    const c = known.get(id);
    const spot = button('', () => { if (!locked) go({ slot: i, search: '' }); }, `spot spot-${i} ${id ? 'filled' : 'empty'}`);
    if (!id) {
      put(spot, el('span', { className: 'badge', text: '+' }), el('span', { className: 'who', text: `Add a ${POS_WORDS[pos].toLowerCase()}` }));
    } else {
      const name = c?.name ?? playerName(id);
      put(spot, badge(name), el('span', { className: 'who', text: lastName(name) }),
        el('span', { className: 'fact', text: showScore ? `${pts(playerScore(R, S, id, state.week).total)} pts` : c ? `${money(c.salary)} · ${c.games.length} gm` : '' }));
      spot.setAttribute('aria-label', `${POS_WORDS[pos]}: ${name}`);
    }
    if (locked) spot.setAttribute('aria-disabled', 'true');
    return spot;
  });
  return el('div', { className: 'court' }, [courtLines(), ...spots]);
}

function capLine(ids: number[], entry?: Entry): HTMLElement {
  const known = cardsOf(state.week, entry?.priced);
  const left = R.cap - ids.reduce((a, id) => a + (known.get(id)?.salary ?? 0), 0);
  return el('div', { className: `cap ${left < 0 ? 'over' : ''}` }, [
    el('strong', { text: left < 0 ? `${money(-left)} over` : `${money(left)} left` }), el('span', { text: `${ids.filter(Boolean).length} of ${ids.length} picked` }),
  ]);
}

function submit(ids: number[]): void {
  const entry = enter(state.week, ids);
  if (typeof entry === 'string') return go({ note: entry });
  saved.entries[state.week] = entry;
  state.note = '';
  keep();
  draw();
  scrollTo(0, 0);
}

/** Every screen is a top part on the pale ground and a white sheet below it. */
interface Screen { top: Node[]; sheet: Node[] }

function lineupScreen(): Screen {
  const w = state.week;
  const p = phase(w);
  const entry = saved.entries[w];
  if (entry) return p === 'next' ? lockedIn(entry) : results(entry);
  if (p === 'live') {
    return { top: [], sheet: [el('h2', { text: 'This week is being played' }), el('p', { text: `Entries closed Sunday, ${dateWords(S.monday, w * 7 - 1)}. Draft for next week, or replay a finished one and see your score right away.` }),
      el('div', { className: 'row' }, [button('Draft next week', () => go({ week: nextWeek })), button('Replay a week', () => go({ week: w - 1 }), 'quiet')])] };
  }
  const ids = draftOf(w);
  const full = ids.every(Boolean);
  const error = full ? lineupError(R, cardsOf(w), ids) : null;
  const sunday = dateWords(S.monday, w * 7 - 1, { weekday: 'short', month: 'short', day: 'numeric' });
  const lead = p === 'done' ? 'Priced as of that Sunday. Scores right away.' : `Submit by ${sunday}, midnight Eastern.`;
  const clear = button('Clear', () => { delete saved.drafts[w]; keep(); go({}); }, 'quiet', !ids.some(Boolean));
  const send = button('Submit lineup', () => submit(ids), 'main', !full || !!error);
  send.id = 'submit';
  return { top: [el('p', { className: 'lead', text: lead }), court(ids)], sheet: [
    capLine(ids),
    ...(error ? [el('p', { className: 'warn', text: error })] : []),
    el('div', { className: 'row actions' }, [send, clear]),
    ...(p === 'next' ? [el('p', { className: 'aside' }, [el('span', { text: "Can't wait? " }), button('Replay a finished week', () => go({ week: weeks.find((x) => phase(x) === 'done') ?? w }), 'link')])] : []),
  ] };
}

function lockedIn(entry: Entry): Screen {
  return { top: [
    el('p', { className: 'lead', text: `You're in. Scoring starts ${dateWords(S.monday, state.week * 7, { weekday: 'short', month: 'short', day: 'numeric' })}.` }), court(entry.ids, entry),
  ], sheet: [
    capLine(entry.ids, entry),
    el('div', { className: 'row actions' }, [
      button('Change lineup', () => { saved.drafts[state.week] = [...entry.ids]; delete saved.entries[state.week]; keep(); go({ note: "You're out until you submit again, at today's prices." }); }, 'quiet'),
      button('Share entry', () => go({ tab: 'leagues' }), 'main'),
    ]),
  ] };
}

function results(entry: Entry): Screen {
  const w = state.week;
  const ids = entry.ids;
  const done = phase(w) === 'done';
  const total = lineupScore(R, S, ids, w);
  const board = standings(w, []);
  const place = board.findIndex((x) => x.me) + 1;
  const top = [
    el('div', { className: 'final' }, [el('strong', { text: pts(total) }), el('span', { text: done ? `${ordinal(place)} of ${board.length} against the house` : `so far, through ${dateWords(S.monday, S.through)}` })]),
    court(ids, entry),
  ];
  const out: Node[] = [el('h2', { text: 'Game by game' }), boxTable(ids, w)];
  if (done) {
    const cards = [...cardsOf(w).values()];
    const totals = new Map(cards.map((c) => [c.id, playerScore(R, S, c.id, w).total]));
    const best = bestLineup(R, cards, (c) => totals.get(c.id) ?? 0);
    out.push(el('h2', { text: `The perfect five scored ${pts(lineupScore(R, S, best, w))}` }), el('p', { text: `${best.map((id) => `${playerName(id)} (${pts(totals.get(id) ?? 0)})`).join(', ')}.` }));
    const older = weeks.filter((x) => x < w && phase(x) === 'done' && !saved.entries[x])[0];
    out.push(el('div', { className: 'row actions' }, [button('See standings', () => go({ tab: 'standings' }), 'main'), ...(older ? [button('Replay another week', () => go({ week: older }), 'quiet')] : [])]));
  }
  return { top, sheet: out };
}

const ordinal = (n: number): string => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

function boxTable(ids: number[], week: number): HTMLElement {
  const head = el('tr', {}, [el('th', { text: 'Player' }), ...DAYS.map((d) => el('th', { text: d })), el('th', { text: 'Total' })]);
  const known = cardsOf(week);
  const rows = ids.map((id) => {
    const score = playerScore(R, S, id, week);
    const games = new Set((known.get(id)?.games ?? []).map((g) => g.day));
    const cells = DAYS.map((_, i) => {
      const d = week * 7 + i;
      const line = score.lines.find((l) => l.day === d);
      const sat = !line && games.has(d) && d <= S.through;
      const td = el('td', { text: line ? String(Math.round(line.points)) : sat ? 'out' : games.has(d) ? '·' : '', className: sat ? 'sat' : '' });
      if (line) td.title = `${line.line[2]} pts, ${line.line[3]} reb, ${line.line[4]} ast, ${line.line[5]} stl, ${line.line[6]} blk, ${line.line[7]} to`;
      return td;
    });
    return el('tr', {}, [el('th', { text: lastName(playerName(id)) }), ...cells, el('td', { className: 'sum', text: pts(score.total) })]);
  });
  return el('table', { className: 'box' }, [el('thead', {}, [head]), el('tbody', {}, rows)]);
}

// ---- Player picker -----------------------------------------------------------------------------------------------

function openPicker(): void {
  const w = state.week;
  const slot = state.slot;
  const pos = R.slots[slot];
  if (!pos) return;
  const ids = draftOf(w);
  const known = cardsOf(w);
  const others = ids.filter((_, i) => i !== slot);
  const room = R.cap - others.reduce((a, id) => a + (known.get(id)?.salary ?? 0), 0);
  const dialog = el('dialog', { className: 'picker' });
  const list = el('ul', { className: 'players' });
  const pick = (id: number): void => {
    ids[slot] = id;
    saved.drafts[w] = ids;
    state.slot = -1;
    dialog.close();
    keep();
    draw();
  };
  const fill = (): void => {
    const q = state.search.trim().toLowerCase();
    const all = [...known.values()].filter((c) => c.pos === pos && !others.includes(c.id) && (!q || c.name.toLowerCase().includes(q) || `${c.team} ${S.teams[c.team]?.name ?? ''}`.toLowerCase().includes(q)));
    all.sort((a, b) => SORTS[state.sort].by(b) - SORTS[state.sort].by(a) || b.salary - a.salary);
    list.replaceChildren(...all.slice(0, LIST_SIZE).map((c) => row(c, room, c.id === ids[slot], () => pick(c.id))));
    if (!all.length) list.appendChild(el('li', { className: 'none', text: 'No players match that search.' }));
    if (all.length > LIST_SIZE) list.appendChild(el('li', { className: 'none', text: `${all.length - LIST_SIZE} more. Search by name or team to find them.` }));
  };
  const search = el('input');
  search.type = 'search';
  search.id = 'search';
  search.placeholder = 'Search name or team';
  search.setAttribute('aria-label', 'Search name or team');
  search.addEventListener('input', () => { state.search = search.value; fill(); });
  const sorts = el('div', { className: 'chips' }, (Object.keys(SORTS) as Sort[]).map((k) => {
    const b = button(SORTS[k].label, () => {
      state.sort = k;
      for (const x of sorts.children) x.setAttribute('aria-pressed', String(x === b));
      fill();
      list.scrollTop = 0;
    });
    b.setAttribute('aria-pressed', String(k === state.sort));
    return b;
  }));
  put(dialog, el('header', {}, [el('h2', { text: `Pick a ${POS_WORDS[pos].toLowerCase()}` }), el('span', { text: `${money(room)} to spend` }), button('Close', () => dialog.close(), 'quiet')]), search, sorts, list);
  dialog.addEventListener('close', () => { state.slot = -1; dialog.remove(); });
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  document.body.appendChild(dialog);
  fill();
  dialog.showModal();
  list.tabIndex = -1;
  list.focus();
}

function row(c: Card, room: number, chosen: boolean, onPick: () => void): HTMLElement {
  const b = button('', onPick, `player ${c.salary > room ? 'dear' : ''} ${chosen ? 'chosen' : ''}`);
  const opponents = c.games.map((g) => `${g.home ? '' : '@'}${g.opp}`).join(' ');
  put(b, badge(c.name), el('span', { className: 'about' }, [
    el('strong', { text: c.name }), el('span', { text: S.teams[c.team]?.name ?? c.team }),
    el('span', { className: 'slate', text: c.games.length ? `${c.games.length} games: ${opponents}` : 'No games this week' }),
    ...(c.missed >= R.outAfter ? [el('span', { className: 'warn', text: `Missed the last ${c.missed} team games` })] : []),
  ]), el('span', { className: 'price' }, [el('strong', { text: money(c.salary) }), el('span', { text: `avg ${pts(c.average)}` }), el('span', { text: `last 5 ${pts(c.recent)}` })]));
  return el('li', {}, [b]);
}

// ---- Standings ---------------------------------------------------------------------------------------------------

interface Standing { name: string; how: string; score: number; me: boolean }
function standings(week: number, friends: NamedEntry[]): Standing[] {
  const mine = saved.entries[week];
  return [
    ...(mine ? [{ name: myName(), how: '', score: lineupScore(R, S, mine.ids, week), me: true }] : []),
    ...friends.filter((e) => e.week === week && e.name.toLowerCase() !== myName().toLowerCase()).map((e) => ({ name: e.name, how: '', score: lineupScore(R, S, e.ids, week), me: false })),
    ...houseOf(week).map((ids, i) => ({ name: HOUSE[i]!.name, how: HOUSE[i]!.how, score: lineupScore(R, S, ids, week), me: false })),
  ].sort((a, b) => b.score - a.score || Number(b.me) - Number(a.me));
}

const boardList = (rows: Standing[]): HTMLElement =>
  el('ol', { className: 'board' }, rows.map((x) => el('li', { className: x.me ? 'me' : '' }, [el('span', { className: 'about' }, [el('strong', { text: x.name }), ...(x.how ? [el('span', { text: x.how })] : [])]), el('strong', { className: 'score', text: pts(x.score) })])));

function standingsScreen(): Node[] {
  const w = state.week;
  const everyone = saved.leagues.flatMap((l) => l.entries);
  const friends = mergeEntries([], everyone);
  const entered = weeks.filter((x) => saved.entries[x] && phase(x) !== 'next');
  const out: Node[] = [];
  if (phase(w) === 'next') out.push(el('p', { text: 'Scores start Monday. Pick a finished week above to see how it came out.' }));
  else if (!saved.entries[w] && phase(w) === 'done') out.push(el('p', { text: 'Replay this week first, then see where you land. The scores stay hidden so they give nothing away.' }), button('Replay this week', () => go({ tab: 'lineup' }), 'main'));
  else out.push(boardList(standings(w, friends)));
  if (entered.length) {
    const sum = new Map<string, Standing>();
    const add = (x: Standing): void => { const s = sum.get(x.name); if (s) s.score += x.score; else sum.set(x.name, { ...x, how: '' }); };
    for (const x of entered) for (const s of standings(x, [])) add(s);
    out.push(el('h2', { text: `Your season: ${entered.length} ${entered.length === 1 ? 'week' : 'weeks'}` }), boardList([...sum.values()].sort((a, b) => b.score - a.score)));
  }
  out.push(el('p', { className: 'aside', text: 'The bots are house entries, not people. A public leaderboard with everyone on it needs a server, which this version does not have yet.' }));
  return out;
}

// ---- Leagues -----------------------------------------------------------------------------------------------------

function field(id: string, label: string, value: string, max: number): [HTMLElement, HTMLInputElement] {
  const input = el('input');
  input.id = id;
  input.value = value;
  input.maxLength = max;
  input.autocomplete = 'off';
  const l = el('label', { text: label });
  l.htmlFor = id;
  return [el('div', { className: 'field' }, [l, input]), input];
}

function copyBox(code: string): HTMLElement {
  const box = el('textarea', { text: code, className: 'code' });
  box.readOnly = true;
  box.setAttribute('aria-label', 'Code to share');
  const b = button('Copy code', () => {
    box.select();
    navigator.clipboard?.writeText(code).then(() => { b.textContent = 'Copied'; }, () => { b.textContent = 'Select and copy it above'; });
  }, 'main');
  return el('div', { className: 'share' }, [box, b]);
}

function leaguesScreen(): Node[] {
  const w = state.week;
  const [nameField, nameInput] = field('name', 'Your name', saved.name, LIMITS.name);
  nameInput.addEventListener('change', () => { saved.name = cleanName(nameInput.value); keep(); draw(); });
  const mine = saved.entries[w];
  const out: Node[] = [el('p', { text: 'Everyone sends their code, everyone pastes the others in. No accounts.' }), nameField];

  out.push(el('h2', { text: `Your entry for ${weekWords(S.monday, w)}` }));
  if (!mine) out.push(el('p', { text: 'Submit a lineup for this week and its code shows up here.' }));
  else if (!saved.name) out.push(el('p', { text: 'Add your name above so friends know whose lineup it is.' }));
  else out.push(copyBox(entryCode({ ...mine, name: saved.name })));

  const [codeField, codeInput] = field('code', "Paste a friend's code or a league code", '', LIMITS.code);
  const [newField, newInput] = field('league', 'New league name', '', LIMITS.name);
  const league = saved.leagues[state.league];
  out.push(el('h2', { text: 'Leagues' }));
  if (saved.leagues.length) {
    const chips = el('div', { className: 'chips' }, saved.leagues.map((l, i) => { const b = button(l.name, () => go({ league: i })); b.setAttribute('aria-pressed', String(i === state.league)); return b; }));
    out.push(chips);
  }
  if (league) {
    const ready = phase(w) !== 'next' && (mine || phase(w) === 'live');
    const inWeek = league.entries.filter((e) => e.week === w);
    const names = [...(mine ? [myName()] : []), ...inWeek.map((e) => e.name).filter((n) => n.toLowerCase() !== myName().toLowerCase())];
    out.push(ready ? boardList(standings(w, league.entries)) : el('p', { text: `${names.length ? `In for this week: ${names.join(', ')}.` : 'Nobody is in for this week yet.'} ${phase(w) === 'done' ? 'Submit yours to see the scores.' : ''}` }));
    out.push(codeField, el('div', { className: 'row' }, [
      button('Add code', () => {
        const got = readCode(codeInput.value);
        if (!got || !got.entries.length) return go({ note: "That code didn't work. Check it was copied whole, and that it's for a week you can see here." });
        const before = league.entries.length;
        league.entries = mergeEntries(league.entries, got.entries);
        const added = league.entries.length - before;
        keep();
        go({ week: weeks.includes(got.entries[0]!.week) ? got.entries[0]!.week : w, note: added ? `Added ${got.entries.map((e) => e.name).join(', ')}.` : 'Already in. The first entry someone sends for a week is the one that counts.' });
      }, 'main'),
      button('Share league', () => {
        const own: NamedEntry[] = saved.name ? weeks.filter((x) => saved.entries[x]).map((x) => ({ ...saved.entries[x]!, name: saved.name })) : [];
        go({ share: leagueCode({ name: league.name, entries: mergeEntries(own, league.entries) }) });
      }, 'quiet'),
    ]));
    if (state.share) out.push(copyBox(state.share));
  } else out.push(codeField, button('Join with code', () => {
    const got = readCode(codeInput.value);
    if (!got || (!got.name && !got.entries.length)) return go({ note: "That code didn't work. Check it was copied whole." });
    saved.leagues.push({ name: got.name ?? 'My league', entries: mergeEntries([], got.entries) });
    keep();
    const first = got.entries[0]?.week;
    go({ league: saved.leagues.length - 1, week: first !== undefined && weeks.includes(first) ? first : w, note: 'League added.' });
  }, 'main'));
  out.push(newField, button('Start league', () => {
    const name = cleanName(newInput.value);
    if (!name) return go({ note: 'Give the league a name.' });
    if (saved.leagues.length >= LIMITS.leagues) return go({ note: `You can keep ${LIMITS.leagues} leagues.` });
    saved.leagues.push({ name, entries: [] });
    keep();
    go({ league: saved.leagues.length - 1 });
  }, 'quiet'));
  out.push(el('p', { className: 'aside', text: "Codes are on the honor system: they can't prove a lineup was in before Monday, so send yours by Sunday night." }));
  return out;
}

// ---- Rules and frame ---------------------------------------------------------------------------------------------

function rulesScreen(): Node[] {
  const s = R.scoring;
  const sample = linePoints(R, [0, '', 25, 10, 8, 2, 1, 3]);
  const list = (items: string[]): HTMLElement => el('ul', {}, items.map((text) => el('li', { text })));
  return [
    el('h2', { text: 'How a week works' }),
    list(['Pick two guards, two forwards and a center.', 'Submit any day up to Sunday at midnight, Eastern time.', 'Every game they play from Monday through the next Sunday counts. A player who sits scores zero that night.']),
    el('h2', { text: 'Scoring' }),
    el('dl', {}, ([['Point', s.points], ['Rebound', s.rebounds], ['Assist', s.assists], ['Steal', s.steals], ['Block', s.blocks], ['Turnover', s.turnovers]] as const).map(([k, v]) => el('div', {}, [el('dt', { text: k }), el('dd', { text: String(v) })]))),
    el('p', { text: `So 25 points, 10 rebounds, 8 assists, 2 steals, a block and 3 turnovers is ${pts(sample)}.` }),
    el('h2', { text: 'Salaries' }),
    el('p', { text: `A player costs ${money(R.salaryPerPoint)} for each fantasy point he averages this season, and never less than ${money(R.salaryMin)}. Prices move with every game until Saturday night, and yours lock when you submit. You have ${money(R.cap)}. The edge is in what the price ignores: how many games he has, who is heating up and who is hurt.` }),
    el('h2', { text: 'Where the numbers come from' }),
    el('p', { text: `${S.source}. Complete through ${dateWords(S.monday, S.through, { month: 'long', day: 'numeric', year: 'numeric' })}. Changes made: trimmed to the stats used here, and fantasy points and salaries worked out from them. Not affiliated with or endorsed by the NBA, its teams or its players.` }),
  ];
}

const TABS: Record<Tab, string> = { lineup: 'Lineup', standings: 'Standings', leagues: 'Leagues', rules: 'Rules' };

function draw(): void {
  const pages: Record<Tab, () => Screen> = {
    lineup: lineupScreen,
    standings: () => ({ top: [], sheet: standingsScreen() }),
    leagues: () => ({ top: [], sheet: leaguesScreen() }),
    rules: () => ({ top: [], sheet: rulesScreen() }),
  };
  const { top, sheet } = pages[state.tab]();
  const nav = el('nav', {}, (Object.keys(TABS) as Tab[]).map((t) => {
    const b = button(TABS[t], () => { go({ tab: t }); scrollTo(0, 0); });
    b.id = `tab-${t}`;
    if (t === state.tab) b.setAttribute('aria-current', 'page');
    return b;
  }));
  const note = el('p', { className: 'note', text: state.note });
  note.setAttribute('role', 'status');
  render(el('main', {}, [
    el('header', { className: 'top' }, [el('h1', { text: config.title }), ...(state.tab === 'rules' ? [] : [weekPicker()])]),
    ...(state.note ? [note] : []), ...top, el('section', { className: 'sheet' }, sheet), nav,
  ]));
  if (state.slot >= 0) openPicker();
}

draw();
showBuildStamp();

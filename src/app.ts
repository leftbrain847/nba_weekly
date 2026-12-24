/**
 * NBA Weekly Fantasy: pick a starting five (G, G, F, F, C) under a salary cap; it scores every game they play Monday to
 * Sunday. All logic here is pure and deterministic (no clock, no I/O), so a server can replay an entry to check it.
 */
import type { GameModule } from '@app-builder/host';
import config from '../app.config.json';
import seasonJson from './data/season.json';

export type Pos = 'G' | 'F' | 'C';
/** [day, team, points, rebounds, assists, steals, blocks, turnovers]; only games the player appeared in. */
export type Line = [number, string, number, number, number, number, number, number];
export interface Player { id: number; name: string; pos: Pos; team: string; log: Line[] }
export interface Team { name: string }
export interface Season {
  source: string;
  /** ISO date of day 0, the Monday of opening week. */
  monday: string;
  /** Last day with complete box scores. */
  through: number;
  teams: Record<string, Team>;
  games: [number, string, string][];
  players: Player[];
}

export interface Rules {
  slots: Pos[];
  cap: number;
  /** Salary = season average in fantasy points x this, rounded to salaryStep, never under salaryMin. */
  salaryPerPoint: number;
  salaryStep: number;
  salaryMin: number;
  /** A player needs this many games before the week to have a price. */
  minGames: number;
  /** First playable week: by then most players have enough games for a fair price. */
  firstWeek: number;
  /** Fantasy points per stat, in Line order. */
  scoring: { points: number; rebounds: number; assists: number; steals: number; blocks: number; turnovers: number };
  /** Games in the "recent form" average. */
  recentGames: number;
  /** Missing this many straight team games marks a player as sitting out. */
  outAfter: number;
  /** Prices use games through at most this many days before the Monday: 2 = Saturday, so they hold still all Sunday. */
  priceLead: number;
  /** Entries open this many days before the Monday, so a lineup can't claim prices older than that. */
  opensBefore: number;
}

export const DEFAULT_RULES: Rules = {
  slots: ['G', 'G', 'F', 'F', 'C'],
  cap: 35000,
  salaryPerPoint: 200,
  salaryStep: 100,
  salaryMin: 3000,
  minGames: 3,
  firstWeek: 2,
  scoring: { points: 1, rebounds: 1.2, assists: 1.5, steals: 3, blocks: 3, turnovers: -1 },
  recentGames: 5,
  outAfter: 2,
  priceLead: 2,
  opensBefore: 7,
};

export const season = seasonJson as unknown as Season;

/** Tenths, so sums of 1.2s and 1.5s show the way people add them. */
const tenth = (n: number): number => Math.round(n * 10) / 10;
const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export function linePoints(r: Rules, l: Line): number {
  const s = r.scoring;
  return tenth(l[2] * s.points + l[3] * s.rebounds + l[4] * s.assists + l[5] * s.steals + l[6] * s.blocks + l[7] * s.turnovers);
}

export interface Card {
  id: number;
  name: string;
  pos: Pos;
  team: string;
  salary: number;
  average: number;
  recent: number;
  played: number;
  /** Straight team games missed going into the week. */
  missed: number;
  /** This week's games, in order. */
  games: { day: number; opp: string; home: boolean }[];
}

/** The last day of games in a price, for someone submitting now: today's data, but never past that Saturday. */
export function pricedNow(r: Rules, s: Season, week: number): number {
  const from = week * 7;
  return Math.max(from - r.opensBefore - r.priceLead, Math.min(from - r.priceLead, s.through));
}

/**
 * Everything a player could know when picking for `week`: prices and form from before it, and its schedule.
 * `priced` is the last day of games in the prices; an entry keeps the prices from the day it was submitted.
 */
export function weekCards(r: Rules, s: Season, week: number, priced: number = pricedNow(r, s, week)): Card[] {
  const from = week * 7;
  const cutoff = Math.min(priced, from - r.priceLead);
  const schedule = new Map<string, Card['games']>();
  const before = new Map<string, number[]>();
  for (const [day, home, away] of s.games) {
    if (day >= from && day < from + 7) {
      for (const [team, opp, atHome] of [[home, away, true], [away, home, false]] as const) {
        const list = schedule.get(team) ?? [];
        list.push({ day, opp, home: atHome });
        schedule.set(team, list);
      }
    } else if (day <= Math.min(cutoff, s.through)) {
      for (const team of [home, away]) {
        const list = before.get(team) ?? [];
        list.push(day);
        before.set(team, list);
      }
    }
  }
  const cards: Card[] = [];
  for (const p of s.players) {
    const past = p.log.filter((l) => l[0] <= cutoff);
    const last = past[past.length - 1];
    if (!last || past.length < r.minGames) continue;
    // The upcoming week uses today's roster; an old week uses the team he was on then.
    const team = from > s.through ? p.team : last[1];
    const points = past.map((l) => linePoints(r, l));
    const average = mean(points);
    cards.push({
      id: p.id, name: p.name, pos: p.pos, team,
      salary: Math.max(r.salaryMin, Math.round((average * r.salaryPerPoint) / r.salaryStep) * r.salaryStep),
      average: tenth(average),
      recent: tenth(mean(points.slice(-r.recentGames))),
      played: past.length,
      missed: (before.get(team) ?? []).filter((d) => d > last[0]).length,
      games: schedule.get(team) ?? [],
    });
  }
  return cards.sort((a, b) => b.salary - a.salary || b.average - a.average || a.id - b.id);
}

/** Why a lineup can't be entered, or null if it can. `ids` are in slot order. */
export function lineupError(r: Rules, cards: Map<number, Card>, ids: readonly number[]): string | null {
  if (ids.length !== r.slots.length) return `Pick ${r.slots.length} players.`;
  if (new Set(ids).size !== ids.length) return 'The same player is in twice.';
  let total = 0;
  for (const [i, id] of ids.entries()) {
    const card = cards.get(id);
    if (!card) return 'A player has no price this week.';
    if (card.pos !== r.slots[i]) return `${card.name} can't play ${r.slots[i]}.`;
    total += card.salary;
  }
  return total > r.cap ? 'That lineup is over the cap.' : null;
}

export interface PlayerScore { id: number; total: number; lines: { day: number; points: number; line: Line }[] }

export function playerScore(r: Rules, s: Season, id: number, week: number): PlayerScore {
  const from = week * 7;
  const lines = (s.players.find((p) => p.id === id)?.log ?? [])
    .filter((l) => l[0] >= from && l[0] < from + 7)
    .map((line) => ({ day: line[0], points: linePoints(r, line), line }));
  return { id, lines, total: tenth(lines.reduce((a, l) => a + l.points, 0)) };
}

export const lineupScore = (r: Rules, s: Season, ids: readonly number[], week: number): number =>
  tenth(ids.reduce((a, id) => a + playerScore(r, s, id, week).total, 0));

export const lastWeek = (s: Season): number => Math.floor(Math.max(...s.games.map((g) => g[0])) / 7);
export const weekDone = (s: Season, week: number): boolean => s.through >= Math.min(week * 7 + 6, Math.max(...s.games.map((g) => g[0])));

/** The best lineup under the cap for any way of valuing a player. Exact, not greedy. Ids come back in slot order. */
export function bestLineup(r: Rules, cards: Card[], value: (c: Card) => number): number[] {
  type Combo = { cost: number; value: number; ids: number[] };
  // Per position: every way to fill its slots, keeping only combos that no cheaper combo beats.
  const frontier = (combos: Combo[]): Combo[] => {
    combos.sort((a, b) => a.cost - b.cost || b.value - a.value);
    const out: Combo[] = [];
    let top = -Infinity;
    for (const c of combos) if (c.value > top) { out.push(c); top = c.value; }
    return out;
  };
  const group = (pos: Pos, count: number): Combo[] => {
    // A player beaten on price and value by `count` others can never be needed.
    const pool: Combo[] = [];
    for (const c of cards.filter((x) => x.pos === pos).map((x) => ({ cost: x.salary, value: value(x), ids: [x.id] })).sort((a, b) => a.cost - b.cost || b.value - a.value)) {
      if (pool.filter((x) => x.value >= c.value).length < count) pool.push(c);
    }
    let combos: Combo[] = [{ cost: 0, value: 0, ids: [] }];
    let sets = combos.map((c) => ({ c, next: 0 }));
    for (let n = 0; n < count; n++) {
      sets = sets.flatMap(({ c, next }) => pool.slice(next).map((p, i) => ({ c: { cost: c.cost + p.cost, value: c.value + p.value, ids: [...c.ids, ...p.ids] }, next: next + i + 1 })));
    }
    combos = sets.map((x) => x.c);
    return frontier(combos);
  };
  const order = [...new Set(r.slots)];
  let all: Combo[] = [{ cost: 0, value: 0, ids: [] }];
  for (const pos of order) {
    const g = group(pos, r.slots.filter((x) => x === pos).length);
    all = frontier(all.flatMap((a) => g.filter((b) => a.cost + b.cost <= r.cap).map((b) => ({ cost: a.cost + b.cost, value: a.value + b.value, ids: [...a.ids, ...b.ids] }))));
  }
  const best = all[all.length - 1]?.ids ?? [];
  // Back to slot order.
  const byPos = new Map(order.map((pos) => [pos, best.filter((id) => cards.find((c) => c.id === id)?.pos === pos)]));
  return r.slots.map((pos) => byPos.get(pos)?.shift() ?? 0);
}

/** House entries: simple public strategies, so there is always someone to beat. They see only what a player sees. */
export const HOUSE: { name: string; how: string; value: (r: Rules, c: Card) => number }[] = [
  { name: 'Schedule Bot', how: 'season average times games this week', value: (r, c) => (c.missed >= r.outAfter ? 0 : c.average * c.games.length) },
  { name: 'Hot Hand Bot', how: 'last five games times games this week', value: (r, c) => (c.missed >= r.outAfter ? 0 : c.recent * c.games.length) },
  { name: 'Big Name Bot', how: 'chases stars, ignores the schedule', value: (r, c) => (c.missed >= r.outAfter || !c.games.length ? 0 : c.average ** 2) },
];

export interface Run { entry: Entry | null }
/** `priced`: the last day of games in the salaries it was entered at. */
export interface Entry { week: number; ids: number[]; priced: number }

export function parseEntry(raw: unknown): Entry | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const e = raw as Record<string, unknown>;
  if (Object.keys(e).length !== 3 || !Number.isInteger(e.week) || !Number.isInteger(e.priced) || !Array.isArray(e.ids)) return null;
  if (e.ids.length !== DEFAULT_RULES.slots.length || !e.ids.every((x) => Number.isInteger(x) && x > 0)) return null;
  return { week: e.week as number, ids: e.ids as number[], priced: e.priced as number };
}

export function entryError(r: Rules, s: Season, e: Entry): string | null {
  if (e.week < r.firstWeek || e.week > lastWeek(s)) return 'That week is not playable.';
  const from = e.week * 7;
  if (e.priced > from - r.priceLead || e.priced < from - r.opensBefore - r.priceLead) return 'Those prices are not from that week.';
  return lineupError(r, new Map(weekCards(r, s, e.week, e.priced).map((c) => [c.id, c])), e.ids);
}

export const app: GameModule<Rules, null, never, null> = {
  id: config.id,
  defaultConfig: DEFAULT_RULES,
  // Solo apps have no room; these limits are unused but required by the contract.
  limits: { tickHz: 0, snapshotHz: 0, minPlayers: 1, maxPlayers: 1, maxMsgBytes: 256, maxInputsPerSec: 5 },
  parseInput: () => null,
  init: () => null,
  onInput: () => undefined,
  viewFor: () => null,
  isOver: () => true,
  // One segment = one entry for a finished week. Weekly entries with a real lock need server-side entry times.
  solo: {
    start: (): Run => ({ entry: null }),
    parseSegment: parseEntry,
    apply: (rules, run, seg) => {
      const e = seg as Entry;
      if ((run as Run).entry) return { error: 'already entered' };
      if (!weekDone(season, e.week)) return { error: 'that week is not finished' };
      const why = entryError(rules, season, e);
      return why ? { error: why } : { run: { entry: e } };
    },
    isOver: (run) => (run as Run).entry !== null,
    score: (run) => { const e = (run as Run).entry; return e ? lineupScore(DEFAULT_RULES, season, e.ids, e.week) : 0; },
    maxSegmentBytes: 256,
    maxSegments: 1,
  },
};

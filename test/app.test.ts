import { describe, expect, it } from 'vitest';
import { app, bestLineup, DEFAULT_RULES as R, entryError, HOUSE, lastWeek, lineupError, lineupScore, linePoints, parseEntry, playerScore, pricedNow, season, weekCards, weekDone, type Line, type Player, type Season } from '../src/app';
import { phaseOf, today, weekWords } from '../src/client/calendar';
import { entryCode, leagueCode, mergeEntries, readCode } from '../src/client/codes';

const line = (day: number, team: string, points: number): Line => [day, team, points, 0, 0, 0, 0, 0];
const player = (id: number, pos: Player['pos'], log: Line[], team = 'AAA'): Player => ({ id, name: `P ${id}`, pos, team, log });
const mini = (players: Player[], through = 13): Season => ({
  source: '', monday: '2026-10-19', through, teams: {}, players,
  games: [[1, 'AAA', 'BBB'], [3, 'AAA', 'BBB'], [5, 'AAA', 'BBB'], [6, 'AAA', 'BBB'], [7, 'AAA', 'BBB'], [9, 'BBB', 'AAA'], [13, 'AAA', 'BBB'], [14, 'AAA', 'BBB']],
});

describe('scoring', () => {
  it('uses standard weights', () => expect(linePoints(R, [0, '', 25, 10, 8, 2, 1, 3])).toBe(25 + 12 + 12 + 6 + 3 - 3));
  it('counts Monday through Sunday only', () => {
    const s = mini([player(1, 'G', [line(6, 'AAA', 10), line(7, 'AAA', 20), line(13, 'AAA', 30), line(14, 'AAA', 40)])]);
    expect(playerScore(R, s, 1, 1).total).toBe(50);
  });
});

describe('salaries', () => {
  const s = mini([player(1, 'G', [line(1, 'AAA', 30), line(3, 'AAA', 30), line(5, 'AAA', 30), line(6, 'AAA', 90), line(7, 'AAA', 90)])]);
  const card = weekCards(R, s, 1)[0]!;
  it('use the season through Saturday, never the week being played or its Sunday', () => expect(card).toMatchObject({ average: 30, salary: 6000, played: 3 }));
  it('list the week\'s games with home and away', () => expect(card.games).toEqual([{ day: 7, opp: 'BBB', home: true }, { day: 9, opp: 'BBB', home: false }, { day: 13, opp: 'BBB', home: true }]));
  it('have a floor, and need enough games', () => {
    const t = mini([player(1, 'G', [1, 3, 5].map((d) => line(d, 'AAA', 2))), player(2, 'G', [line(1, 'AAA', 50)])]);
    expect(weekCards(R, t, 1).map((c) => [c.id, c.salary])).toEqual([[1, R.salaryMin]]);
  });
  it('flag a player who has been sitting', () => {
    const t = mini([player(1, 'G', [line(-3, 'AAA', 9), line(-2, 'AAA', 9), line(-1, 'AAA', 9)])]);
    expect(weekCards(R, t, 1)[0]!.missed).toBe(3);
  });
});

describe('lineups', () => {
  const week = 5;
  const priced = week * 7 - R.priceLead;
  const cards = weekCards(R, season, week);
  const byId = new Map(cards.map((c) => [c.id, c]));
  const good = bestLineup(R, cards, (c) => c.average);
  it('the real season has a full, affordable field', () => {
    expect(season.players.length).toBeGreaterThan(400);
    expect(Object.keys(season.teams)).toHaveLength(30);
    expect(lineupError(R, byId, good)).toBeNull();
  });
  it('reject wrong positions, doubles, unknown players and going over the cap', () => {
    const top = (pos: string, n: number): number[] => cards.filter((c) => c.pos === pos).slice(0, n).map((c) => c.id);
    expect(lineupError(R, byId, [...top('G', 2), ...top('F', 2), ...top('C', 1)])).toMatch(/cap/);
    expect(lineupError(R, byId, [good[2]!, good[1]!, good[0]!, good[3]!, good[4]!])).toMatch(/can't play/);
    expect(lineupError(R, byId, [good[0]!, good[0]!, good[2]!, good[3]!, good[4]!])).toMatch(/twice/);
    expect(lineupError(R, byId, [1, ...good.slice(1)])).toMatch(/no price/);
    expect(lineupError(R, byId, good.slice(1))).toMatch(/Pick 5/);
  });
  it('the best lineup matches trying everything', () => {
    const pool = (['G', 'F', 'C'] as const).flatMap((p) => cards.filter((c) => c.pos === p).filter((_, i) => i % 23 === 0).slice(0, 8));
    const value = (id: number): number => playerScore(R, season, id, week).total;
    let best = 0;
    for (const a of pool) for (const b of pool) for (const c of pool) for (const d of pool) for (const e of pool) {
      if (a.pos !== 'G' || b.pos !== 'G' || c.pos !== 'F' || d.pos !== 'F' || e.pos !== 'C' || a.id >= b.id || c.id >= d.id) continue;
      if (a.salary + b.salary + c.salary + d.salary + e.salary <= R.cap) best = Math.max(best, [a, b, c, d, e].reduce((t, x) => t + value(x.id), 0));
    }
    expect(best).toBeGreaterThan(0);
    expect(lineupScore(R, season, bestLineup(R, pool, (c) => value(c.id)), week)).toBeCloseTo(best, 5);
  });
  it('every house bot fields a legal lineup every finished week, and never beats the perfect one', () => {
    for (let w = R.firstWeek; w <= lastWeek(season) && weekDone(season, w); w++) {
      const all = weekCards(R, season, w);
      const perfect = lineupScore(R, season, bestLineup(R, all, (c) => playerScore(R, season, c.id, w).total), w);
      for (const h of HOUSE) {
        const ids = bestLineup(R, all, (c) => h.value(R, c));
        expect(lineupError(R, new Map(all.map((c) => [c.id, c])), ids)).toBeNull();
        expect(lineupScore(R, season, ids, w)).toBeLessThanOrEqual(perfect);
      }
    }
  });
  it('the server replays an entry to the same score, once, and only for finished weeks', () => {
    const solo = app.solo!;
    const seg = solo.parseSegment(JSON.parse(JSON.stringify({ week, ids: good, priced })))!;
    const out = solo.apply(R, solo.start(R, 1), seg);
    if ('error' in out) throw new Error(out.error);
    expect(solo.score(out.run)).toBe(lineupScore(R, season, good, week));
    expect(solo.apply(R, out.run, seg)).toHaveProperty('error');
    // The season file grows every night, so look for a week that isn't finished yet; after the last one there is none.
    for (let w = R.firstWeek; w <= lastWeek(season); w++) {
      if (!weekDone(season, w)) { expect(solo.apply(R, solo.start(R, 1), { week: w, ids: good, priced: w * 7 - 2 })).toEqual({ error: 'that week is not finished' }); break; }
    }
  });
  it('rejects malformed entries', () => {
    for (const bad of [null, [], { week }, { week, ids: good }, { week: 1.5, ids: good, priced }, { week, ids: [1, 2], priced }, { week, ids: ['1', 2, 3, 4, 5], priced }, { week, ids: good, priced, extra: 1 }]) expect(parseEntry(bad)).toBeNull();
    expect(entryError(R, season, { week: 0, ids: good, priced: -2 })).toMatch(/not playable/);
  });

  it('codes round-trip, survive surrounding text, and reject junk and illegal lineups', () => {
    const e = { week, ids: good, priced, name: 'Zoë <b>' };
    expect(readCode(`my lineup: ${entryCode(e)} beat that`)?.entries).toEqual([e]);
    expect(readCode(leagueCode({ name: 'Work', entries: [e] }))).toEqual({ name: 'Work', entries: [e] });
    expect(readCode(entryCode({ ...e, ids: [1, ...good.slice(1)] }))).toBeNull();
    for (const bad of ['', 'hello', 'SF1-', 'SF1-!!!', 'SF1-bm9wZQ', 'SL1-W10']) expect(readCode(bad)).toBeNull();
  });
  it('a second entry for the same week does not replace the first', () => {
    const a = { week, ids: good, priced, name: 'Ann' };
    expect(mergeEntries([a], [{ ...a, name: 'ann', ids: [5, 4, 3, 2, 1] }])).toEqual([a]);
  });
});

describe('prices lock when you submit', () => {
  // Averages 30 through Thursday (day 3), then a 90 on Friday.
  const s = mini([player(1, 'G', [line(0, 'AAA', 30), line(1, 'AAA', 30), line(3, 'AAA', 30), line(5, 'AAA', 90)])]);
  it('an early entry keeps its price after a big game', () => {
    expect(weekCards(R, s, 1, 3)[0]!.salary).toBe(6000);
    expect(weekCards(R, s, 1)[0]!.salary).toBe(9000);
    expect(pricedNow(R, { ...s, through: 3 }, 1)).toBe(3);
    expect(pricedNow(R, { ...s, through: 12 }, 1)).toBe(5);
  });
  it('prices from outside the entry window are refused', () => {
    const ids = [1, 2, 3, 4, 5];
    expect(entryError(R, season, { week: 5, ids, priced: 34 })).toMatch(/prices/);
    expect(entryError(R, season, { week: 5, ids, priced: 10 })).toMatch(/prices/);
  });
});

describe('calendar', () => {
  const monday = '2026-10-19';
  it('turns over at midnight Eastern', () => {
    expect(today(monday, new Date('2026-12-28T04:59:00Z'))).toBe(69);
    expect(today(monday, new Date('2026-12-28T05:00:00Z'))).toBe(70);
  });
  it('closes entries at Monday midnight', () => {
    expect(phaseOf(10, 69, false)).toBe('next');
    expect(phaseOf(10, 70, false)).toBe('live');
    expect(weekWords(monday, 10)).toBe('Dec 28 – Jan 3');
    expect(weekWords(monday, 8)).toBe('Dec 14 – 20');
  });
});

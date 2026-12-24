/** What this browser remembers. Storage can be missing or full (private tabs, embedded pages): the game still plays. */
import { DEFAULT_RULES, entryError, parseEntry, pricedNow, season, type Entry } from '../app';
import { cleanName, LIMITS, mergeEntries, type League, type NamedEntry } from './codes';

const KEY = 'sunday_five_v1';
export interface Saved {
  name: string;
  /** Submitted lineups by week, each with the prices it was entered at. */
  entries: Record<number, Entry>;
  /** Unfinished lineups by week, in slot order; 0 is an empty slot. */
  drafts: Record<number, number[]>;
  leagues: League[];
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

export function load(): Saved {
  const out: Saved = { name: '', entries: {}, drafts: {}, leagues: [] };
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!isObject(raw)) return out;
    out.name = cleanName(raw.name);
    // Entries were checked against that Sunday's prices when they went in, so here only their shape is.
    // The first build stored only the ids, and only took entries at the Saturday prices.
    for (const [week, x] of Object.entries(isObject(raw.entries) ? raw.entries : {})) {
      const e = parseEntry(Array.isArray(x) ? { week: Number(week), ids: x, priced: Number(week) * 7 - DEFAULT_RULES.priceLead } : x);
      if (e && e.week === Number(week)) out.entries[e.week] = e;
    }
    for (const [week, ids] of Object.entries(isObject(raw.drafts) ? raw.drafts : {})) {
      if (Number.isInteger(Number(week)) && Array.isArray(ids) && ids.length === DEFAULT_RULES.slots.length && ids.every(Number.isInteger)) out.drafts[Number(week)] = ids as number[];
    }
    for (const l of Array.isArray(raw.leagues) ? raw.leagues.slice(0, LIMITS.leagues) : []) {
      if (!isObject(l) || !cleanName(l.name) || !Array.isArray(l.entries)) continue;
      const entries: NamedEntry[] = [];
      for (const x of l.entries) {
        const e = isObject(x) ? parseEntry({ week: x.week, ids: x.ids, priced: x.priced ?? Number(x.week) * 7 - DEFAULT_RULES.priceLead }) : null;
        const name = isObject(x) ? cleanName(x.name) : '';
        if (e && name) entries.push({ ...e, name });
      }
      out.leagues.push({ name: cleanName(l.name), entries: mergeEntries([], entries) });
    }
  } catch { /* unreadable: start fresh */ }
  return out;
}

/** False when this browser won't keep it. */
export function save(s: Saved): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; }
}

/** The entry for submitting these players now, at today's prices, or why it can't go in. */
export function enter(week: number, ids: number[]): Entry | string {
  const e: Entry = { week, ids: [...ids], priced: pricedNow(DEFAULT_RULES, season, week) };
  return entryError(DEFAULT_RULES, season, e) ?? e;
}

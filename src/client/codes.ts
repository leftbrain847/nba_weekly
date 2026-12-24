/**
 * Entry and league codes: how friends compare lineups with no server. A code is text someone else typed, so
 * everything is checked on the way in, and names only ever reach the page as text.
 */
import { DEFAULT_RULES, entryError, parseEntry, season, type Entry } from '../app';

export interface NamedEntry extends Entry { name: string }
export interface League { name: string; entries: NamedEntry[] }

export const LIMITS = { name: 20, entries: 50, leagues: 20, code: 20_000 };
const PREFIX = { entry: 'SF1', league: 'SL1' };

export const cleanName = (raw: unknown): string => (typeof raw === 'string' ? raw.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, LIMITS.name) : '');

function pack(prefix: string, value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  return `${prefix}-${btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}
function unpack(body: string): unknown {
  const raw = atob(body.replace(/-/g, '+').replace(/_/g, '/'));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, (c) => c.charCodeAt(0))));
}

type Wire = [number, string, number[], number];
const toWire = (e: NamedEntry): Wire => [e.week, e.name, e.ids, e.priced];
function fromWire(raw: unknown): NamedEntry | null {
  if (!Array.isArray(raw) || raw.length !== 4) return null;
  const entry = parseEntry({ week: raw[0], ids: raw[2], priced: raw[3] });
  const name = cleanName(raw[1]);
  return entry && name && !entryError(DEFAULT_RULES, season, entry) ? { ...entry, name } : null;
}

export const entryCode = (e: NamedEntry): string => pack(PREFIX.entry, toWire(e));
export const leagueCode = (l: League): string => pack(PREFIX.league, [l.name, l.entries.map(toWire)]);

export function readCode(text: string): { name: string | null; entries: NamedEntry[] } | null {
  const found = /\b(SF1|SL1)-([A-Za-z0-9_-]+)/.exec(text.slice(0, LIMITS.code));
  if (!found) return null;
  try {
    const raw = unpack(found[2]!);
    if (found[1] === PREFIX.entry) {
      const e = fromWire(raw);
      return e ? { name: null, entries: [e] } : null;
    }
    if (!Array.isArray(raw) || raw.length !== 2 || !Array.isArray(raw[1])) return null;
    const name = cleanName(raw[0]);
    return name ? { name, entries: raw[1].slice(0, LIMITS.entries).map(fromWire).filter((e) => e !== null) } : null;
  } catch {
    return null;
  }
}

/** One entry per person per week. The first one in stands, so nobody swaps players after the games start. */
export function mergeEntries(into: NamedEntry[], extra: NamedEntry[]): NamedEntry[] {
  const out = [...into];
  for (const e of extra) if (!out.some((x) => x.week === e.week && x.name.toLowerCase() === e.name.toLowerCase())) out.push(e);
  return out.slice(0, LIMITS.entries);
}

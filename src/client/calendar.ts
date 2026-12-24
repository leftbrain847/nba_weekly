/** Real-world dates for the game's day numbers. The only file that reads the clock; the league runs on Eastern time. */
const ZONE = 'America/New_York';
const DAY = 86_400_000;

const utc = (iso: string): number => Date.parse(`${iso}T00:00:00Z`);

/** Today as a day number, in Eastern time. */
export function today(monday: string, now: Date = new Date()): number {
  const iso = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(now);
  return Math.round((utc(iso) - utc(monday)) / DAY);
}

export const dateWords = (monday: string, day: number, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }): string =>
  new Intl.DateTimeFormat('en-US', { ...opts, timeZone: 'UTC' }).format(new Date(utc(monday) + day * DAY));

/** "Dec 14 – 20", or "Dec 28 – Jan 3" across months. */
export function weekWords(monday: string, week: number): string {
  const from = dateWords(monday, week * 7);
  const to = dateWords(monday, week * 7 + 6);
  const month = from.split(' ')[0]!;
  return `${from} – ${to.startsWith(`${month} `) ? to.slice(month.length + 1) : to}`;
}

/** done: scored. live: being played, entries closed. next: entries open until midnight Eastern the Sunday before. */
export type Phase = 'done' | 'live' | 'next';
export function phaseOf(week: number, day: number, done: boolean): Phase {
  return done ? 'done' : day >= week * 7 ? 'live' : 'next';
}

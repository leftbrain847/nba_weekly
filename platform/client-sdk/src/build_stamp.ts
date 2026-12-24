/**
 * The build stamp in words, for the page to show small (the template's footer): "Build 653 · cda6af6 · Dec 6, 2026
 * 1:41 PM ET". The stamp itself is read from git at build time by the app's scripts/build-stamp.mjs and handed to the
 * page through Vite's `define` as `__BUILD_STAMP__`; nothing here reads a clock. Import it on its own
 * (`@app-builder/client-sdk/build-stamp`): it has no network code, so the Play build can carry it.
 */

/** `time` is the commit's time of day in the platform's stamp zone ("1:41 PM ET"); it may be missing on older stamps. */
export interface BuildStamp {
  build: number | null;
  commit: string | null;
  date: string | null;
  time?: string | null;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The words a page shows when it knows nothing about its build (the dev server outside git, a test). */
export const DEV_BUILD_WORDS = 'Dev build';

/** "Build 449 · e6ceac8 · Dec 4, 2026 1:41 PM ET"; missing parts are left out; nothing known: "Dev build". */
export function buildWords(s: BuildStamp | null | undefined): string {
  if (!s) return DEV_BUILD_WORDS;
  const parts: string[] = [];
  if (s.build !== null && Number.isFinite(s.build)) parts.push(`Build ${s.build}`);
  if (s.commit) parts.push(s.commit);
  const m = s.date ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.date) : null;
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined;
  if (m && month) parts.push(`${month} ${Number(m[3])}, ${m[1]}${s.time ? ` ${s.time}` : ''}`);
  return parts.length ? parts.join(' · ') : DEV_BUILD_WORDS;
}

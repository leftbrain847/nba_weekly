#!/usr/bin/env node
// The Play build must make no network calls: it's an offline, login-free app.
// Fails if the built bundle contains any network code path.
//
// Two layers:
//  1. Network APIs, as plain substrings (a tripwire, not a proof): keep the client free of these words.
//  2. URLs: every http(s) URL in the bundle must be listed in INERT_URLS with a reason. Anything unlisted fails,
//     and so does a URL split across, or extended by, a string join ("http:" + "//...", listed + "/x"), since those
//     only exist to build a different URL at runtime. Matching ignores case.
// INERT_URLS is part of the check: changing it is a high-risk PR that needs J's OK (see CLAUDE.md, "Checks are
// never gamed"). Never edit the bundle, or the source, to make a URL stop matching.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const DIR = 'dist/play';
const FORBIDDEN = ['/api/', 'WebSocket', 'fetch(', 'XMLHttpRequest', 'sendBeacon', 'EventSource', 'import("http'];
/** Exact URL strings known to fetch nothing, each with the reason. */
const INERT_URLS = {
  'http://www.w3.org/1999/xhtml': 'XHTML namespace identifier passed to createElementNS (three.js); never requested.',
  'http://www.w3.org/2000/svg': 'SVG namespace identifier passed to createElementNS; never requested.',
  'https://jcgt.org/published/0007/04/01/': 'Paper citation inside a three.js shader comment; never requested.',
};
const URL_RE = /https?:\/\/[^\s"'`)<>\\]*/gi;
/** A URL string joined to more text ("http:" + "//...", or a listed URL + "/more"): only exists to build a URL at runtime. */
const SPLIT_RE = /["'`]https?:["'`]\s*\+/i;
const JOINED_RE = /https?:\/\/[^\s"'`]*["'`]\s*\+/i;

const files = [];
const walk = (d) => {
  for (const name of readdirSync(d)) {
    const p = join(d, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(js|mjs|html|css|json|webmanifest)$/.test(name)) files.push(p);
  }
};
walk(DIR);

const hits = [];
for (const f of files) {
  const text = readFileSync(f, 'utf8');
  for (const needle of FORBIDDEN) if (text.includes(needle)) hits.push(`${f}: contains "${needle}"`);
  if (SPLIT_RE.test(text)) hits.push(`${f}: contains a URL split across a string join`);
  if (JOINED_RE.test(text)) hits.push(`${f}: contains a URL joined to more text at runtime`);
  for (const url of new Set(text.match(URL_RE) ?? [])) if (!(url in INERT_URLS)) hits.push(`${f}: unlisted URL "${url}"`);
}
if (hits.length) {
  console.error('Play bundle has network code or unlisted URLs (it must work offline with no server):\n' + hits.join('\n'));
  process.exit(1);
}
console.log(`Play bundle clean: ${files.length} files, no network code, only listed inert URLs.`);

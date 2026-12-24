/**
 * Which build this page is, shown small in a footer at the end of the page, so an old cached page is easy to tell
 * from a new one: "Build 653 · cda6af6 · Dec 6, 2026 1:41 PM ET". The stamp is read from git at build time
 * (scripts/build-stamp.mjs, set by the Vite configs' `define`); the app never reads a clock. The zone is
 * platform.config.json's `buildStamp`. Call `showBuildStamp()` once when the client starts.
 */
import { buildWords, type BuildStamp } from '@app-builder/client-sdk/build-stamp';

declare const __BUILD_STAMP__: BuildStamp | undefined;

/** This page's stamp, in words ("Dev build" when the build knew nothing). */
export const BUILD_WORDS = buildWords(typeof __BUILD_STAMP__ === 'undefined' ? undefined : __BUILD_STAMP__);

/** Put the stamp in the page's `#build-stamp` footer, as text, adding the footer after `#app` if the page has none. */
export function showBuildStamp(doc: Document = document): void {
  let node = doc.getElementById('build-stamp');
  if (!node) {
    node = doc.createElement('footer');
    node.id = 'build-stamp';
    node.className = 'build-stamp';
    doc.body.appendChild(node);
  }
  node.textContent = BUILD_WORDS;
}

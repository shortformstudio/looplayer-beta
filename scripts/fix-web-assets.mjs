#!/usr/bin/env node
/**
 * Flatten dot-directory (.pnpm) asset paths in Expo web export `dist/`.
 *
 * Cloudflare Pages skips dot-directories (e.g. `dist/assets/node_modules/.pnpm`),
 * which causes `@expo/vector-icons` `.ttf` fonts to fall back to `index.html`
 * (`text/html`) and render every icon as a missing-glyph square.
 *
 * This script moves every file under `dist/assets/node_modules/.pnpm/` into
 * `dist/assets/vendor/` with URL-safe segments (no leading dots, no `@` or `+`)
 * and rewrites all references across `dist/_expo/static/js/web/*.js`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');
const pnpmAssetsDir = path.join(distDir, 'assets', 'node_modules', '.pnpm');
const vendorAssetsDir = path.join(distDir, 'assets', 'vendor');
const webJsDir = path.join(distDir, '_expo', 'static', 'js', 'web');

if (!fs.existsSync(pnpmAssetsDir)) {
  console.log('fix-web-assets: no dist/assets/node_modules/.pnpm directory; nothing to rewrite.');
  process.exit(0);
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function sanitizeRel(rel) {
  return rel
    .split(path.sep)
    .map((seg) => seg.replace(/^\.+/, '_').replace(/[@+]/g, '_'))
    .join('/');
}

const files = walk(pnpmAssetsDir);
const replacements = new Map();

for (const absSrc of files) {
  const relFromDist = path.relative(distDir, absSrc).split(path.sep).join('/');
  const relFromPnpm = path.relative(pnpmAssetsDir, absSrc);
  // Strip outer pnpm virtual store hash wrapper if nested `node_modules/<pkg>/...` exists
  const parts = relFromPnpm.split(path.sep);
  const innerIdx = parts.indexOf('node_modules');
  const trimmedRel = innerIdx !== -1 && innerIdx + 1 < parts.length
    ? parts.slice(innerIdx + 1).join(path.sep)
    : relFromPnpm;

  const cleanRel = sanitizeRel(trimmedRel);
  const absDst = path.join(vendorAssetsDir, cleanRel);
  fs.mkdirSync(path.dirname(absDst), { recursive: true });
  fs.copyFileSync(absSrc, absDst);

  const oldUrl = '/' + relFromDist;
  const newUrl = '/assets/vendor/' + cleanRel;
  replacements.set(oldUrl, newUrl);
}

// Sort longest first so no prefix collisions occur
const entries = [...replacements.entries()].sort((a, b) => b[0].length - a[0].length);

let jsFilesUpdated = 0;
let totalRewrites = 0;
if (fs.existsSync(webJsDir)) {
  for (const name of fs.readdirSync(webJsDir)) {
    if (!name.endsWith('.js')) continue;
    const jsPath = path.join(webJsDir, name);
    let content = fs.readFileSync(jsPath, 'utf8');
    let fileRewrites = 0;
    for (const [oldUrl, newUrl] of entries) {
      if (content.includes(oldUrl)) {
        const count = content.split(oldUrl).length - 1;
        content = content.split(oldUrl).join(newUrl);
        fileRewrites += count;
      }
    }
    if (fileRewrites > 0) {
      fs.writeFileSync(jsPath, content, 'utf8');
      jsFilesUpdated++;
      totalRewrites += fileRewrites;
    }
  }
}

fs.rmSync(pnpmAssetsDir, { recursive: true, force: true });
// Remove empty dist/assets/node_modules if nothing left
const nmDir = path.join(distDir, 'assets', 'node_modules');
if (fs.existsSync(nmDir) && fs.readdirSync(nmDir).length === 0) {
  fs.rmdirSync(nmDir);
}

// Assert zero .pnpm asset URLs remain in JS bundles
let remaining = 0;
if (fs.existsSync(webJsDir)) {
  for (const name of fs.readdirSync(webJsDir)) {
    if (!name.endsWith('.js')) continue;
    const content = fs.readFileSync(path.join(webJsDir, name), 'utf8');
    if (content.includes('/assets/node_modules/.pnpm/')) remaining++;
  }
}
if (remaining > 0) {
  console.error(`fix-web-assets: ERROR ${remaining} JS bundle(s) still reference .pnpm assets`);
  process.exit(1);
}

console.log(`fix-web-assets: moved ${files.length} asset(s) to dist/assets/vendor/, rewrote ${totalRewrites} ref(s) across ${jsFilesUpdated} JS bundle(s).`);

#!/usr/bin/env node
/**
 * Flatten `dist/assets/node_modules/` paths in Expo web export `dist/`.
 *
 * Cloudflare Pages skips both `node_modules/` directories AND dot-directories
 * (e.g. `.pnpm/`), which causes `@expo/vector-icons` `.ttf` fonts and
 * `expo-router` PNG assets to fall back to `index.html` (`text/html`) and
 * render every icon as a missing-glyph square.
 *
 * This script moves every file under `dist/assets/node_modules/` (both flat npm
 * and nested `.pnpm` layouts) into `dist/assets/vendor/` with URL-safe path
 * segments (no `node_modules`, no leading dots, no `@` or `+`) and rewrites
 * all references across `dist/_expo/static/js/web/*.js`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');
const nmAssetsDir = path.join(distDir, 'assets', 'node_modules');
const vendorAssetsDir = path.join(distDir, 'assets', 'vendor');
const webJsDir = path.join(distDir, '_expo', 'static', 'js', 'web');

if (!fs.existsSync(nmAssetsDir)) {
  console.log('fix-web-assets: no dist/assets/node_modules directory; nothing to rewrite.');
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

const files = walk(nmAssetsDir);
const replacements = new Map();

for (const absSrc of files) {
  const relFromDist = path.relative(distDir, absSrc).split(path.sep).join('/');
  const relFromNm = path.relative(nmAssetsDir, absSrc);
  // If coming from a pnpm virtual store `.pnpm/<hash>/node_modules/<pkg>/...`,
  // unwrap to `<pkg>/...`; for flat npm `<pkg>/...`, keep `<pkg>/...`.
  const parts = relFromNm.split(path.sep);
  const innerIdx = parts.lastIndexOf('node_modules');
  const trimmedRel = innerIdx !== -1 && innerIdx + 1 < parts.length
    ? parts.slice(innerIdx + 1).join(path.sep)
    : relFromNm;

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

fs.rmSync(nmAssetsDir, { recursive: true, force: true });

// Assert zero /assets/node_modules/ URLs remain in JS bundles
let remaining = 0;
if (fs.existsSync(webJsDir)) {
  for (const name of fs.readdirSync(webJsDir)) {
    if (!name.endsWith('.js')) continue;
    const content = fs.readFileSync(path.join(webJsDir, name), 'utf8');
    if (content.includes('/assets/node_modules/')) remaining++;
  }
}
if (remaining > 0) {
  console.error(`fix-web-assets: ERROR ${remaining} JS bundle(s) still reference /assets/node_modules/`);
  process.exit(1);
}

console.log(`fix-web-assets: moved ${files.length} asset(s) to dist/assets/vendor/, rewrote ${totalRewrites} ref(s) across ${jsFilesUpdated} JS bundle(s).`);

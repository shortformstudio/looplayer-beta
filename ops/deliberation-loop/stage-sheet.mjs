#!/usr/bin/env node
/**
 * stage-sheet.mjs — the deliberation-loop recorder.
 *
 * Reads one stage record (markdown + frontmatter) and renders an
 * explainer-sheet PDF in the moonpond visual language: one sheet per
 * deliberation, so every stage is visible after it completes.
 *
 *   node ops/deliberation-loop/stage-sheet.mjs ops/deliberation-loop/stages/19-slug.md
 *
 * Output: ops/deliberation-loop/sheets/19-slug.pdf (+ .html)
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const sheetsDir = path.join(here, "sheets");
fs.mkdirSync(sheetsDir, { recursive: true });

/* ── parse a stage record ──────────────────────────────────────────────── */

function parseStage(md) {
  const fm = {};
  const body = md.replace(/^---\n([\s\S]*?)\n---\n?/, (_m, block) => {
    for (const line of block.split("\n")) {
      const m = line.match(/^([a-z_]+):\s*(.*)$/);
      if (m) fm[m[1]] = m[2].trim();
    }
    return "";
  });

  const sections = {};
  let current = "notes";
  for (const line of body.split("\n")) {
    const h = line.match(/^##\s+(.*)$/);
    if (h) {
      current = h[1].trim().toLowerCase().replace(/[^a-z]+/g, "-");
      sections[current] = [];
      continue;
    }
    const li = line.match(/^[-*]\s+(.*)$/);
    if (li) sections[current].push(li[1].trim());
    else if (line.trim() && current !== "notes") sections[current].push(line.trim());
  }
  return { fm, sections };
}

/* ── sheet html (moonpond explainer language) ──────────────────────────── */

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

function category(title, items) {
  if (!items.length) return "";
  const nodes = items
    .map((item) => {
      const [head, ...rest] = item.split(" — ");
      const desc = rest.join(" — ");
      const url = head.match(/\((https?:\/\/[^)]+)\)/);
      const label = url ? head.replace(/\s*\((https?:\/\/[^)]+)\)/, "") : head;
      const link = url ? `<a href="${url[1]}">${esc(label)}</a>` : esc(label);
      return `<div class="node"><h3>${link}</h3><p>${esc(desc)}replace</p></div>`
        .replace("replace", desc ? "" : "");
    })
    .join("");
  return `<tr><td class="cat-cell"><h2 class="cat-title">${esc(title)}</h2></td><td class="node-cell">${nodes}</td></tr>`;
}

function renderHtml({ fm, sections }) {
  const rows = [
    category("gathering", sections["gathering"] ?? sections["gather"] ?? []),
    category("candidates", sections["candidates"] ?? []),
    category("decision", sections["decision"] ?? []),
    category("implementation", sections["implementation"] ?? []),
    category("verification", sections["verification"] ?? []),
    category("next", sections["next"] ?? []),
  ].join("\n");

  const rowCount = rows.split("<tr>").length - 1;

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><title>${esc(fm.id)} ${esc(fm.title)}</title>
<style>
  @page { size: A4 landscape; margin: 15mm 20mm; background-color: #FCFCFC; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: 'Avenir Next','Avenir',sans-serif; color:#222; background:#e8e6df; min-height:100vh; display:grid; place-items:center; padding:40px 20px; }
  .sheet { position:relative; width:min(1120px,100%); background:#FCFCFC; padding:42px 54px 70px; box-shadow:0 1px 2px rgba(0,0,0,.08),0 24px 60px -24px rgba(0,0,0,.28); }
  .alchemy-bar { height:3px; width:100%; background:linear-gradient(90deg,#E6D0CE,#D4DFD8,#C4C9D6,#E8D5B5); margin-bottom:34px; }
  .header-title { font-weight:200; font-size:22px; letter-spacing:4px; text-transform:lowercase; color:#111; margin-bottom:5px; }
  .header-sub { font-weight:200; font-size:11px; letter-spacing:1.5px; color:#888; text-transform:lowercase; margin-bottom:26px; }
  table { width:100%; border-collapse:collapse; }
  .root-cell { width:180px; vertical-align:top; border-right:1px solid #E8E6E0; padding-right:20px; }
  .root-title { font-weight:200; font-size:17pt; color:#111; line-height:1.15; }
  .root-title small { display:block; margin-top:10px; font-size:7.5pt; letter-spacing:1px; color:#b09a6a; text-transform:uppercase; font-weight:400; }
  .cat-cell { width:150px; vertical-align:top; border-right:1px solid #E8E6E0; padding:0 16px; }
  .cat-title { font-weight:400; font-size:9pt; letter-spacing:2px; text-transform:uppercase; color:#111; }
  .node-cell { vertical-align:top; padding:0 0 0 16px; }
  .node { margin-bottom:12px; }
  .node h3 { font-weight:400; font-size:11.5pt; margin:0 0 3px 0; color:#111; }
  .node a { color:#111; text-decoration:none; border-bottom:1px solid transparent; }
  .node p { font-weight:200; font-size:9pt; margin:0; color:#666; line-height:1.45; }
  .node .tag { display:inline-block; font-weight:400; font-size:6.5pt; letter-spacing:1px; text-transform:uppercase; color:#b09a6a; margin-right:8px; }
  .footer { position:absolute; bottom:18px; left:0; width:100%; text-align:center; font-weight:200; font-size:7pt; letter-spacing:2px; color:#AAA; text-transform:uppercase; }
</style></head>
<body><div class="sheet">
  <div class="alchemy-bar"></div>
  <div class="header-title">${esc(fm.project ?? "looplayer")} — deliberation ${esc(fm.id)}</div>
  <div class="header-sub">${esc(fm.title ?? "")}</div>
  <table>
    <tr>
      <td rowspan="${rowCount}" class="root-cell">
        <div class="root-title">${esc((fm.question ?? "").split("—")[0])}<br>${esc((fm.question ?? "").split("—").slice(1).join("—"))}
        <small>${esc(fm.decision ?? "")}</small></div>
      </td>
    </tr>
    ${rows}
  </table>
  <div class="footer">certified - ${esc(fm.project ?? "looplayer")} studio - ${esc(fm.falsifier ?? "falsifier recorded in the ledger")}</div>
</div></body></html>`;
}

/* ── run ───────────────────────────────────────────────────────────────── */

const input = process.argv[2];
if (!input) {
  console.error("usage: node stage-sheet.mjs <stage.md>");
  process.exit(1);
}
const raw = fs.readFileSync(input, "utf8");
const stage = parseStage(raw);
const html = renderHtml(stage);
const base = path.basename(input).replace(/\.md$/, "");
const htmlPath = path.join(sheetsDir, `${base}.html`);
const pdfPath = path.join(sheetsDir, `${base}.pdf`);
fs.writeFileSync(htmlPath, html);

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto("file://" + htmlPath, { waitUntil: "load" });
await page.pdf({
  path: pdfPath,
  format: "A4",
  landscape: true,
  printBackground: true,
  margin: { top: "15mm", right: "20mm", bottom: "15mm", left: "20mm" },
});
await browser.close();
console.log(pdfPath);
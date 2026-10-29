#!/usr/bin/env node
/**
 * run-cycle.mjs — one autonomous deliberation cycle, no copy-paste.
 *
 *   node ops/deliberation-loop/run-cycle.mjs              # one stage
 *   node ops/deliberation-loop/run-cycle.mjs --stages 3   # three stages
 *   node ops/deliberation-loop/run-cycle.mjs --check      # verify the lane
 *   node ops/deliberation-loop/run-cycle.mjs --dry-run 19 # print the prompt only
 *
 * flow: queue → gemini deliberates (thinking + search) → gemini writes the
 * patch → apply → gates (typecheck, jest, bundle) → repair on failure (bounded)
 * → stage record → explainer-sheet pdf → ledger append → report.
 * A cycle that cannot go green reports honestly and stops; it never claims done.
 */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { askJson, hasKey, listModels, modelName, DELIBERATION_SCHEMA, PATCH_SYSTEM } from "./gemini.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");
const stagesDir = path.join(here, "stages");
const sheetsDir = path.join(here, "sheets");
const ledgerPath = path.join(here, "LEDGER.md");
const nextPath = path.join(here, "NEXT.md");
fs.mkdirSync(stagesDir, { recursive: true });
fs.mkdirSync(sheetsDir, { recursive: true });

const args = process.argv.slice(2);
const flag = (n, d = null) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? (args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : true) : d;
};

/* ── queue ─────────────────────────────────────────────────────────────── */

function readQueue() {
  const lines = fs.readFileSync(nextPath, "utf8").split("\n");
  const heads = [];
  lines.forEach((line, i) => {
    const m = line.match(/^##\s+(\d+)\s+—\s+(.+)$/);
    if (m) heads.push({ id: Number(m[1]), title: m[2].trim(), line: i });
  });
  return heads.map((h, i) => {
    const end = i + 1 < heads.length ? heads[i + 1].line : lines.length;
    const prompt = lines
      .slice(h.line + 1, end)
      .join("\n")
      .replace(/^\s*---[ \t]*$/gm, "")
      .trim();
    return { id: h.id, title: h.title, prompt };
  });
}

function readLedger() {
  return fs.existsSync(ledgerPath) ? fs.readFileSync(ledgerPath, "utf8") : "";
}

function firedFalsifiers(ledger) {
  // A falsifier fires when the ledger records it as fired; until then all stand.
  return [...ledger.matchAll(/^\|\s*\d+\s*\|.*?\|\s*([a-z0-9 —→-]+?)\s*\|\s*[^|]*\|\s*(source[^|]*|[a-z]+)\s*\|/gim)].length;
}

/* ── prompts ───────────────────────────────────────────────────────────── */

const SYSTEM = `you are the deliberation engine for looplayer, a five-layer looping video/audio instrument.
you gather primary evidence, weigh mechanics candidates against real numbers, and decide.
voice: lowercase, positive precision, numbers over adjectives.
every decision ships with its falsifying evidence and its assumptions.`;

function deliberationPrompt(queueEntry, ledger) {
  return `THE LEDGER (every past decision and its standing falsifier):
${ledger.split("\n").slice(-40).join("\n")}

QUESTION ${queueEntry.id}: ${queueEntry.title}

${queueEntry.prompt}

deliberate now:
1. gather — primary sources first (specs, official docs, papers with measured numbers), then practitioner reports. 4-8 sources.
2. candidates — two to four mechanics, each with latency, drift, ux_cost, cross_platform_risk.
3. decision — exactly one recommendation, its rationale, the falsifying evidence that would overturn it, and every assumption.
4. implementation — the files to touch and what changes in each. stay inside expo sdk 57; no config plugins beyond what exists; native is the dry scratchpad unless the decision says otherwise.
5. verification — what proves this stage done (tests, typecheck, observable falsifier).`;
}

/* ── patch application ─────────────────────────────────────────────────── */

function parsePatch(text) {
  const files = [];
  const fileRe = /^### FILE:\s*(.+)$/gm;
  const markers = [];
  let m;
  while ((m = fileRe.exec(text)) !== null) markers.push({ path: m[1].trim(), start: m.index, bodyStart: m.index + m[0].length });
  for (let i = 0; i < markers.length; i++) {
    const end = i + 1 < markers.length ? markers[i + 1].start : text.length;
    const body = text.slice(markers[i].bodyStart, end);
    const blocks = [];
    const bRe = /<<<<<<< SEARCH\n([\s\S]*?)\n=======\n([\s\S]*?)\n>>>>>>> REPLACE/g;
    let b;
    while ((b = bRe.exec(body)) !== null) blocks.push({ search: b[1], replace: b[2] });
    files.push({ path: markers[i].path, blocks });
  }
  return files;
}

function applyPatch(files) {
  const applied = [];
  const problems = [];
  for (const f of files) {
    const abs = path.resolve(repoRoot, f.path);
    if (!abs.startsWith(repoRoot)) {
      problems.push(`${f.path}: path escapes the repo`);
      continue;
    }
    let content = fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : "";
    let touched = 0;
    for (const blk of f.blocks) {
      if (content.includes(blk.search)) {
        content = content.replace(blk.search, blk.replace);
        touched += 1;
      }
    }
    if (touched === 0 && f.blocks.length > 0) {
      problems.push(`${f.path}: no SEARCH block matched (${f.blocks.length} tried)`);
      continue;
    }
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
    applied.push(f.path);
  }
  return { applied, problems };
}

/* ── gates ─────────────────────────────────────────────────────────────── */

function gate(cmd, { timeout = 300000 } = {}) {
  try {
    const out = execSync(cmd, { cwd: repoRoot, timeout, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    return { ok: true, out: out.slice(-2000) };
  } catch (e) {
    const out = `${e.stdout ?? ""}${e.stderr ?? ""}`.slice(-4000);
    return { ok: false, out };
  }
}

function runGates() {
  const results = [];
  results.push({ name: "typecheck", ...gate("npm run typecheck --silent") });
  if (!results[0].ok) return results; // no point running the rest
  results.push({ name: "jest", ...gate("npx jest --silent") });
  const bundle = gate(
    'curl -s -o /dev/null -w "%{http_code}" "http://localhost:8086/node_modules/expo-router/entry.bundle?platform=web&dev=true&hot=false&lazy=true&transform.engine=hermes&transform.routerRoot=app&transform.reactCompiler=true&unstable_transformProfile=hermes-stable"',
    { timeout: 200000 }
  );
  results.push({ name: "bundle", ok: bundle.ok && bundle.out.trim() === "200", out: bundle.out.trim() || "no dev server on 8086 — bundle gate skipped" });
  return results;
}

/* ── stage record + sheet ──────────────────────────────────────────────── */

function writeStage(entry, d, verificationLines) {
  const slug = `${entry.id}-${entry.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48)}`;
  const md = `---
id: ${entry.id}
project: looplayer
title: ${entry.title}
question: ${entry.title} — ${d.decision.chosen}
decision: ${d.decision.chosen}
falsifier: ${d.decision.falsifier}
---

## gathering
${(d.gathering ?? []).map((g) => `- ${g.title}${g.url ? ` (${g.url})` : ""} — ${g.claim}`).join("\n")}

## candidates
${(d.candidates ?? []).map((c) => `- ${c.name} — latency: ${c.latency ?? "—"}; drift: ${c.drift ?? "—"}; ux: ${c.ux_cost ?? "—"}; cross-platform: ${c.cross_platform_risk ?? "—"}`).join("\n")}

## decision
- ${d.decision.chosen} — ${d.decision.rationale}
- falsifier: ${d.decision.falsifier}
${(d.decision.assumptions ?? []).map((a) => `- assumption: ${a}`).join("\n")}

## implementation
${(d.implementation ?? []).map((i) => `- ${i.path} — ${i.change}`).join("\n")}

## verification
${verificationLines.map((v) => `- ${v}`).join("\n")}

## next
- ${(d.implementation?.[d.implementation.length - 1]?.purpose) ?? ""}`.trim();
  const stagePath = path.join(stagesDir, `${slug}.md`);
  fs.writeFileSync(stagePath, md + "\n");
  let pdf = null;
  try {
    pdf = execSync(`node "${path.join(here, "stage-sheet.mjs")}" "${stagePath}"`, { encoding: "utf8", timeout: 120000 }).trim();
  } catch (e) {
    pdf = `sheet render failed: ${String(e).slice(0, 200)}`;
  }
  return { stagePath, pdf, slug };
}

function appendLedger(entry, d, verificationLines, slug) {
  const ledger = fs.readFileSync(ledgerPath, "utf8");
  const row = `| ${entry.id} | ${entry.title} | ${d.decision.chosen} | ${d.decision.falsifier} | sheet \`${slug}.pdf\` |\n`;
  fs.writeFileSync(ledgerPath, ledger.replace(/\n$/, "\n") + row);
}

/* ── one cycle ─────────────────────────────────────────────────────────── */

async function runCycle(entry, { dryRun, repairs = 2 }) {
  const ledger = readLedger();

  if (dryRun) {
    console.log("— prompt that would be sent —\n");
    console.log(SYSTEM);
    console.log(deliberationPrompt(entry, ledger));
    return { ok: true, dry: true };
  }

  console.log(`▸ deliberation ${entry.id} — ${entry.title} (${modelName()})`);
  const { data: d, grounded, thoughtTokens } = await askJson({
    system: SYSTEM,
    prompt: deliberationPrompt(entry, ledger),
    schema: DELIBERATION_SCHEMA,
  });
  console.log(`  decision: ${d.decision.chosen}`);
  console.log(`  gathered: ${d.gathering?.length ?? 0} sources · thinking: ${thoughtTokens ?? "?"} tokens · search: ${grounded ? "on" : "off"}`);

  // — implement: give gemini the real file contents to edit
  const files = (d.implementation ?? []).map((i) => i.path);
  if (files.length === 0) {
    console.log("  no files named — recording the decision as a deliberate no-op stage.");
    const { slug, pdf } = writeStage(entry, d, ["no implementation — decision recorded as documentation"]);
    appendLedger(entry, d, [], slug);
    console.log(`  sheet: ${pdf}`);
    return { ok: true, pdf };
  }

  const filePayload = files
    .map((p) => {
      const abs = path.resolve(repoRoot, p);
      const content = fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : "(file does not exist yet — create it)";
      return `### CURRENT ${p}\n${content}`;
    })
    .join("\n\n");

  let lastProblems = [];
  for (let attempt = 0; attempt <= repairs; attempt++) {
    const patchPrompt = `DECISION: ${d.decision.chosen}
${d.decision.rationale}

FILES TO CHANGE:
${(d.implementation ?? []).map((i) => `- ${i.path}: ${i.change}`).join("\n")}

${filePayload}

${attempt === 0 ? "write the edits now." : `the previous attempt failed to apply:\n${lastProblems.join("\n")}\nrewrite the SEARCH blocks to match the current file contents EXACTLY — shorter, more unique anchors.`}`;
    const patch = await askJson({ system: PATCH_SYSTEM, prompt: patchPrompt }).catch(async () => {
      // patch lane returns raw text (search/replace blocks are not json)
      const { text } = await (await import("./gemini.mjs")).ask({ system: PATCH_SYSTEM, prompt: patchPrompt });
      return { data: { text } };
    });
    const patchText = patch.data?.text ?? patch.text ?? JSON.stringify(patch.data);
    const parsed = parsePatch(patchText);
    const { applied, problems } = applyPatch(parsed);
    if (problems.length === 0 && applied.length > 0) {
      console.log(`  applied: ${applied.join(", ")} (attempt ${attempt + 1})`);
      const gates = runGates();
      const failed = gates.filter((g) => !g.ok);
      if (failed.length === 0) {
        console.log(`  gates green: ${gates.map((g) => g.name).join(" · ")}`);
        const verificationLines = [
          ...(d.verification ?? []),
          "typecheck clean",
          "jest green",
          "bundle 200 at localhost:8086",
        ];
        const { pdf, slug } = writeStage(entry, d, verificationLines);
        appendLedger(entry, d, verificationLines, slug);
        console.log(`  sheet: ${pdf}`);
        return { ok: true, pdf };
      }
      console.log(`  gates red: ${failed.map((g) => g.name).join(", ")} — repairing`);
      lastProblems = failed.map((g) => `[${g.name}]\n${g.out}`);
    } else {
      console.log(`  patch did not apply: ${problems.join("; ")}`);
      lastProblems = problems;
    }
  }

  // honest failure: the stage is recorded, not claimed done
  const { pdf } = writeStage(entry, d, [
    "IMPLEMENTATION FAILED — gates or patch never went green",
    ...lastProblems.map((p) => p.slice(0, 400)),
  ]);
  console.log(`  STOPPED — needs a human. sheet: ${pdf}`);
  return { ok: false, pdf };
}

/* ── main ──────────────────────────────────────────────────────────────── */

const queue = readQueue();
const queued = queue.filter((q) => !readLedger().includes(`| ${q.id} |`));

if (flag("check")) {
  console.log(`model: ${modelName()}`);
  if (!hasKey()) {
    console.log("key: absent — export GEMINI_API_KEY (see .env.example). wiring verified, lane dark.");
    console.log(`queue: ${queued.map((q) => `#${q.id} ${q.title}`).join(" | ") || "empty"}`);
    process.exit(0);
  }
  const models = await listModels();
  console.log(`key: present · models reachable: ${models.length}`);
  console.log(`default model present: ${models.includes(modelName()) ? "yes" : `no — set GEMINI_MODEL (e.g. ${models[0]})`}`);
  process.exit(0);
}

if (flag("dry-run")) {
  const id = Number(flag("dry-run"));
  const entry = queued.find((q) => q.id === id) ?? queued[0];
  if (!entry) {
    console.log("queue is empty — every deliberation in NEXT.md has a ledger row.");
    process.exit(0);
  }
  await runCycle(entry, { dryRun: true });
  process.exit(0);
}

const stages = Number(flag("stages", 1));
let ran = 0;
for (let i = 0; i < stages; i++) {
  const ledgerNow = readLedger();
  const entry = readQueue().find((q) => !ledgerNow.includes(`| ${q.id} |`));
  if (!entry) {
    console.log("queue empty — done.");
    break;
  }
  const result = await runCycle(entry, {});
  ran += 1;
  if (!result.ok) break;
}
console.log(`\ncycles run: ${ran}`);
/**
 * gemini.mjs — the deliberation lane. Google Gemini API, extended thinking,
 * optional Google Search grounding. No copy-paste: the conductor calls this.
 *
 * Config comes from the environment (twelve-factor): GEMINI_API_KEY,
 * GEMINI_MODEL (default gemini-2.5-pro), GEMINI_THINKING_BUDGET (-1 = dynamic).
 * NotebookLM's consumer app has no public API — this is the equivalent lane:
 * the same model family the notebooks use, thinking + search, scriptable.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// machine-local config (chmod 600, outside git); shell env always wins
const ENV_FILE = path.join(os.homedir(), ".config", "opencode", ".env");
if (fs.existsSync(ENV_FILE)) {
  for (const line of fs.readFileSync(ENV_FILE, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.+)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENAI_API_KEY || "";
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-pro";
const BUDGET = process.env.GEMINI_THINKING_BUDGET ?? "-1";
const BASE = "https://generativelanguage.googleapis.com/v1beta";

export function hasKey() {
  return Boolean(KEY);
}
export function modelName() {
  return MODEL;
}

/** List models the key can reach — the --check proof. */
export async function listModels() {
  const res = await fetch(`${BASE}/models?pageSize=200`, {
    headers: { "x-goog-api-key": KEY },
  });
  if (!res.ok) throw new Error(`listModels ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return (data.models ?? [])
    .map((m) => m.name?.replace("models/", ""))
    .filter((n) => n && /^gemini/.test(n))
    .sort();
}

/**
 * One completion. Returns { text, thoughtTokens, grounded }.
 * Falls back from search-grounded JSON mode to plain JSON if the API refuses
 * the combination, and records which path ran.
 */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Quota-aware fetch: exponential backoff with jitter on 429/5xx. */
async function fetchWithBackoff(url, init, { attempts = 6, baseMs = 4000, maxMs = 60000 } = {}) {
  let lastRes = null;
  for (let i = 0; i <= attempts; i++) {
    const res = await fetch(url, init);
    if (res.ok) return res;
    lastRes = res;
    if (res.status === 429 || res.status >= 500) {
      await sleep(Math.min(maxMs, baseMs * 2 ** i) + Math.floor(Math.random() * 1500));
      continue;
    }
    return res;
  }
  throw new Error(
    `gemini quota exhausted after ${attempts + 1} attempts (${lastRes?.status ?? "?"}) — ` +
      `this key's consumer project sits behind a per-minute regional limit. a personal google ai studio key ` +
      `(aistudio.google.com -> get api key) removes the wall. pause the deliberation rather than retrying blindly.`
  );
}

export async function ask({
  system,
  prompt,
  schema,
  search = true,
}) {
  if (!KEY) throw new Error("GEMINI_API_KEY is not set — see ops/deliberation-loop/.env.example");

  const generationConfig = {
    responseMimeType: "application/json",
    ...(schema ? { responseSchema: schema } : {}),
    thinkingConfig: { thinkingBudget: Number(BUDGET) },
  };
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig,
    ...(search ? { tools: [{ google_search: {} }] } : {}),
  };

  let res = await fetchWithBackoff(`${BASE}/models/${MODEL}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": KEY, "content-type": "application/json" },
    body: JSON.stringify(body),
  });

  let grounded = search;
  if (!res.ok && search) {
    // Grounding + response schema is the flaky pair — retry grounded-off.
    res = await fetchWithBackoff(`${BASE}/models/${MODEL}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": KEY, "content-type": "application/json" },
      body: JSON.stringify({ ...body, tools: undefined }),
    });
    grounded = false;
  }
  if (!res.ok) throw new Error(`generateContent ${res.status}: ${await res.text()}`);

  const data = await res.json();
  const candidate = data.candidates?.[0];
  const text = (candidate?.content?.parts ?? [])
    .map((p) => p.text ?? "")
    .join("")
    .trim();
  const thoughtTokens =
    data.usageMetadata?.thoughtsTokenCount ??
    candidate?.content?.parts?.find((p) => p.thought)?.thoughts?.length ??
    null;
  return { text, thoughtTokens, grounded };
}

/** Ask for JSON; tolerate fences and prose around the object. */
export async function askJson(opts) {
  const { text, thoughtTokens, grounded } = await ask(opts);
  const cleaned = text
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error(`no JSON object in response:\n${text.slice(0, 400)}`);
  return { data: JSON.parse(cleaned.slice(start, end + 1)), thoughtTokens, grounded };
}

/* ── schemas ───────────────────────────────────────────────────────────── */

export const DELIBERATION_SCHEMA = {
  type: "object",
  properties: {
    gathering: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          url: { type: "string" },
          claim: { type: "string" },
        },
        required: ["title", "claim"],
      },
    },
    candidates: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          latency: { type: "string" },
          drift: { type: "string" },
          ux_cost: { type: "string" },
          cross_platform_risk: { type: "string" },
        },
        required: ["name"],
      },
    },
    decision: {
      type: "object",
      properties: {
        chosen: { type: "string" },
        rationale: { type: "string" },
        falsifier: { type: "string" },
        assumptions: { type: "array", items: { type: "string" } },
      },
      required: ["chosen", "rationale", "falsifier"],
    },
    implementation: {
      type: "array",
      items: {
        type: "object",
        properties: {
          path: { type: "string" },
          purpose: { type: "string" },
          change: { type: "string" },
        },
        required: ["path", "change"],
      },
    },
    verification: { type: "array", items: { type: "string" } },
  },
  required: ["gathering", "candidates", "decision", "implementation"],
};

export const PATCH_SYSTEM = `you are the implementing engineer for looplayer, an expo sdk 57 app.
you receive the current contents of files and a decision. you return edits, never whole inventions.
rules:
- edit only the files the decision names; create new ones only when the decision requires it
- keep the codebase's conventions: lowercase comments, positive precision, no ai slop, no emojis
- pure reducers stay pure: timing and state arithmetic live in lib/loopMachine.ts
- every falsifier must become observable: a dev log, a capability flag, a readout
- degrade, never die: native and web fallbacks both
- output format, nothing else:

### FILE: path/from/repo/root.ts
<<<<<<< SEARCH
the exact original text to find — copy it verbatim, unique within the file
=======
the replacement text
>>>>>>> REPLACE

multiple blocks per file are fine; order matters. no commentary outside the blocks.`;
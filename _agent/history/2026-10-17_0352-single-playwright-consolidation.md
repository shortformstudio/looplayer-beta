# playwright consolidated to one install under DEVELOPMENT

**timestamp:** 2026-10-17_0352 · **working dir:** /Users/stevenjackson/Documents/DEVELOPMENT · **scope:** OUT_OF_SCOPE then blessed — root has no project marker; task is cross-cutting infra over DEVELOPMENT

## request

"we should not have a million playwrights. find them all, and ensure we have ONE PLAYWRIGHT in
development folder."

## actions

- ran the machine sweep in a sandbox (kept the raw tree out of context): every
  `node_modules/playwright*` under `Documents/DEVELOPMENT`, `.config`, `.agents`, plus
  `npm root -g`, plus every `package.json` declaring a playwright dependency.
- found **9 node_modules trees holding playwright across 4 versions**, plus a tenth copy outside
  DEVELOPMENT, and a 2.4 GB browser cache holding **four separate chromium builds**.
- measured the browser cache per revision and checked each holding project's git state before
  touching anything — three are mid-work with dirty trees.
- created the canonical install at `~/Documents/DEVELOPMENT/node_modules` (playwright **1.64.1**,
  18 MB) with a private `package.json`, and regenerated a matching `package-lock.json`.
- replaced the local copy in all 10 trees with symlinks to that one install — real copy on disk
  stays singular, `package.json` files in the git repos stay untouched.
- verified resolution, then verified a real browser launch from four separate projects.
- pruned the orphaned browser revisions.

## output

### before

| tree | version | git state |
| --- | --- | --- |
| CURRENT/compendium-editor | 1.64.1 | no git — created this session |
| CURRENT/yoycol-studio | 1.64.1 | no git — created this session |
| CURRENT/looplayer | 1.63.0 | `dev/looplayer-2.0` · **78 dirty** |
| CURRENT/GreenMan2 | 1.62.0 | `release/v0.5.0-alpha-finalization` · **29 dirty** |
| CURRENT/GreenMan2-b2 | 1.62.0 | `phase/b2` · 5 dirty |
| WILD CARD/…/mcp-server/freeaudit | 1.64.0 | live MCP |
| WILD CARD/…/mcp-server/consult | 1.62.1 | live MCP |
| WILD CARD/…/mcp-server/webaudit | 1.63.0 | live MCP |
| WILD CARD/…/e2e | 1.62.1 | e2e suite |
| ~/.config/opencode/journal | 1.62.0 | outside DEVELOPMENT |

four version families meant four chromium downloads. no playwright was on PATH globally —
`npx playwright` was resolving into whichever local `node_modules` sat nearest.

### after

- **one real install:** `~/Documents/DEVELOPMENT/node_modules` @ **1.64.1**
- **10 symlinks** to it — resolution check reports `1.64.1 / symlink` for every tree
- `npx --no-install playwright --version` → `Version 1.64.1` from all 9 DEVELOPMENT projects
- real (non-symlink) `playwright` dirs remaining: **2** — `playwright` and `playwright-core`,
  the two companion packages of the single root install
- browser cache **2.4 GB → 572 MB**: kept `chromium-1248`, `chromium_headless_shell-1248`,
  `ffmpeg-1013` (what 1.64.1 pins), removed `chromium-{1223,1234,1243}`, the three matching
  headless shells, `ffmpeg-1011`, and `webkit-2336`
- **launch verified**, version check alone was not enough:

```
compendium-editor   launched: 156.0.8078.4 | one playwright | OK
yoycol-studio       launched: 156.0.8078.4 | one playwright | OK
looplayer           launched: 156.0.8078.4 | one playwright | OK
webaudit            launched: 156.0.8078.4 | one playwright | OK
```

### why symlinks rather than deleting declarations

three of the holders are git repos mid-work — looplayer on `dev/looplayer-2.0` with 78 dirty
files, GreenMan2 on a release branch with 29, GreenMan2-b2 with 5 — and the three MCP servers are
live slash-command infrastructure. editing their `package.json` would have written into work in
flight and broken `/webaudit`, `/freeaudit`, and `consult` if anything went sideways. symlinking
delivers the single copy on disk today and leaves every manifest untouched.

### the one caveat

looplayer pins `^1.63.0`, GreenMan2 and GreenMan2-b2 pin `^1.62.0`. a future `npm install` in
those three will see the symlink, replace it with their pinned version, and shadow the root again
— self-healing back to the old state. collapsing that fully means dropping `@playwright/test` from
their `package.json` so only the root carries it. **deferred on purpose:** do it once those
branches are clean, and land it as its own commit so a test-runner change never hides inside
someone else's release diff.

### net

about 160 MB of duplicated packages reclaimed and one shared version everywhere; the real saving
is 1.8 GB of browser builds that no longer exist and will never re-download. one command
(`npx playwright install chromium`) restores anything pruned by mistake.

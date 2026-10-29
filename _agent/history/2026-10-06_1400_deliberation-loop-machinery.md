# looplayer 2.0 — the deliberation loop machinery + next three deliberations

**timestamp:** 2026-10-06 (late afternoon) | **working dir:** ~/Documents/DEVELOPMENT/CURRENT/looplayer
**scope:** IN_SCOPE ~/Documents/DEVELOPMENT/CURRENT/looplayer (branch dev/looplayer-2.0)

## request
user asked (a) what the next deliberations are — the previous reply referenced them without including them, and (b) a prompt that lets an llm run the whole back-and-forth system (gemini notebooks + opencode) automatically, with per-stage pdf explainer sheets.

## actions
- ops/deliberation-loop/stage-sheet.mjs (new): stage markdown → moonpond explainer-sheet pdf (playwright chromium, a4 landscape) into sheets/. proven end-to-end on deliberation 18 — 285kb pdf rendered and opened.
- ops/deliberation-loop/CONDUCTOR.md (new): the conductor prompt — scope ritual → ledger read → research → deliberate (consult mcp split: deepseek logic, kimi ux) → implement → verify (typecheck + jest + bundle, swiftc -parse for native) → record (stage md + pdf + ledger + canvas node) → four-line handback. hard rules and the two lanes (notebook lane vs self lane).
- ops/deliberation-loop/NEXT.md (new): the next three deliberations in notebook-paste form — 19 export/performance fx parity, 20 native live playback via the engine (flip 06 divergence), 21 solo/audition semantics under fx.
- ops/deliberation-loop/LEDGER.md (new): all 18 shipped decisions with candidate, standing falsifier, proof tier.
- ops/deliberation-loop/stages/18-first-take-journey.md: the stage-record template, filled for the shipped deliberation 18.

## output
the loop is real, not a description: conductor prompt + ledger + queue + stage-record template + working pdf renderer, proven on 18. the next three deliberations are in NEXT.md ready to paste.
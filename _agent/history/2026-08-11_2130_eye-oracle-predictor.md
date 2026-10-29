# CaptainsLog — Eye Oracle (Higher-Order Next-Step Predictor)

**Timestamp:** 2026-08-11 21:30
**Working dir:** /Users/stevenjackson/Documents/DEVELOPMENT/Desktop Apps/CaptainsLog

## Request
Build a "higher order" pattern-prediction engine. Given the current activity + an "eye number," predict the next development step the user would most likely decide on — based on who they are and what choices they have made so far. Essentially: learn from past patterns, run the current activity through them, surface the probable next move.

## Actions
- **`eye.py`** (new, 370 lines): Higher-order pattern predictor that loads the TMG (474 nodes from `rae_data/tmg_nodes.jsonl`) and builds 7 prediction lenses:
  - Eye 1 — Sequence Mimicry: finds similar past activity sequences, predicts what followed
  - Eye 2 — Frequency Trajectory: transition-frequency model (e.g., after fixing → building)
  - Eye 3 — Temporal Rhythm: what you work on at this hour, on this day of week
  - Eye 4 — Project Flow: within-project action transitions (e.g., within CaptainsLog, building → testing)
  - Eye 5 — Agenda Rescue: open/decaying tasks from the Captain's agenda + TMG decay algorithm
  - Eye 6 — Topic Chain: keyword-cluster transition graph
  - Eye 7 — Collective Oracle: weighted ensemble of all 6 lenses
  - Features extracted per action: project, action type, topic cluster, hour bucket, day of week, keywords
  - Built project-keyword map for 18 projects (CaptainsLog, LoopLayer, GreenMan, Lense, Astryx, etc.) and action-type classifiers (building, fixing, refactoring, auditing, etc.)
  - Deduplicates near-identical agenda items via normalized-prefix fuzzy matching
  - Cached action sequence with 5-minute TTL

- **Server endpoints**: `GET /api/eye/predict?context=<text>&eye=<1-7>`, `GET /api/eye/status` in `server.py`
- **Frontend**: 5th right-sidebar tab "Eye" with context textarea, eye selector dropdown, and ranked predictions (confidence %, action, reasoning chain)
- **Verified**: End-to-end via Playwright — 8 predictions, insight line, zero page errors

## Output
The Eye Oracle is live. 7 prediction lenses read the user's 474-action development history and surface what they'd most likely do next. The Collective Oracle (Eye 7) blends all lenses into a single ranked list. Each prediction carries a confidence score and traceable reasoning.

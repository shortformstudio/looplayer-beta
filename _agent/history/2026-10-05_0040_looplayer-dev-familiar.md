# looplayer dev on the way — codebase familiar + handoffs found

**timestamp:** 2026-10-05 00:40 MDT | **working dir:** /Users/stevenjackson/Documents/DEVELOPMENT/CURRENT/looplayer
**scope:** IN_SCOPE /Users/stevenjackson/Documents/DEVELOPMENT/CURRENT/looplayer

## request
well lets get looplayer dev on the way. get super familiar with the codebase and find recent handoffs

## actions
- indexed repo in codebase-memory graph (moderate): 535 nodes, 1328 edges, 12 clusters, 2 parse-partial files (LoopContext, explainer html)
- architecture map via get_architecture: 4 providers over pure reducer; 20 entry points; hotspot useColors (21 in)
- read loopMachine.ts (563 ln — 18 intents, guards, effects, rejection toasts) + loopTypes.ts (64 ln)
- read utils/export-clips.ts (455 ln — composite/per-layer/bundle) + ExportPanel download wiring (anchor.click + immediate remove = async race)
- handoff hunt: sep-03 sdk54→57 migration (wip/lumina, device verification owed), sep-22 provider split (monolith → 3 providers, jest 14), this-session entries; git working tree has 49 uncommitted changes since d22819b (the daw-upgraded state); walkthrough.md pre-migration stale
- journal page 06 appended, pressed, canvas row laid; STATE.md appended with map + handoffs; tsc clean

## output
dev ready: machine + providers + export path digested; handoffs located; next from roadmap = protect the 49 uncommitted changes, then prove manifest download, exercise re-edit, device run

# launchpad workspace on project canvas — 6 app project nodes + shells

**timestamp:** 2026-10-04 21:05
**working dir:** /Users/stevenjackson/Desktop
**scope:** mixed (canvas server API drive + open commands from Desktop)

## request
every significant app gets its own project node in a project-canvas workspace
serving as the dev-session launchpad; each project node contains a terminal node
opened in the app's directory. then open project canvas + its enclosing folder.

## actions
- canvas MCP tools timed out repeatedly; drove the canvas HTTP API (11967)
  directly instead: discovered POST /api/workspaces, POST …/nodes (with
  connectTo+edgeLabel), POST …/activate, DELETE … (probed on throwaway
  workspaces, cleaned up).
- resolved canonical dirs via WORKSPACE.md: looplayer→CURRENT/looplayer,
  green man→CURRENT/GreenMan2 (main line; Essentials is the snapshot),
  DawSum→Desktop Apps/DawSum, offcoder→WILD CARD/inference offload,
  project canvas→~/Documents/project-canvas-app/project-canvas (moved 09-27),
  screen recorder→CURRENT/watcher/ScreenRecorder (local working copy; Seagate
  holds the archive source).
- created workspace **launchpad** (`w_muttvpbk91e3a5`): 6 project nodes in a
  3×2 grid, each with a 640×380 terminal node (cwd = app dir) below it, linked
  by a `shell` edge. verified: 12 nodes, 6 edges, all cwds correct.
- set launchpad as the active workspace; opened ProjectCanvas.app + ~/Applications.

## output
- launchpad live and active; app + folder opened.
- note: terminal shells spawn lazily (no sessionId until the canvas renders/
  focuses them) — cwd is pinned, so first focus lands in the right directory.
- "etc etc" apps not added — awaiting the list (candidates: app-hub, lense,
  pond-shop, hardware-interface, knowledge-compiler, social-dispatcher,
  GreenMan2-Essentials, Local-Council, modular, terr, voxcpm, watcher root).

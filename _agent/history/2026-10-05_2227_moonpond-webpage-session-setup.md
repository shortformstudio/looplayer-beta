# moonpond webpage dev — session setup: domweb versions + serving stack + canvas workspace found

**timestamp:** 2026-10-05 22:27 | **working dir:** /Users/stevenjackson/Documents/moonpond.org

**scope:** IN_SCOPE /Users/stevenjackson/Documents/moonpond.org (blessed with `.opencode-scope` this session; session launched from `~/Documents/Default Project`, OUT_OF_SCOPE, moved here)

## request

"okay lets begin developing the moonpond.org webpage. open up all domweb versions and any supporting sites or assets that need to be worked with. then check the workspaces in project canvas for one focused on webpage finalization and dev for moonpond"

## actions

### 1. scope ritual
- ran `scope-check.sh` from `~/Documents/Default Project` → OUT_OF_SCOPE; re-ran at `~/Documents/moonpond.org` → OUT_OF_SCOPE (no marker)
- blessed the project root: `touch ~/Documents/moonpond.org/.opencode-scope` → IN_SCOPE confirmed

### 2. domweb version inventory (found 3 lineages)
- **live deployed:** `moonpond.org/shared/domweb.js` (468 ln, md5 ead1e7a5…) + `shared/domweb.css` (133 ln, md5 37a37ec3…) — referenced by hub/index.html:443,454 · gallery/gallery.html:630-642 · sound/sound.html:831-832 · library/library.html:1850,1861. **no mandala hooks** (grep -c mandala = 0)
- **DESIGN root minimal:** `/Users/stevenjackson/Documents/desktop /DESIGN/domweb.js` (468 ln, md5 dd8f3c8c…) + `domweb.css` (133 ln). One-line diff vs live: DESIGN root POSTs `{html, name, key}` (saveKey routing); live POSTs `{html, name}`. CSS identical to live.
- **DESIGN Domweb suite (full):** `/Users/stevenjackson/Documents/desktop /DESIGN/Domweb/` — domweb.js (476 ln, mandala hooks = 2) + `domweb-mandala.js` (29,612 B) + domweb.css (309 ln, fuller overlay styles) + README.md. This is the mandala-capable bundle, not yet composed into the live pages.
- supporting: `DESIGN/pond-shop-panels/` (index.html + panel-room.js/css + panels/), `DESIGN/pond assets/`
- note: WORKSPACE.md says Domweb lives at `~/Desktop/DESIGN/`; actual path is `/Users/stevenjackson/Documents/desktop /DESIGN/` (space in dir name — mdfind + ls confirmed)

### 3. serving stack up
- carousel server started: `python3 app.py --no-browser` in `moonpond.org/server/pond-shop-carousel/` → PID 50433, port 11964, log `/tmp/moonpond-carousel.log`
- launcher `prototype/Open Pond Shop Carousel.command` is stale (points at deleted `/Users/stevenjackson/Documents/pond-shop-carousel`) — started the live server directly; launcher unedited
- all endpoints verified 200: root index, hub, sound, library, gallery, `/f/prototype/pond-shop.html`, `/f/os2theme/_editor.html`

### 4. opened (browser + finder)
- 7 tabs: `localhost:11964/f/webbundle/index.html` · `hub/index.html` · `sound/sound.html` · `library/library.html` · `gallery/gallery.html` · `/f/prototype/pond-shop.html` (atelier) · `/f/os2theme/_editor.html` (layout editor)
- Finder: `/Users/stevenjackson/Documents/desktop /DESIGN/Domweb` + `.../DESIGN`
- ProjectCanvas.app opened; active workspace switched to **moonpond** via socket bridge (`{"ok":true,"workspace":"moonpond"}`)

### 5. canvas workspace finding
- workspace **moonpond** `w_mut2y0sd437e99` — 11 nodes, 9 edges, updated 2026-10-04 12:54, cwd moonpond.org — this is the webpage finalization/dev workspace
  - browser nodes: moon → `/f/webbundle/index.html` · shop → `/f/webbundle/hub/index.html` · sound · library · · gallery · atelier → `/f/prototype/pond-shop.html`
  - terminals: cwd `/Users/stevenjackson/Documents/moonpond.org` + one bare `~`
  - summaries: "canvas moonpond pass" (6 browser nodes live, canvas overhaul) · "node finesse" (2px snap grid, node mini-bar) · "chrome freedom" (draggable panels, battleship minimap)
- other workspaces surveyed via `canvas.list_workspaces`: earth · fresh (active before switch), launchpad (77 nodes), green man · user journey, journal · looplayer, et al — none moonpond-webpage-scoped

## output

stack is live and open: server 11964 serving the full moonpond.org tree; 7 tabs open; canvas on the moonpond workspace with its 6 page nodes matching the open tabs. domweb map: live pages run the minimal 468-line bundle (no mandala); the mandala-capable suite (domweb.js + domweb-mandala.js + full css) sits in DESIGN/Domweb, offering the deploy/unify path. next moves: decide whether to compose the mandala suite into shared/, align the live save payload with the DESIGN root's `key` routing, and refresh the stale Carousel launcher.

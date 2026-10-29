# Cache cleanup + workspace map update

**timestamp:** 2026-09-02_0645 | **working dir:** /Users/stevenjackson

## request
yes please (clean tool caches ~8G). then update opencodes workspace map so every session is well informed of where each app codebase lives and the github repos and all dependencies.

## actions
- cleaned regenerable caches: ~/.bun/install/cache (2.5G), ~/.u2net model weights (1.4G), ~/.gemini/antigravity-cli (696M), ~/.local/share/uv (738M) → 5.3G freed; disk 8.9G → 11G free
- kept: ~/.gemini/config+settings (oauth), ~/.gemini/antigravity (state, 268M), ~/.local/share/opencode/opencode.db (2.3G — opencode's own db, needs offline VACUUM later), logs/snapshots
- wrote /Users/stevenjackson/.config/opencode/WORKSPACE.md — full app index: paths, github repos, ports/QRs, launchers, deps, backup posture, removed-items list
- AGENTS.md: added section "### 0. workspace map" pointing every session at WORKSPACE.md

## output
- workspace map becomes the canonical consult-first reference (greenman2/modular/looplayer/aesthetic/social-dispatcher/bookmaker/resonance/etc + QR hub + deps + secrets discipline)
- follow-ups: VACUUM opencode.db offline (2.3G), decide .gemini/antigravity (268M state), empty Trash only after protection-sentinel review

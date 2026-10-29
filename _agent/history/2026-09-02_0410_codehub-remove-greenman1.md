# CodeHub — remove stale green man apps from hub

**timestamp:** 2026-09-02_0410 | **working dir:** /Users/stevenjackson

## request
remove and delete the other green man apps in the expo dev hub (organic master gardener) and (base foundation).

## actions
- registry locations: ~/.config/opencode/code-hub/apps.json (user layer) + server.js DEFAULT_APPS/KNOWN_PATHS (defaults)
- removed greenman-regen (Organic Master Gardener, 8082) + greenman-base (Base Foundation, 8084) from apps.json and both hardcoded maps in server.js
- notes dir had no greenman entries (looplayer/aesthetic/ventscope only) — nothing to clean
- restarted hub server (old pid 32571 → new 32849); refreshed native CodeHub window (pkill + reopen)

## output
- hub grid now: greenman2 (online, exp://192.168.1.94:8083), looplayer, aesthetic, ventscope — both green man 1 entries gone
- disk repos for those apps untouched (still at ~/Organic-Master-Gardener/artifacts/green-man and ~/Documents/DEVELOPMENT/GreenMan/artifacts/green-man) — removal is hub-registry only

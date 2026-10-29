# GreenMan2 push + expo dev hub open with QR codes

**timestamp:** 2026-09-02_0400 | **working dir:** /Users/stevenjackson

## request
yes push the commit. then open expo dev hub and display the qr codes

## actions
- push: checked git state — HEAD is on branch `knowledge` which is ALREADY pushed (github HEAD = 284ba11 = local HEAD); `main` ref lags at 0b97dc1 by 6 commits (d9fc3e5..284ba11 lineage, an older release line) — nothing new was pushed because there are no unpushed commits; push reported "Everything up-to-date"
- located hub: qr-hub evolved into code-hub at ~/.config/opencode/code-hub/ (server.js, port 11962, apps.json registry of 6 expo apps incl greenman2:8083, path CURRENT/GreenMan2)
- hub was not running (no launchd agent, no process on 11962); started `nohup node server.js` (pid 32571)
- started greenman2 metro: `nohup pnpm exec expo start --lan --port 8083` from CURRENT/GreenMan2 (pid 32573, log /private/tmp/greenman2-expo.log)
- verified /api/status: greenman2 online, source metro, exp://192.168.1.94:8083
- opened native hub window: /Users/stevenjackson/Applications/CodeHub.app

## output
- hub: http://127.0.0.1:11962 — window open, greenman2 QR live exp://192.168.1.94:8083
- other hub apps (greenman-regen 8082, greenman-base 8084, looplayer 8081, aesthetic 8086, ventscope 8085) offline by default; their QR rows show offline
- push result: all work already on github on branch `knowledge`; `main` remains the older line (0b97dc1)

## open items
- optionally fast-forward `main` to 284ba11 if the main line should carry the newest work
- hub is manual-start now (launchd agent removed) — could re-add a LaunchAgent for always-on behavior

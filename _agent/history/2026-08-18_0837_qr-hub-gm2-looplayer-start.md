# Expo QR Hub — Fresh Start of LoopLayer + GreenMan2 Metros

**Timestamp:** 2026-08-18 08:37 (session)
**Working dir:** ~/Documents/DEVELOPMENT

## Request
"open up the expo dev qr code hub. start up green man 2 and looplayer servers"

## Actions
- Verified QR hub LaunchAgents (`com.opencode.qr-hub` :11962 server + `com.opencode.qr-hub.window` display) already loaded (PIDs 950/951).
- Found both Metros already running from a prior session (8081/8083) — killed them cleanly and relaunched fresh.
- LoopLayer: `nohup pnpm exec expo start --lan --port 8081` from `LoopLayer/artifacts/mobile`, log `/private/tmp/looplayer-expo.log` (PID 63812).
- GreenMan2: `nohup pnpm exec expo start --lan --port 8083` from `GreenMan2/`, log `/private/tmp/greenman2-expo.log` (PID 63840).
- Opened QRHub.app display window + browser hub `http://127.0.0.1:11962?fresh=1`.
- Verified `/api/status`: looplayer 8081 online (metro), greenman2 8083 online (metro). Green Man (8082) remains offline by design.

## Output
- LoopLayer QR: exp://192.168.1.94:8081
- Green Man 2 QR: exp://192.168.1.94:8083
- Hub: http://127.0.0.1:11962 — both apps scannable from phones on the LAN.

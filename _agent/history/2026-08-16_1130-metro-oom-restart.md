# LoopLayer — QR Wouldn't Load (Metro OOM-Killed)

**Timestamp:** 2026-08-16
**Working dir:** `~/Documents/DEVELOPMENT/LoopLayer/artifacts/mobile`

## Request
"theres a problem with requested app. doesnt even start loading from qr scan"

## Diagnosis
- `curl :8081/status` empty, no listener on 8081, log ended with `Command was killed with SIGKILL: expo start --localhost --port 8081` — the dev server had been OOM-killed (Mac at 95M free, 3.2G compressed, load avg 8-12; several dev servers running).

## Fix
- Relaunched Metro detached: `nohup pnpm exec expo start --lan --port 8081 > /private/tmp/looplayer-expo.log 2>&1 &` (LAN mode binds all interfaces so the phone can reach it directly).
- Verified: packager running on *:8081, iOS manifest serves SDK 54, QR hub shows exp://192.168.1.94:8081 online with fresh QR.

## Advisory
- Memory pressure is real: quit unused dev servers (GreenMan 8082/8083) if it recurs. The user's other Metro processes were left untouched.

# Green Man 1 Up + Fresh Green Man 2 Scaffold

**Timestamp:** 2026-08-14 (session 3)
**Working dir:** ~/Documents/DEVELOPMENT

## Request
Pull up Green Man, then create a new Expo project "Green Man 2" — a totally fresh version.

## Actions
- Started Green Man 1 Metro (`~/Organic-Master-Gardener/artifacts/green-man/`) on 8082 — QR hub now shows it online (`source: metro`).
- Scaffolded Green Man 2 with `pnpm dlx create-expo-app@latest GreenMan2 --template default` at `~/Documents/DEVELOPMENT/GreenMan2/`.
  - Fresh SDK: Expo SDK 57, React 19.2.3, RN 0.86.2, TypeScript 6.0.3, expo-router (src/app layout). No workspace/Replit legacy.
- Registered in the QR hub: `POST /api/apps {id: greenman2, name: "Green Man 2", port: 8083}`.
- Started Green Man 2 Metro on 8083. SDK 57 `--localhost` binds `[::1]` only (unreachable from hub/phones) — restarted with `--lan`; listens on wildcard, manifest returns `hostUri 127.0.0.1:8083`, hub rewrites to `exp://192.168.1.94:8083`.
- Activated QRHub window — now displays 3 QRs.

## Output
- Hub status: looplayer 8081 online · greenman 8082 online · greenman2 8083 online
- Green Man 2 scaffold at ~/Documents/DEVELOPMENT/GreenMan2/ — default template, ready for fresh build-out
- Note: bare `curl /` without expo-platform header returns 000 on SDK 57 Metro — normal; /manifest and header'd requests return 200

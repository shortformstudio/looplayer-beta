# LoopLayer + GreenMan2 — Version Pin + Loop Persistence Wire (Steps 1 & 2)

**Timestamp:** 2026-08-18 (session 3)
**Working dir:** ~/Documents/DEVELOPMENT

## Request
"perform 1, 2" — from the 5-step advisory: (1) pin SDK 54 clean, (2) wire LoopLayer api-server into the mobile app.

## Actions

### Step 1 — Version pin (both projects)
- `expo install --fix` in LoopLayer mobile (expo 54.0.35→54.0.37, expo-file-system 19.0.23→19.0.24, expo-constants 18.0.13→18.0.14) and GreenMan2 (expo 54.0.36→54.0.37, same + jest-expo 54.0.17→54.0.18).
- `expo install --check` clean in both. SDK 54 stays; the v57 jump remains a deliberate later migration.

### Step 2 — Loop persistence wire
- **lib/db**: postgres → sqlite via better-sqlite3 (added `allowBuilds: better-sqlite3` to pnpm-workspace.yaml; esbuild config already externalized it). New `loops` table (id, title, durationMs, masterDurationMs, beatsPerLoop, bpm, trims, bracketStartMs, layerIndex, audioPath, createdAt). Hand-written zod `insertLoopSchema` (drizzle-zod 0.8.3 hits a dual-zod type mismatch — dropped).
- **api-server**: new `routes/loops.ts` — POST/GET/GET:id/DELETE `/api/loops`, PUT/GET `/api/loops/:id/audio` (raw binary, 1gb limit, stored in `artifacts/api-server/data/audio/`). Added better-sqlite3 as a direct dep (runtime resolution of the externalized native module).
- **openapi.yaml**: loops + audio paths/schemas; orval codegen regenerated api-client-react + api-zod.
- **mobile**: added `@workspace/api-client-react` dep; `constants/api.ts` derives API host from `Constants.expoConfig.hostUri` (LAN) on port **11969** (11961 was taken by Moonpond Hub Carousel); `lib/loopSync.ts` syncs loop metadata + uploads media (expo-file-system File as Blob; orval's generated Blob body JSON.stringify bug bypassed via customFetch); LoopContext calls sync on confirmLoop/confirmBracket, delete on removeLoop — all fire-and-forget.
- Exported `customFetch` from api-client-react index.
- DB: `~/.data/loops.db` (WAL), drizzle push applied.
- Server: `PORT=11969 DATABASE_URL=file:.../loops.db node dist/index.mjs`, log `/private/tmp/looplayer-api.log`.

## Output
- API live on http://127.0.0.1:11969 — healthz, create/list/get/delete, audio upload/download all smoke-verified (test row cleaned up).
- Mobile iOS bundle compiles with sync code (11.2MB, markers present).
- QR hub: looplayer 8081 online, greenman2 8083 online.
- Typechecks: db/api-server/mobile clean; mockup-sandbox has a pre-existing React-ref type error (untouched).

## Advisory
- The API server has no auth and binds all interfaces on the LAN — fine for the dev loop; add a shared token before any non-LAN exposure.
- mockup-sandbox typecheck is red (pre-existing); fix or exclude from `pnpm typecheck` when convenient.

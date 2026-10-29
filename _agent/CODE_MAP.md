# looplayer — code map
_generated 2026-10-19_

root: `~/Documents/DEVELOPMENT/02-mobile/expo/looplayer`

## run / build
- `start`: expo start --port 8086
- `start:tunnel`: expo start --tunnel --port 8086
- `build`: expo export --platform web
- `typecheck`: tsc -p tsconfig.json --noEmit
- `test`: jest

## languages (files per extension, pruned)
```
149 md
  38 ts
  33 tsx
  25 json
   4 html
   3 js
   2 py
   1 swift
```

## top-level layout
```
/Users/stevenjackson/Documents/DEVELOPMENT/02-mobile/expo/looplayer
context
app
app/(tabs)
constants
utils
docs
components
components/studio
components/camera
hooks
lib
lib/__tests__
ops
ops/deliberation-loop
playwright-report
playwright-report/data
test-results
test-results/looplayer.canary-Looplayer-39d16-must-fail-M04-mechanic-gate-mobile-iPhone14
modules
modules/looplayer-engine
e2e
e2e/maestro
e2e/results
assets
assets/images
```

## git
```
origin	https://github.com/shortformstudio/looplayer.git (fetch)
origin	https://github.com/shortformstudio/looplayer.git (push)
BRANCH:dev/looplayer-2.0
2026-10-05 feat: seamless loop envelope — instant playback + live retime
2026-10-05 chore: snapshot daw-upgraded state onto 2.0 iteration branch
2026-09-20 feat: complete Expo SDK 57 migration (expo-video + expo-audio) with 5-track DAW engine, state machine v2, and hardened web recorder
```

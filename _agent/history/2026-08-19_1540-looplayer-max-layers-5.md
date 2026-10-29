# LoopLayer max layers 4 → 5 + commit

**Timestamp:** 2026-08-19
**Working dir:** /Users/stevenjackson/Documents/DEVELOPMENT/LoopLayer

## Request
"make it 5 layers on both the app and .tsx. then commit to git"

## Actions
- `LoopContext.tsx`: MAX_LOOPS 4→5 (all UI surfaces read `maxLoops` from context — camera counter, hints, next-layer/save gate inherit automatically).
- `app/(tabs)/index.tsx`: entrance copy "up to 4 layers" → "up to 5 layers".
- `LOOPLAYER_MECHANICS.md`: "Max 6 layers" → "Max 5 layers" (doc was already stale vs code).
- `pnpm --filter @workspace/mobile typecheck` clean.
- Committed `b7570ab` "feat: raise max layers to 5 — MAX_LOOPS, entrance copy, mechanics doc". Note: LoopContext.tsx carried pre-existing unstaged sync-wiring (syncLoopToServer/deleteLoopFromServer) into the commit; user confirmed this is fine.

## Output
Commit b7570ab on main (local). MAX_LOOPS = 5; typecheck passes.

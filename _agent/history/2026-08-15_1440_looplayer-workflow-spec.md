# LoopLayer — Workflow Spec PDF + Quantized Envelope Workflow Implementation

**Timestamp:** 2026-08-15
**Working dir:** `~/Documents/DEVELOPMENT/LoopLayer`

## Request
"let us begin perfecting the workflow. record first loop > bpm and timelength of loop is set in stone > ... as soon as recording is stopped, the loop begins to play over and over ... click record any time ... quantize starting record with the next beat ... app will keep the whole recording in it's timeline, but when recording is stopped, the timelength that was set in stone at the beginning will be an envelope at the end of the new loops timeline. the user can move the envelope back by the beat ... done with arrows left right, but also the loop along with all other recorded loops should be playing on loop the whole time ... formalize this process in technical terms and deliver the explainer in pdf form with technical diagrammatic visuals, minimal simple. and then ensure this workflow is implemented in the code"

## Actions
**Code (artifacts/mobile):**
- `context/LoopContext.tsx` — `armRecording` resumes the clock before arming (quantization always lands on a live beat grid); `onRecordingComplete` / `onRecordingCompleteWithRaw` keep the master clock running when entering `browsing`, so all layers loop during envelope selection.
- `app/(tabs)/camera.tsx` — `loopsPlaying` now includes the `browsing` phase (VideoStack never stops during selection).
- `components/TimelineBrowser.tsx` — added `syncWithClock` prop (true for fresh takes): preview video chases the shared master clock via `subscribePlayback` (drift-check seek every tick, boundary-wrap timer with 150ms lead, matching VideoLayer). Added beat-step arrow controls `stepBracket(±1)` stepping exactly `masterDuration/beatsPerLoop`, with SECTION n OF m readout and live audition seek on each step. Re-edit mode keeps the standalone play/pause audition. Drag-snap to beat grid retained.
- Fixed stray `P ` corruption at line 1 of `app/(tabs)/index.tsx`.
- `pnpm exec tsc -p tsconfig.json --noEmit` — clean.

**PDF (`LOOPLAYER_WORKFLOW_SPEC.pdf`, 6 pages, reportlab):**
- System invariants (D, B, beat, BPM), phase machine diagram, 8 steps with minimal navy/cream/gold diagrams: first take → trim locks D; auto-loop; quantized arming at next beat; open-ended take retained; default envelope at tail; beat-step arrows; live synced audition of stacked layers; timing math (t = D/B, quantized start, envelope set k·t, default k) + implementation map to code locations.
- reportlab 5.0 quirks handled: `pdfmetrics` moved to `pdfbase.pdfmetrics`; `setCharSpace` removed → manual char-by-char tracking; all non-Latin-1 glyphs (τ, ◀▶, →, −, ≡, ∈, ⌊⌋) replaced with ASCII to avoid black boxes.
- Verified: 6 pages, 0 out-of-bounds glyphs (pypdf visitor), gold/content pixel presence per page.

## Output
Workflow formalized as PDF spec and implemented: subsequent takes arm + count-in to the next beat, record open-ended with full raw retained, envelope defaults to final D and steps ±1 beat via arrows while every layer loops in sync.

## Advisory notes
- `LOOPLAYER_MECHANICS.md` §1.2/§1.3 updated to reflect the new `syncWithClock` audition path, beat-step arrows, and arm-resumes-clock behavior.
- No test files exist in the current tree (mechanics doc references 103 tests from an earlier structure) — worth re-adding jest coverage for the new bracket/arrow logic.

## Hardening Audit Round (2026-08-15)
**Request:** "are we absolutely sure all steps are accounted for? no crashes? no silent 404s?"

**Verified:**
- All 11 workflow steps traced end-to-end against implementation (first take → trim locks D → auto-loop → quantized arm → open-ended take → envelope at tail → ±1 beat arrows → synced audition → rinse/repeat).
- All Ionicons names used exist in glyphMap (only "x" flagged, but it's Feather's — exists).
- app.json asset paths exist (icon.png); no stale asset references.
- `expo export --platform web` succeeds — all modules resolve at bundle level (no silent import 404s).

**Fixed:**
- `TimelineBrowser` zero-length take → NaN crash vector: `safeDuration` guard, `takeInvalid` banner + disabled confirm for takes shorter than D (envelope set is empty for T < D).
- `camera.tsx` zero/negative elapsed after recording → disarm + Alert (native + web).
- `LoopContext.stopAndMeasure` before start → returns 0.
- `confirmBracket`/`confirmEditBracket` → `Number.isFinite` guards + endTrim clamped to recording duration.
- REAL BUG: `handleStartRecording` computed `getNextLoopBoundary()` before `armRecording()` resumed a paused clock — count-in would land on a stale boundary. Reordered: arm first, then boundary math.

**Remaining honest caveats:**
- D (length) is in stone; displayed BPM derives from beatsPerLoop which is user-changeable in the studio — changes the label, not the timing. Lock if desired.
- `maxDuration: 300` (5 min) caps "record as long as you wish" on both native and web.


## BPM Lock Round (2026-08-15)
**Request:** "wonderful. yes lock it please"

**Done:**
- `beatsPerLoop` moved from camera-local state into `LoopContext` as project state, persisted to `looplayer_beats_per_loop` (validated 2/4/8/16 on hydrate).
- `lockBeatsPerLoop(b)` is the only write path: it no-ops permanently once `masterDuration` exists. `handleConfirmLoop` locks the grid BEFORE `confirmLoop` sets D — B and D freeze together at the first trim confirm.
- Project resets (`clearAll`, last-loop removal) clear the stored beats key and restore the default (4).
- BPM readout, count-in interval, bracket snapping, beat grid, and metronome all read the locked context value.
- Typecheck clean. Mechanics doc §1.1 / §3.5 updated.

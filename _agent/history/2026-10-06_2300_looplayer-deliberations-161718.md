# looplayer 2.0 — deliberations 16/17/18 shipped

**timestamp:** 2026-10-06 (late) | **working dir:** ~/Documents/DEVELOPMENT/CURRENT/looplayer
**scope:** IN_SCOPE ~/Documents/DEVELOPMENT/CURRENT/looplayer (branch dev/looplayer-2.0)

## request
notebook returned deliberations 16 (tempo/time signature → mathematical re-windowing), 17 (instrument memory → split device+slot), 18 (first-take journey → ghost envelope + interaction gate); implement + next deliberations.

## actions
- 16 mathematical re-windowing: new setBeatsPerLoop (post-lock grid re-division, no audio change) in LoopStateProvider + context; BeatsSheet modal (2/4/8/16) opened by tapping the BPM readout in the top bar. the click, envelope beat grid, count-in, and bpm readout all re-derive from the same master.
- 17 split memory: metronomeOn persisted as device-global (saveMetronome/rawMetronome through LoopPersistenceProvider, loaded on bootstrap); monitor already global; fx + windows + tempo stay inside loop/session data; navigator.storage.persist() requested on web bootstrap with dev logging.
- 18 ghost envelope + gate: new GhostEnvelope component rendered on the empty stage (dim swell waveform, ghost bracket in the second half where the first loop will land, caption); RecordButton gained a slow breathing halo (idlePulse) on the empty stage; permission flow already awaited inside the tap gesture (HIG-respecting) — no machine change needed.
- verified: typecheck clean · jest 22/22 · bundle contains GhostEnvelope/BEAT GRID/setBeatsPerLoop/idlePulse · live at 8086.

## output
all three shipped. falsifying triggers standing: grid-misalignment reports revert the beat picker (16); persist() refusal weakens memory (17); permission-delay/missed-audio on take 1 hard-halts the clock (18).
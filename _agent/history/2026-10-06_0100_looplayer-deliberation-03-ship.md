# looplayer 2.0 — deliberation 03 shipped (hybrid routing audio graph)

**timestamp:** 2026-10-06 (early hours) | **working dir:** ~/Documents/DEVELOPMENT/CURRENT/looplayer
**scope:** IN_SCOPE ~/Documents/DEVELOPMENT/CURRENT/looplayer (branch dev/looplayer-2.0)

## request
notebook deliberation 03 returned candidate 2 (hybrid routing — monotonic master + createMediaElementSource graph with seam crossfade); user asked to implement it and construct the next 3 deliberation prompts.

## actions
- utils/webAudioGraph.ts (new): shared web AudioContext manager — ensureGraph (lazy create/resume on gesture paths, logs baseLatency/outputLatency in dev), attachLayer (createMediaElementSource + per-layer gain → master), detachLayer, dipLayer (12ms gain dip scheduled on the audio clock to mask boundary resync clicks), teardownGraph; every call is a safe no-op off-web.
- components/VideoStack.tsx: VideoLayer wraps its VideoView in a ref'd View and polls (150ms, ≤12 tries) for the rendered <video> element to attach on web; detaches on unmount; ensureGraph() at playback kickoff; dipLayer(loop.id) before each boundary seek.
- verified: typecheck clean · jest 18/18 · bundle contains the graph module · live at http://localhost:8086.
- constructed the next 3 deliberation prompts (04 adaptive spin-up calibration, 05 export path unification, 06 native mixing parity) in chat.

## output
hybrid routing live: monotonic master unchanged, web layers now mix through one audio graph with seam masking. falsifying evidence under observation: fixed uncorrectable buffering latency from createMediaElementSource, or browser refusal of 5 concurrent media element sources.

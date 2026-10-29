# looplayer 2.0 — seamless loop envelope restructure

**timestamp:** 2026-10-05 01:30 MDT | **working dir:** /Users/stevenjackson/Documents/DEVELOPMENT/CURRENT/looplayer
**scope:** IN_SCOPE /Users/stevenjackson/Documents/DEVELOPMENT/CURRENT/looplayer

## request
revise and restructure the timeline waveform display and loop envelope ui: initial loop = entire waveform with envelope spawning endpoint→halfway, that length = project loop length; instant playback after stop; count-in above the record button; record + play/pause below the footage

## actions
- lib/loopMachine.ts: RECORDING_COMPLETE auto-commits (first take: bracket [half→end], master = length, phase playing, START_CLOCK; later takes: master-locked window at endpoint, clock unbroken); new RESIZE_BRACKET intent (root re-anchors master live); makeLoop helper extracted
- context/LoopStateProvider.tsx + LoopContext.tsx: resizeBracket action through interface + value + deps
- components/LoopEnvelope.tsx (new): full-recording waveform bars, draggable start/end handles + body move, playback head RAF, ms readouts, done button; fixed stale first-render closure with liveRef at grant
- app/(tabs)/camera.tsx: envelope inline in card (opens on newest loop), status/count-in block ABOVE record button, record + play/pause in card below footage, tap-anywhere limited to record-stop + armed-cancel
- verified headed on 8090: take1 master 871 = half take, no modal, envelope visible, drag shrink 1106→556 live, body move length-locked, take2 master locked + envelope on layer 2, arm→record 759ms, 0 page errors; tsc clean
- commit f7ebb1e on dev/looplayer-2.0; journal page 08 pressed + canvas row; STATE.md updated

## output
new loop workflow: stop → loop plays instantly, envelope on full waveform (endpoint→halfway by default), drag to retime live; buttons and count-in restructured; iteration live on hub tab looplayer 2.0 :8090

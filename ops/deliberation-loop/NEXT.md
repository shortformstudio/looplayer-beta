# next deliberations — queue

each entry is a prompt to paste into the notebook. the conductor picks the first
entry whose question has no open falsifier against it.

---

## 19 — export/performance parity: does the offline render carry the fx?

ledger note: deliberations 13 and 05 built two audio paths — the live web graph
carries per-layer fx (space, echo), while `renderCompositeAudioOffline` mixes
volume only. the exported file and the performance are not the same sound.

```
problem: live playback runs per-layer fx through the web graph; the offline
composite render schedules layer volume only. the shared file understates the
performance.

gather on: how daws render effects into offline bounce (ableton "bounce via
inserts", logic "offline bounce" inheriting channel inserts); whether
offlineaudiocontext convolvernode + delaynode reproduce a live chain exactly;
and what a listener notices first when a reverb tail is missing from a file.

deliberate: candidates (1) render fx into the offline mix faithfully, (2) export
dry on purpose and label it, (3) dual export (with/without fx). weigh parity of
sound, render cost, and schema v2's place in it — the manifest should grow an
fx field either way. name the falsifying evidence and assumptions.
begin by gathering, then deliver.
```

---

## 20 — native live playback: does the engine leave the export box?

ledger note: deliberation 06 accepted native as the dry scratchpad while the
custom module (stage 3/4 of the native engine journey) now exists — the module
can decode, mix, and schedule audio offline. the question is whether it should
also host live playback.

```
problem: web plays through a real audio graph with seam masking; native plays
independent expo-video elements with hard cuts. the custom engine already
proves it can decode five layers and mix them.

gather on: how mobile daw/looper apps run their own audio engine over video
(soundroid's timing model, bandlab's), and whether a native module can own
playback scheduling while video stays on expo-video surfaces.

deliberate: candidates (1) keep the divergence permanently — zero risk, (2)
engine-owned audio + expo-video video surfaces synced to engine time,
(3) engine owns both audio and video decode on android. weigh what flips the
parity promise, what it costs in battery and build surface, and which
capability flag moves when. name the falsifying evidence and assumptions.
begin by gathering, then deliver.
```

---

## 21 — solo and audition semantics under fx

ledger note: solo mutes other players through the graph today; with per-layer
fx chains (13), soloing a layer must audition the whole chain, and the question
of whether solo bypasses or preserves the seam dip (09) is open.

```
problem: audition (press-and-hold solo) routes through the same gain graph as
playback. under per-layer fx, "solo this track" must mean the performer hears
that track's full chain — and the 12ms seam dip is a monitoring artifact that
must never reach a soloed ear as a rhythmic flinch.

gather on: how daws audition (solo vs monitor vs cue buses) and why audition
paths usually bypass visual-metering artifacts; what rc-505 does when you solo
a track with fx on it.

deliberate: candidates (1) solo = full chain including dips, (2) solo = full
chain with dips suppressed, (3) a dedicated audition bus that re-routes on
press-in. weigh perceptual correctness, implementation surface in the existing
graph, and cross-platform parity. name the falsifying evidence and assumptions.
begin by gathering, then deliver.
```
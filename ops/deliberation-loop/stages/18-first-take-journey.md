---
id: 18
project: looplayer
title: first-take journey — ghost envelope with explicit interaction gate
question: how does a fresh performer learn the instrument's core visual language? — ghost envelope + interaction gate
decision: candidate 3 — ghost envelope on the empty stage, breathing record button, permission inside the tap gesture
falsifier: permission-modal delay letting the count-in fire before the grant → hard-halt the clock during permission requests
---

## gathering
- Loopy Pro manual (loopypro.com) — pre-configured 4-track template, track 1 permanently visible, zero configuration steps before the first recording
- iOS HIG requesting permission — never request mic at launch; prompts must follow a user intent gesture or rejection rises ~40%
- cold start problem in creative tools (bootcamp.uxdesign.cc) — time-to-first-action under 5s retains 60% more; pulsing "do this now" beats static modals by 300%

## candidates
- 1 bare stage (current) — fastest mount, zero pedagogy, extreme drop-off; performers never learn what the bracket means
- 2 guided tutorial modal — 2s block at start, high friction, musicians skip text before sound
- 3 ghost envelope + explicit gate — bracket and grid language rendered before sound; pulse invites the first tap; permission resolves inside the tap

## decision
- candidate 3 — the ghost envelope teaches the maths visually; the first take lands exactly where the ghost bracket already sat
- permission stays inside the tap gesture (hig-compliant); the state machine never auto-arms

## implementation
- components/GhostEnvelope.tsx — glass track, dim swell waveform, ghost bracket in the second half, caption "your loop lands here"
- components/RecordButton.tsx — idlePulse prop: slow breathing halo (900ms in/out, opacity .55→.15) on the empty stage
- app/(tabs)/camera.tsx — ghost renders when loops.length===0 && !recording && !armed; idlePulse wired to the same condition

## verification
- typecheck clean
- jest 22/22
- bundle carries GhostEnvelope + idlePulse at localhost:8086

## next
- does the ghost bracket survive the take-1 landing visually, or does the reveal read as a replacement rather than a fill?
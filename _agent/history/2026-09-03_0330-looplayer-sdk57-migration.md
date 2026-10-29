# LoopLayer — Expo SDK 54→57 + expo-av migration (WIP branch)

**timestamp:** 2026-09-03 | **working dir:** /Volumes/Seagate Backup Plus Drive/DEVELOPMENT/CREATIVE SUITE/Layered-Loop-Studio-main

## context
User wanted the LoopLayer app (running in Expo Go 54) upgraded to Expo Go 57, then booted for a QR scan from the code-hub.

## actions
- Distinguished two LoopLayer trees: Desktop `CURRENT VERSIONS/LoopLayer` (stable, repo shortformstudio/Layered-Loop-Studio, HEAD 8a3eb3e) vs Seagate `Layered-Loop-Studio-main` (dev tree, 42-file uncommitted Lumina overhaul, NO remote). User chose to boot the Seagate Lumina tree.
- Snapshot: created local branch `wip/lumina-sdk57-upgrade` and committed the 42-file Lumina working tree (cbb7748). main untouched.
- SDK upgrade: expo 54.0.27→~57.0.19, @expo/cli→57, RN 0.81.5→0.86.3, react 19.2.3, typescript ~6.0.3, expo-camera ~57.0.4. Confirmed expo-av removed in SDK55+/absent from SDK57 (docs + bundledNativeModules). expo-audio ~57.0.4 + expo-video ~57.0.3 added; config plugins added.
- Media migration (expo-av → expo-video/expo-audio): VideoStack (phase-lock engine → VideoPlayer currentTime seeks), TrimEditor, TimelineBrowser (VideoPlayer + timeUpdate window loop), audioAnalysis (createAudioPlayer duration), latencyCalibrator (see caveat), index audio-mode → setAudioModeAsync.
- Fixes: tsconfig ignoreDeprecations 6.0 (TS6 baseUrl); RN0.86/TS6 breaks (absoluteFillObject, LinearGradient tuple).
- **committed d5588c8** on `wip/lumina-sdk57-upgrade`. Mobile typecheck CLEAN.

## caveats (device verification needed)
- expo-audio exposes recording ONLY via the `useAudioRecorder` hook (no imperative factory; `new AudioRecorder()` is a type-only export) → `calibrateLatency()` now returns null. TODO: refactor caller to host a recorder hook. Float32 helpers left unused.
- Phase-lock timing + window-loop enforcement ports are best-effort and MUST be verified on-device in Expo Go 57 (which now requires a login).
- Seagate repo still has NO remote; Lumina + SDK57 work only on this machine/branch. Offer push/remote.

## prior memory this session
- current-codebase-audit + resume-prompts, final-boarding-call PDF, code-hub top-margin fix (native inset 22px), my-library B1 commit+push, my-library-windows new repo shortformstudio/my-library-windows (d94873f), CodeHub = QRHub (loads 127.0.0.1:11962).

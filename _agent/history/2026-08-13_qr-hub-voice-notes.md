# QR hub — desktop-native polish + voice memo notes workflow

**Timestamp:** 2026-08-13
**Working dir:** /Users/stevenjackson/.config/opencode/qr-hub

## Request
Make the hub more desktop-native and add a voice memo recorder for prompts. Workflow: scan QR → test on phone → click the mic → thoughts transcribed into a text box beside the QR → saved to the per-app index, copyable to an LLM, persistent as a lookable record.

## Actions
- **server.js — dev notes API + markdown store:**
  - `notes/<appId>.md` files — one per app, `## YYYY-MM-DD HH:MM` sections.
  - `GET /api/notes?app=` → `{app, markdown, entries:[{ts,text}]}`; `POST` appends a timestamped section. OPTIONS preflight handled (CORS for WKWebView fetch).
  - Fixed a JS regex bug along the way: `\Z` (PCRE) doesn't exist in JS — replaced with a `split(/^## /m)` block parser.
- **index.html — two-column hub layout (640px card):**
  - Left: QR + badge + URL/COPY + meta. Right: NOTES panel.
  - Composer: mic button (only shown when `window.QRHUB_NATIVE`), status line, textarea, SAVE / COPY / COPY ALL buttons.
  - History list: timestamped notes, newest first, each with its own COPY; COPY ALL puts the full markdown (with `# APP — dev notes` header) on the clipboard for LLM paste.
  - Bridge: `window.__hubOnMessage({action: recordingStarted|transcript|stopped|error, ...})` handles live transcription streaming into the textarea.
  - Notes load on app-tab switch; saves append and re-render.
- **QRHub native app (Swift):**
  - `SFSpeechRecognizer` (en-US) + `AVAudioEngine` mic tap streaming into `SFSpeechAudioBufferRecognitionRequest`, partial + final results pushed into the page via `evaluateJavaScript`.
  - WKScriptMessageHandler `hub` for startRecording/stopRecording from the page's mic button.
  - `window.QRHUB_NATIVE = true` injected at documentStart.
  - Info.plist: NSMicrophoneUsageDescription + NSSpeechRecognitionUsageDescription; version 1.1.
  - Window widened to 660×600 (QR + notes side by side), minSize set, still floating/all-spaces/left-edge, ad-hoc signed.
- LoopLayer `dev-qr/` copy re-synced.

## Verified
- Notes API: GET empty → POST → entry parsed + markdown written → second POST to greenman → both files on disk → GET returns entries (after the regex fix). Test notes deleted afterward.
- New page markup served (notesApp/micBtn/COPY ALL present).
- Window app restarted → loads new page, pings within ~1s.
- Mic path is code-complete but untested live (needs the user to tap REC and grant mic/speech permissions on first use — TCC prompts).

## Files
- `~/.config/opencode/qr-hub/server.js`, `public/index.html`, `native/Sources/QRHub/main.swift`
- `~/Applications/QRHub.app` (v1.1)
- Notes land in `~/.config/opencode/qr-hub/notes/<app>.md`
# vision diagnosis + error inbox watcher
**timestamp:** 2026-10-10_1835 | **working dir:** /Users/stevenjackson/Documents/DEVELOPMENT/CURRENT/looplayer | **scope:** IN_SCOPE /Users/stevenjackson/Documents/DEVELOPMENT/CURRENT/looplayer
## request
what is wrong with vision backend; build system that wakes agent with errors instead of screenshot relay
## actions
diagnosed vision: lockfort.local pings, llama-server 8080 serves Qwythos 9B GGUF (text-only), image_url payload gets HTTP 400 — no multimodal model loaded. built: utils/deviceErrorTrap.ts (dev-only ErrorUtils forwarder preserving redbox) wired in _layout; ~/.config/opencode/looplayer-errors/watch.sh (15s hub-log poll, dedupe, inbox.jsonl, mac notification); launchd agent com.moonpond.looplayer-errors bootstrapped and verified running. typecheck clean, jest 28/28.
## output
vision needs a vision GGUF+projector loaded on the windows lockfort box — not doable from here. wake-up semantics honest: agent cannot self-wake; system auto-captures + notifies user instantly + inbox-first ritual per turn. covers js/logbox/promise/record errors; hard native crashes still need the photo.

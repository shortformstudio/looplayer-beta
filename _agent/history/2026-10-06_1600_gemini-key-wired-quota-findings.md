# gemini api key wired — quota findings

**timestamp:** 2026-10-06 (evening) | **working dir:** ~/Documents/DEVELOPMENT/CURRENT/looplayer
**scope:** IN_SCOPE (deliberation lane lives in ~/.config/opencode/tools/deliberate-mcp)

## request
user supplied a gemini api key, asked to wire it into the lane and to report what else is reachable through it.

## findings (verified by probing, not assumed)
- the key authenticates (a bad key returns API_KEY_INVALID; this one returns RESOURCE_EXHAUSTED), and belongs to consumer project_number 624757020337
- every endpoint tested is hard-limited: listModels 429, generateContent (2.5-pro and 2.5-flash) 429 — "Request limit per minute for a region", RATE_LIMIT_EXCEEDED
- a live deliberation attempt with exponential backoff (7 attempts over ~3 minutes) never got through: the shared consumer project is saturated continuously, so backoff rides out transient limits, not a wall
- consequence: the model list for this key could not be enumerated while the quota wall stands

## actions
- stored the key at ~/.config/opencode/.env (chmod 600, outside any git repo); both clients (loop runner + mcp server) load it automatically, shell env still wins
- added exponential backoff with jitter on 429/5xx to both gemini clients, with an explicit "pause the deliberation rather than retry blindly" error — a quota wall now pauses instead of dying
- fixed an esm scope slip (require inside an esm module) in the mcp server; smoke-tested over stdio: initialize, 7 tools, status reports key_present true

## output
recommendation: a personal Google AI Studio key (aistudio.google.com → get api key) on its own project removes the regional rpm wall; enabling billing raises it further. the lane is wired and ready the moment a key with headroom lands. rotate the pasted key — it exists in plaintext in this session's transcript.
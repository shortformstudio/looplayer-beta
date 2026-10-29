# mid-take record abort — recovery path
**timestamp:** 2026-10-09_1730 | **working dir:** /Users/stevenjackson/Documents/DEVELOPMENT/CURRENT/looplayer | **scope:** IN_SCOPE /Users/stevenjackson/Documents/DEVELOPMENT/CURRENT/looplayer
## request
error on mobile while recording: alert popup, first layer, mid-take, non-standard message
## actions
metro logs clean (no js exception; camera boots normally). traced to recordAsync rejection mid-take → catch alert, which also stranded transport in recording via DISARM no-op. added RECORDING_FAILED intent (idle/playing park), abortRecording in provider (timers + stamp reset), wired through camera into both useRecording catches replacing stopAndMeasure+disarm, added console.warn with native reason so next occurrence lands in metro logs. 2 unit tests.
## output
typecheck clean, jest 28/28, web M03 green, metro serving. likely cause family: os interruption/abort of the camera recording (call, notification, background, thermal) — exact reason now self-logging.

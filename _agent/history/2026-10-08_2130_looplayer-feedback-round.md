# looplayer mobile feedback round — 6 threads shipped
**timestamp:** 2026-10-08_2130 | **working dir:** /Users/stevenjackson/Documents/DEVELOPMENT/CURRENT/looplayer | **scope:** IN_SCOPE /Users/stevenjackson/Documents/DEVELOPMENT/CURRENT/looplayer
## request
mobile testing feedback: speakers mistimed after record stop, stale past footage in frame, timelines too tall, no save-to-menu, no recents on open, metronome out of phone speaker
## actions
mapped record-stop/video/timeline/menu/metronome via 3 explore agents + direct reads. edits: loopMachine RECORDING_COMPLETE always START_CLOCK 0 restart-together; VideoStack FADE_MS 200 mount/kickoff fades + fresh clock seek + syncKey re-kickoff; camera takeNonce + stack reveal fade + TopBar save button + handleSaveToMenu; StackedTimeline ROW_H 54→38 + 3-row ScrollView + compact badges; index.tsx recent loops inline; useMetronome monitorOn + headphones/bluetooth/earpiece gate; useRecording native media probe; provider getNextLoopBoundary nowMs. unit test updated. e2e rubric + journey + helpers + moments.json rewritten to auto-commit flow (old specs asserted a retired trim-gate flow + phantom copy). web camera warm-up poll 12→20. commit-wait helpers for slow decode.
## output
typecheck clean, jest 22/22, playwright 22/22 both projects (journey 49s/60s). metro online exp://192.168.1.94:8086 web 200, changes hot-reload to expo go. prior suite state was 8 passed 14 failed, all failures one stale copy assertion.

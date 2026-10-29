# device playback glitch round — session race + seek race
**timestamp:** 2026-10-09_1330 | **working dir:** /Users/stevenjackson/Documents/DEVELOPMENT/CURRENT/looplayer | **scope:** IN_SCOPE /Users/stevenjackson/Documents/DEVELOPMENT/CURRENT/looplayer
## request
first layer not cohesive right after stop; second recording glitched, silent until envelope moved, then glitched without other layers
## actions
confirmed restorePlaybackAudioMode only ran on unmount/exit, never after stop; found per-take latch reset in useAudioSession phase effect flipping the os category under freshly-kicked players (child kickoff effects run before parent mode effect). confirmed expo-video status readyToPlay + statusChange api in node_modules types. edits: continuous play-and-record across takes (latch reset only on idle), kickoff waits for readyToPlay up to 2s with activeRef guard after await. typecheck clean, jest 22/22, web M03-M06 green, metro still serving.
## output
two native-only races fixed by sequencing; device verification pending — web cannot reproduce os category flips or native seek drops.

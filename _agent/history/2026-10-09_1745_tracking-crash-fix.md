# device _tracking crash — RN Animated fade replaced
**timestamp:** 2026-10-09_1745 | **working dir:** /Users/stevenjackson/Documents/DEVELOPMENT/CURRENT/looplayer | **scope:** IN_SCOPE /Users/stevenjackson/Documents/DEVELOPMENT/CURRENT/looplayer
## request
device screenshot: Uncaught (in promise) TypeError Cannot add new property '_tracking' at VideoStack.tsx:202 Animated.timing in kickoff
## actions
replaced RN Animated fade with reanimated shared value + withTiming + Animated.View in VideoLayer (3 call sites). the throw aborted kickoff after play but before epoch/scheduleNext, so the layer never looped; catch masked it partially. reanimated matches the rest of the app and snaps safely under the user's reduced-motion setting.
## output
typecheck clean, jest 28/28, web M03+M06 green, metro serving. remaining: user confirms other 3 logbox logs (Log 3 of 4) — likely cascade siblings.

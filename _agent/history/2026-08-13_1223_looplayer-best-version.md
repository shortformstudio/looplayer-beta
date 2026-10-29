# Locate Best Functional LoopLayer Version

**Timestamp:** 2026-08-13 12:23
**Working dir:** /Users/stevenjackson

## Request
Find the best, most functional version of the LoopLayer app.

## Actions
- Searched filesystem via mdfind and glob for LoopLayer/Layered-Loop-Studio.
- Compared `~/Documents/DEVELOPMENT/LoopLayer` (active) vs `~/Documents/archived versions/Layered-Loop-Studio` (archived).
- Checked git history, commit recency, package sets, and file mtimes in both.

## Output
Best version: `/Users/stevenjackson/Documents/DEVELOPMENT/LoopLayer`
- Git repo on `main`, 11 commits, latest 2026-08-11; uncommitted WIP in mobile app files.
- Monorepo includes mobile (Expo 54), api-server, mockup-sandbox, summit-expo.
- Full mechanics registry (`LOOPLAYER_MECHANICS.md`): trim→master tempo, bracket looping, armed count-in, EditingStudio, undo, web export, 103 passing tests, web E2E smoke pass.
- Archived copy (`Layered-Loop-Studio`) is older (Jul 29), not a git repo, and missing summit-expo.

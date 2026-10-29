# DEVELOPMENT stale purge — old news + sentinels trashed

**timestamp:** 2026-09-02_0510 | **working dir:** /Users/stevenjackson

## request
get rid of all the 'old news' items as well as deleting storage-sentinel and protection-sentinel.

## actions
- old-news batch trashed to ~/.Trash/codehub-deletions_20260902_0505 (verified via Finder):
  LoopLayer, LoopLayer-2, LoopLayer-Origin, LoopLayer-REAL, LoopLayer-Seagate-CreativeSuite, CREATIVE SUITE (2.6G), aesthetic (dev, ungitted), Lantern, ultra, WEB + EXTENSION, TECHNICAL SUITE, SUMMIT PROJECTS, CAPTAINSLOG
- sentinels + all their launchers trashed: CURRENT/storage-sentinel(+.command/.app + '"storage sentinel.command"' + '"Surgical Storage Assistant.command"'), CURRENT/protection-sentinel(+.command/.app), App Launchers storage/protection-sentinel.app (renamed -applauncher to dodge name clash)
- pre-delete checks: storage-sentinel clean + on GitHub; protection-sentinel DIRTY (4+ modified swift files) + NO remote — local-only changes now only live in Trash
- required hidden-quote filename handling: '"storage sentinel.command"' etc are literally quote-quoted names

## output
- DEVELOPMENT: 8.1G → 1.6G; remaining: CURRENT/ + Desktop Apps/ (MediaPreview live inside)
- protected: Desktop Apps stale children (CaptainsLog/DuplicateDesk/DawSum/AppHubProjects) not removed — separate decision; CURRENT/layered-loop-studio-fas + GreenManMacApp symlink kept pending confirmation
- risk flag: empty the Trash only when sure — protection-sentinel's local swift mods have no remote backup

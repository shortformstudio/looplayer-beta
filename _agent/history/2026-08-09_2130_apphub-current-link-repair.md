# App Hub + CURRENT — Full Link Repair to Latest Versions

**Timestamp:** 2026-08-09 21:30–22:10
**Working dir:** `/Users/stevenjackson`

## Request
Find the app hub pathname from memory, repair ALL app links to their latest
versions, make sure they open the apps and function. Use CURRENT folder and
update it as we go. Use opencode history to investigate the latest iterations
of all apps in the app hub.

## Actions

### Investigation
- Located App Hub: `~/Documents/DEVELOPMENT/Desktop Apps/app-hub-swift/AppHub.app`
- Located aggregate launch surface: `~/Documents/DEVELOPMENT/CURRENT/` (Desktop alias `~/Desktop/CURRENT`)
- Registry: `Sources/AppHub/AppRegistry.swift` — 15 apps
- History research + disk inventory (2 parallel agents) mapped newest copy per app; Seagate was unmounted at start, then user mounted the blue disk mid-task — everything cross-checked against live Seagate timestamps.
- Newest copy wins per app: resonance→HD v4 (Jul 29), bookmaker→HD (Jul 29), LoopLayer (Jul 29) + Layered-Loop-Studio-main Seagate (Jul 29 23:07), BattleStation Seagate (Jul 29 13:51), ProtectionSentinel Seagate (Jul 30 19:55), moonpond-python HD (Jul 24), portal-mac-legacy HD (Aug 1).

### CURRENT folder rebuilt (49 symlinks + 23 bundles + 26 launchers)
- Wiped all dead Seagate symlinks from CURRENT (drive was unmounted).
- 26 source-dir symlinks → newest local/Seagate copy; 23 built `.app` bundle symlinks.
- All 27 `.command` launchers regenerated with improved template: `.app` targets open directly; sources auto-detect Node/Python/Swift/Rust/static; missing target prints mount-hint.
- `ALL.command` preserved from backup, lists all launchers.

### Registry fixed (AppRegistry.swift, all 15 apps)
- storage-sentinel: main Seagate + StorageSentinel.app bundle version
- protection-sentinel: v2.0.0 quantum matrix main + Seagate bundle + archive bundle
- bookmaker: main HD + `/Applications/WritingHub.app`
- resonance: main → HD v4.0.0 + `/Applications/Resonance.app`
- layered-loop-studio: main → LoopLayer + Seagate main
- social-dispatcher: main → Seagate SocialDispatcher (v4 swiftui) + archive bundle + electron v2
- garden-sphere: main Seagate + archive bundle
- moonpond-suite: main → HD moonpond-python + installed + Seagate
- hardware-interface: main → Seagate BattleStation + bundle + MoonpondHUD local + installed
- terr: main → archived terrarium_native_app + bundle + terr-web
- mitosis-bento: main Seagate NEW WEB HUB + archive bundle
- app-hub: source + bundle + Seagate mirror
- portal-mac: main → portal-mac-legacy + FAS archive
- watcher: main Seagate + archive bundle
- roundtable-thinktank: main → RoundtableThinktank_DEV + bundle + Seagate
- AppHub.app rebuilt via `build.sh` (6.3s) — new paths verified in binary via `strings`.

### Resonance /Applications update
`/Applications/Resonance.app` (Jul 27) was stale → replaced with
`resonance/native/dist/Resonance.app` (Jul 29, v4 build).

### Desktop SHORTCUTS repaired (5 links)
- Bookmaker.app → `/Applications/WritingHub.app` (was dead `~/development/...`)
- Summit.app → `/Applications/Summit.app` (was dead summit-expo path)
- ProtectionSentinel.app → Seagate `protection sentinel.app` (was Jul 21 archive)
- openchamber.app → Seagate `openchamber.app` (was empty shell bundle)
- Roundtable Thinktank.app → Seagate bundle (was empty shell bundle)

## Output
- Launch test: 23/23 CURRENT bundles open and run (openchamber + Roundtable initially
  dead shells → repointed to real Seagate bundles → both run). All test-launched
  processes quit afterward.
- 26/26 source launcher targets resolve to live directories (0 broken).
- App Hub rebuilt and opens with the corrected registry.

## Advisory (security)
- `~/Documents/DEVELOPMENT/Desktop Apps/portal-mac-legacy/` is world-writable
  (drwxrwxrwx) and holds a `.env` (mode 600) — chmod 755 the directory.
- `~/Library/Application Support/storage-sentinel/anchor-secret.key` — app's own
  credential store, expected; confirm it is not synced anywhere public.
# scope audit — unscoped-launch instances found, guarded, reported

**timestamp:** 2026-10-04 21:00
**working dir:** /Users/stevenjackson/Desktop
**scope:** mixed (deliverables on Desktop by request; guard installed in opencode tools/)

## request
find all instances of the critique-item-2 problem (sessions launched from `~` /
Desktop with no project scope), remediate by implementing the asked-for
directives, compile a report.

## actions
- queried all 843 history files: **211 unscoped** (158 `~`, 53 Desktop root),
  accelerating 25 → 80 → 90/month jul→sep 2026; 128 named the target app anyway;
  75 carry damage mentions (class: find-the-X prologues, stale/wrong paths,
  version ambiguity, ghost-version repairs).
- built `~/.config/opencode/tools/scope-check.sh` (exit 0/1/2 =
  IN_SCOPE/SUGGEST/OUT_OF_SCOPE; markers incl. `.opencode-scope` bless-file).
- added `AGENTS.md §0b` session scope ritual (hard gate) + `**scope:**` line in
  all future history files.
- verified guard live: 7/7 cases pass (`~`, Desktop, /tmp incl. /private/tmp
  resolution edge, looplayer IN via .git, GreenMan2 via app.json, e2e subdir
  SUGGESTs parent).
- wrote `~/Desktop/scope-guard-report.md`, opened it.

## output
- report open on Desktop. residual: marker-less Desktop project folders will trip
  the guard until blessed; offered registry-validator hardening pass as follow-up.
- note: this turn itself ran from Desktop (deliverable surface) — first session
  that would have tripped its own new guard.

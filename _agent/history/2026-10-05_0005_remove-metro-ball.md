# remove metronome animation ball for now

**timestamp:** 2026-10-05 00:05 MDT | **working dir:** /Users/stevenjackson/Documents/DEVELOPMENT/CURRENT/looplayer
**scope:** IN_SCOPE /Users/stevenjackson/Documents/DEVELOPMENT/CURRENT/looplayer

## request
lets remove the metronome animation ball for now

## actions
- found two render sites: components/camera/CameraStage.tsx:62 (metro left rail) and app/(tabs)/camera.tsx:543 (control-row cluster); component source components/Metronome.tsx left untouched
- replaced both `<Metronome>` elements with dated restore comments carrying the exact original props; removed both imports (same restore note)
- npx tsc -p tsconfig.json --noEmit clean; expo web 200 after rebundle
- headed chromium screenshot of camera idle: zero metronome testids in DOM; vision check confirms no ball/dot/sweep under the metro label (only the monitor fader thumb, unrelated)

## output
ball gone from both the metro rail and the control row; metro label + bpm text remain; one-line restore at each site when wanted

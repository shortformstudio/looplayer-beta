import os
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, HRFlowable, PageBreak, KeepTogether
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_JUSTIFY

def create_rubric_pdf(filename):
    doc = SimpleDocTemplate(
        filename,
        pagesize=letter,
        leftMargin=28,
        rightMargin=28,
        topMargin=28,
        bottomMargin=28,
        title="Looplayer User-Moment Rubric",
        author="Looplayer QA",
    )

    # palette — looplayer void + gold + indigo
    BG = colors.HexColor("#0A0D14")
    CARD_BG = colors.HexColor("#111A2E")
    CARD_ALT = colors.HexColor("#161E35")
    BORDER = colors.HexColor("#1E2A4A")
    GOLD = colors.HexColor("#D4A84B")
    GOLD_SOFT = colors.HexColor("#E6C166")
    INDIGO = colors.HexColor("#4A538A")
    CYAN = colors.HexColor("#22D3EE")
    EMERALD = colors.HexColor("#00FF9D")
    TEXT_WHITE = colors.HexColor("#F0F5F0")
    TEXT_MUTED = colors.HexColor("#8AA08A")
    TEXT_DIM = colors.HexColor("#6B7B8A")
    ROSE = colors.HexColor("#FB7185")

    styles = getSampleStyleSheet()

    styles.add(ParagraphStyle(name="RubricTitle", fontName="Helvetica-Bold", fontSize=19, leading=22, textColor=GOLD, alignment=TA_CENTER, spaceAfter=4))
    styles.add(ParagraphStyle(name="RubricSubtitle", fontName="Helvetica", fontSize=8.5, leading=12, textColor=TEXT_MUTED, alignment=TA_CENTER, spaceAfter=2))
    styles.add(ParagraphStyle(name="MetaLine", fontName="Helvetica", fontSize=7, leading=9, textColor=TEXT_DIM, alignment=TA_CENTER, spaceAfter=8))
    styles.add(ParagraphStyle(name="SectionHeader", fontName="Helvetica-Bold", fontSize=11, leading=14, textColor=GOLD, spaceBefore=10, spaceAfter=4, borderPadding=(0,0,4,0)))
    styles.add(ParagraphStyle(name="MomentHeader", fontName="Helvetica-Bold", fontSize=10.5, leading=13, textColor=CYAN, spaceBefore=6, spaceAfter=3))
    styles.add(ParagraphStyle(name="MomentSub", fontName="Helvetica", fontSize=7.5, leading=10, textColor=TEXT_DIM, spaceAfter=4))
    styles.add(ParagraphStyle(name="BodySmall", fontName="Helvetica", fontSize=7.8, leading=11, textColor=TEXT_WHITE, spaceAfter=3))
    styles.add(ParagraphStyle(name="BodyMuted", fontName="Helvetica", fontSize=7.5, leading=10.5, textColor=TEXT_MUTED, spaceAfter=3))
    styles.add(ParagraphStyle(name="CellTitle", fontName="Helvetica-Bold", fontSize=7.2, leading=9, textColor=TEXT_WHITE))
    styles.add(ParagraphStyle(name="CellText", fontName="Helvetica", fontSize=6.8, leading=9, textColor=TEXT_WHITE))
    styles.add(ParagraphStyle(name="CellMuted", fontName="Helvetica", fontSize=6.5, leading=8.5, textColor=TEXT_MUTED))
    styles.add(ParagraphStyle(name="CellMono", fontName="Courier", fontSize=6.3, leading=8, textColor=GOLD_SOFT))
    styles.add(ParagraphStyle(name="LegendText", fontName="Helvetica", fontSize=7, leading=10, textColor=TEXT_MUTED))
    styles.add(ParagraphStyle(name="FooterText", fontName="Helvetica", fontSize=6.5, textColor=TEXT_DIM, alignment=TA_CENTER))
    styles.add(ParagraphStyle(name="TocItem", fontName="Helvetica", fontSize=7.5, leading=11, textColor=TEXT_WHITE, leftIndent=12))
    styles.add(ParagraphStyle(name="Kicker", fontName="Helvetica-Bold", fontSize=7, leading=9, textColor=INDIGO, alignment=TA_CENTER, spaceAfter=6))

    story = []

    def paint_bg(canvas, document):
        canvas.saveState()
        canvas.setFillColor(BG)
        canvas.rect(0,0,document.pagesize[0],document.pagesize[1], fill=True, stroke=False)
        # subtle top gold wash
        canvas.setFillColor(colors.HexColor("#0F1420"))
        canvas.rect(0, document.pagesize[1]-110, document.pagesize[0], 110, fill=True, stroke=False)
        canvas.restoreState()

    def hline():
        return HRFlowable(width="100%", thickness=0.6, color=BORDER, spaceAfter=6, spaceBefore=6)

    # COVER
    story.append(Paragraph("MOONPOND SUITE", ParagraphStyle("Kicker", fontName="Helvetica-Bold", fontSize=7, textColor=EMERALD, alignment=TA_CENTER)))
    story.append(Spacer(1, 18))
    story.append(Paragraph("LOOPLAYER", ParagraphStyle("RubricTitle", fontName="Helvetica-Bold", fontSize=24, textColor=TEXT_WHITE, alignment=TA_CENTER)))
    story.append(Paragraph("USER-MOMENT RUBRIC & PLAYWRIGHT VERIFICATION SCHEMA", ParagraphStyle("RubricSubtitle", fontName="Helvetica-Bold", fontSize=9, textColor=GOLD, alignment=TA_CENTER)))
    story.append(Spacer(1, 6))
    story.append(HRFlowable(width="22%", thickness=1.2, color=GOLD, spaceAfter=10, spaceBefore=0, hAlign="CENTER"))
    story.append(Paragraph("new loop → five-layer stack → finalized compilation → export", ParagraphStyle("MetaLine", fontName="Helvetica", fontSize=7.5, textColor=TEXT_MUTED, alignment=TA_CENTER)))
    story.append(Paragraph("14 moments · every control that must exist · every side-effect that must fire · every assertion playwright must check", ParagraphStyle("MetaLine", fontName="Helvetica", fontSize=6.8, textColor=TEXT_DIM, alignment=TA_CENTER)))
    story.append(Spacer(1, 14))
    # cover stats box
    cover_data = [
        [Paragraph("<b>APP</b>", styles["CellTitle"]), Paragraph("Looplayer (DAW Upgraded) · Expo SDK57 · expo-video / expo-audio", styles["CellText"])],
        [Paragraph("<b>ROUTE</b>", styles["CellTitle"]), Paragraph("/ (Entrance) → /camera (Studio) → ExportPanel / TimelineBrowser / TrimEditor", styles["CellMono"])],
        [Paragraph("<b>MAX LAYERS</b>", styles["CellTitle"]), Paragraph("5 · masterDuration D locked by Layer 1 · beatsPerLoop ∈ {2,4,8,16}", styles["CellText"])],
        [Paragraph("<b>BASE URL</b>", styles["CellTitle"]), Paragraph("http://localhost:8086 · fake camera+mic via --use-fake-device-for-media-stream", styles["CellMono"])],
        [Paragraph("<b>STATE SOURCE</b>", styles["CellTitle"]), Paragraph("lib/loopMachine.ts reducer + LoopStateProvider effects · AsyncStorage keys looplayer_*_v3", styles["CellMono"])],
        [Paragraph("<b>RUN</b>", styles["CellTitle"]), Paragraph("npx playwright test --project=mobile-iPhone14 · workers:1 · workers sequential, phases dependent", styles["CellMono"])],
    ]
    ct = Table(cover_data, colWidths=[95, 425])
    ct.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), CARD_BG),
        ('BOX', (0,0), (-1,-1), 0.7, BORDER),
        ('INNERGRID', (0,0), (-1,-1), 0.4, BORDER),
        ('PADDING', (0,0), (-1,-1), 6),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
        ('ROWBACKGROUNDS', (0,0), (-1,-1), [CARD_BG, CARD_ALT]),
    ]))
    story.append(ct)
    story.append(Spacer(1, 14))
    story.append(Paragraph("This rubric is the contract playwright checks. Every moment lists the exact controls that must render, the phase/transport/storage side-effects that must fire, and the assertions that must pass before the next moment may begin. If any assertion fails, the journey stops.", ParagraphStyle("BodyMuted", fontName="Helvetica", fontSize=7.5, textColor=TEXT_MUTED, alignment=TA_JUSTIFY)))
    story.append(Spacer(1, 8))
    story.append(Paragraph("playwright suite: e2e/looplayer.spec.ts · e2e/helpers.ts · generates trace/screenshot/video on failure · all 14 moments run sequentially in one browser context to preserve AsyncStorage + phase", ParagraphStyle("CellMono", fontName="Courier", fontSize=6.5, textColor=TEXT_DIM, alignment=TA_CENTER)))
    story.append(Spacer(1, 10))
    story.append(HRFlowable(width="100%", thickness=0.6, color=BORDER, spaceAfter=4))
    story.append(Paragraph("Generated 2026-09-26 · Looplayer v1.0.0 · Expo SDK57 · strict no-silent-failure contract", ParagraphStyle("FooterText")))

    # TOC
    story.append(Spacer(1, 6))
    story.append(Paragraph("CONTENTS — 14 MOMENTS", styles["SectionHeader"]))
    toc_items = [
        "M00 Entrance — bootstrap + wordmark + 3 steps",
        "M01 New Loop → Camera — navigation + permission gate",
        "M02 Camera Preview Ready — stage, rails, idle controls",
        "M03 First Recording — free take, timer, waveform",
        "M04 Trim & Grid — TrimEditor, beat options, zoom",
        "M05 Master Confirmation — D locked, BPM, first layer in stack",
        "M06 Arm Next Layer — quantized arm, yellow glow, ring",
        "M07 Second Layer Recording — auto-start at boundary",
        "M08 Bracket Envelope — EnvelopeDock → TimelineBrowser",
        "M09 Second Layer Confirmation — stack 2, sync",
        "M10 Layers 3-5 Repetition — max 5, save affordance",
        "M11 Finalize / Save — persisted session, finalized phase",
        "M12 Stack Management — mute/solo/volume/re-edit/delete",
        "M13 Export — clips, composite, manifest, blob hygiene",
        "Appendix A Mechanic Index · B Playwright Selector Map · C Failure Taxonomy",
    ]
    for i, item in enumerate(toc_items):
        story.append(Paragraph(f"{i:02d} · {item}", styles["TocItem"]))

    # Helper to render a moment
    def moment_block(num, code, title, subtitle, preconditions, controls, side_effects, playwright_asserts, next_gate):
        story.append(Paragraph(f"M{num:02d} — {code}", styles["MomentHeader"]))
        story.append(Paragraph(title, ParagraphStyle("BodySmall", fontName="Helvetica-Bold", fontSize=8.8, textColor=TEXT_WHITE)))
        story.append(Paragraph(subtitle, styles["MomentSub"]))
        story.append(hline())

        # Preconditions
        story.append(Paragraph("PRECONDITIONS — what must be true before this moment can begin", ParagraphStyle("CellTitle", fontName="Helvetica-Bold", fontSize=7, textColor=GOLD)))
        for p in preconditions:
            story.append(Paragraph(f"• {p}", styles["BodyMuted"]))
        story.append(Spacer(1, 4))

        # Two-column table: Controls vs Side-effects
        header = [
            Paragraph("<b>CONTROLS THAT MUST EXIST</b><br/><font color=\"#6B7B8A\">tap targets, sheets, rails, testIDs</font>", styles["CellTitle"]),
            Paragraph("<b>SIDE-EFFECTS THAT MUST FIRE</b><br/><font color=\"#6B7B8A\">phase, transport, storage, clock, haptics</font>", styles["CellTitle"]),
        ]
        rows = []
        max_len = max(len(controls), len(side_effects))
        for i in range(max_len):
            left = controls[i] if i < len(controls) else ""
            right = side_effects[i] if i < len(side_effects) else ""
            # escape bare & and stray < for reportlab html (preserve <b>, <font, <br, <i, <para, <u>)
            def esc(s):
                import re
                s = re.sub(r'&(?!amp;|lt;|gt;|quot;|#)', '&amp;', s)
                s = re.sub(r'<(?!/?(?:b|font|br|i|para|u)\b)', '&lt;', s)
                return s
            rows.append([Paragraph(esc(left), styles["CellText"]) if left else Paragraph("", styles["CellText"]),
                         Paragraph(esc(right), styles["CellText"]) if right else Paragraph("", styles["CellText"])])

        t = Table([header] + rows, colWidths=[260, 260], repeatRows=1)
        t.setStyle(TableStyle([
            ('BACKGROUND', (0,0), (-1,0), CARD_ALT),
            ('TEXTCOLOR', (0,0), (-1,0), TEXT_WHITE),
            ('BOX', (0,0), (-1,-1), 0.6, BORDER),
            ('INNERGRID', (0,0), (-1,-1), 0.4, BORDER),
            ('PADDING', (0,0), (-1,-1), 5),
            ('VALIGN', (0,0), (-1,-1), 'TOP'),
            ('ROWBACKGROUNDS', (0,1), (-1,-1), [CARD_BG, colors.HexColor("#131C33")]),
        ]))
        # wrap in KeepTogether if small
        story.append(t)
        story.append(Spacer(1, 5))

        # Playwright asserts
        story.append(Paragraph("PLAYWRIGHT — assertions that must pass", ParagraphStyle("CellTitle", fontName="Helvetica-Bold", fontSize=7, textColor=CYAN)))
        for a in playwright_asserts:
            story.append(Paragraph(f"▸ <font face=\"Courier\" color=\"#E6C166\">{a[0]}</font> — {a[1]}", styles["CellText"]))
        story.append(Spacer(1, 3))

        # Next gate
        story.append(Paragraph(f"<b>NEXT GATE →</b> {next_gate}", ParagraphStyle("BodySmall", fontName="Helvetica", fontSize=7.5, textColor=EMERALD)))
        story.append(Spacer(1, 2))
        story.append(HRFlowable(width="100%", thickness=0.4, color=colors.HexColor("#1A2442"), spaceAfter=2))

    # MOMENTS
    story.append(Paragraph("USER JOURNEY — MOMENT BY MOMENT", styles["SectionHeader"]))
    story.append(Paragraph("Every moment is a gate. Controls, phase, storage and clock must all be correct before advancing. Playwright asserts the same table.", styles["BodyMuted"]))

    moment_block(0, "ENTRANCE", "App boots on / (EntranceScreen)", "Single-purpose landing: teach the 3 steps, offer new loop vs saved.",
        ["Expo web serves http://localhost:8086 200", "No AsyncStorage session yet or savedSessions[] may exist"],
        [
            "Wordmark <b>LOOPLAYER</b> letterSpacing 8 + gold rule <b>loopPositionLabel</b> mocked",
            "GlowOrbs 3 (gold #D4A84B 440, indigo #4A538A 540, sienna #B85C42 300) drifting via reanimated withRepeat",
            "GlassCard 01 Record / 02 Layer / 03 Export — stepNum mono, stepTitle uppercase",
            "Button <b>new loop</b> testID none, accessibilityLabel \"Create a new loop\" LinearGradient #E6C166→#C99B3E",
            "Button <b>saved</b> accessibilityLabel \"Open saved sessions\" BlurView 28",
            "Cog settings <b>monitor</b> Switch trackColor muted/primary — persists to looplayer_monitor_on",
            "Saved modal: ScrollView sessionsListScroll maxHeight 320, empty state \"no saved sessions yet\"",
        ],
        [
            "phase idle · transport paused · loops [] · masterDuration null · beatsPerLoop 4",
            "AsyncStorage keys looplayer_loops_v3, looplayer_master_duration empty",
            "useReducedMotion gates fade: wordmark 900ms, steps 450 delay 900ms, actions 1100 delay 800ms",
            "leaving.current false, contentOpacity 1, useFocusEffect resets on return",
            "saveCurrentToSessions stashes before clearAll when loops.length>0",
            "monitorOn persisted via LoopPersistenceProvider saveMonitor",
        ],
        [
            ("expect(page).toHaveURL(/\\/$/)", "entrance is /"),
            ("getByText('LOOPLAYER')", "wordmark rendered"),
            ("getByText('new loop')", "primary cta visible"),
            ("getByLabel('Open saved sessions')", "saved entry visible"),
            ("getByLabel('Open settings').click() → Switch", "settings opens, Switch reflects monitorOn"),
        ],
        "Tap new loop → router.push /camera?ratio=9:16 — entrance fades 380ms via withTiming then push"
    )

    moment_block(1, "NEW LOOP → CAMERA", "Navigate to Studio", "Entrance hands off to camera; camera mounts only when needed for battery/indicator.",
        ["M00 new loop tapped, leaving.current true", "No pendingLoop, phase idle or playing"],
        [
            "router.push /camera?ratio=9:16 via navigateToCamera fade 380ms",
            "CameraScreen topBar CameraTopBar with back chevron, layer count loops/maxLoops, BPM box",
            "CameraStage navy #0A0D14 full stage flex row gap 10, sideRails 64",
            "CameraView ratio 16:9 (9:16 mapped to 16:9) onCameraReady sets cameraReady true",
            "Focus tap surface StyleSheet.absoluteFill inside frame — triggers focus ring 88 radius 44",
            "Permission gate: if cameraPermission.granted false → perm.box with Grant Access button bg primary",
        ],
        [
            "phase idle (0 loops) or playing (existing loops) — loopsPlaying computed",
            "showCamera true when isRecording||isArmed||loops==0||isPlaying — else VideoStack behind scrim 0.15",
            "cameraReady ref false→true, applyAudioModeRef called on ready",
            "getNextLoopBoundary null when masterDuration null — arm disabled until M05",
        ],
        [
            ("page.getByLabel('Create a new loop').click()", "navigates to /camera"),
            ("expect(page).toHaveURL(/camera/)", "camera route"),
            ("getByTestId('record-button')", "record button mounted"),
            ("page.locator('[data-role=\"camera-preview\"]')", "camera stage mounted when showCamera"),
        ],
        "Camera preview ready, fake stream attached (chromium fake device), record enabled when canRecord"
    )

    moment_block(2, "CAMERA PREVIEW READY", "Idle studio — first take affordance", "User sees everything needed to start, nothing extra.",
        ["Camera permission granted or web fake stream available", "phase idle, loops 0, masterDuration null"],
        [
            "Left rail: <b>metro</b> label tracking.wide + Metronome beatsPerLoop 4 active loopsPlaying false + BPM text \"—\"",
            "Center: CameraFrame flex1 borderRadius 18 borderColor rgba 0.16 — onLayout sets cameraFrameSize ref",
            "Right rail: <b>monitor</b> label + headset button border primary when on + VerticalFader 160 + volume %",
            "RecordButton idle: outer border foreground 1, inner 48 circle accent #fb7185, disabled opacity 0.3 when !canRecord",
            "Transport: sideCell left MonitorCompact+Metronome when !showCamera, center RecordButton, sideCell right play/stop when loops>0",
            "Bottom card hint \"tap record to begin your first loop\" font thin mutedForeground",
        ],
        [
            "canRecord = loops<5 && !trimming && !browsing && !finalized && !armed — true for first take",
            "useStorageMonitor polling getFreeDiskStorageAsync every 10s, storageLow <10 min",
            "useAudioSession queueAudioMode serializes setAudioModeAsync, audioRecordMode false initially",
            "loopsPlaying false — VideoStack hidden, showStack false",
        ],
        [
            ("getByTestId('record-button') → expect enabled", "idle record enabled on first take"),
            ("getByText('tap record to begin your first loop')", "hint correct"),
            ("getByText('metro') + getByText('monitor')", "rails rendered"),
            ("expect(page.getByTestId('transport-toggle')).toHaveCount(0)", "no play toggle when 0 loops"),
        ],
        "Tap record → M03 handleStartRecording checks permissions, then beginRecording (free take)"
    )

    moment_block(3, "FIRST RECORDING", "Free take — no master yet, timer runs", "Layer 1 records freely; length will define D.",
        ["Camera ready or web videoEl srcObject present", "loops 0, maxLoops 5, phase idle"],
        [
            "Tap <b>record-button</b> isRecording true — outer border recordRed, inner 26 rounded 8, ring pulse withRepeat",
            "Top center timer font mono: loopPositionLabel when masterDuration else formatDuration recordingDuration interval 500ms",
            "Hint \"recording freely — trim to set the master tempo\"",
            "LiveRecordTimeline hidden on first take, VideoStack opacity 0 while isRecording",
            "Web path: WebRecorder.start(videoEl, maxDuration 300) clones video tracks + getUserMedia audio, 8Mbps, level probe 100ms",
            "Native path: cameraRef.recordAsync maxDuration 300 codec hvc1 iOS, queueAudioMode allowsRecording true",
        ],
        [
            "dispatch START_RECORDING → phase recording, recordingDuration 0, clear disarm timer",
            "recordingStartTime = Date.now(), interval 500ms sets recordingDuration",
            "audioRecordMode latch true after first queueAudioMode allowsRecording",
            "ARM blocked while recording — canArm false, canStartRecording false",
        ],
        [
            ("recordButton.click() → getByLabel('Stop recording')", "toggles to stop"),
            ("expect.poll(() => timer.text).not.toBe('00:00')", "timer advances"),
            ("expect(page.getByText(/recording freely/)).toBeVisible()", "hint switched"),
        ],
        "Record at least ~1s, tap stop → stopRecording, WebRecorder.stop or camera.stopRecording"
    )

    moment_block(4, "TRIM & GRID", "TrimEditor sheet — choose D", "First take becomes pendingLoop → trimming. User chooses start/end that will be D.",
        ["phase recording → stopAndMeasure → RECORDING_COMPLETE → phase trimming, pendingLoop {uri,duration,waveform}"],
        [
            "Modal TrimEditor visible animation slide presentation pageSheet, SheetHeader SET LOOP LENGTH subtitle master tempo",
            "VideoView createVideoPlayer uri pendingLoop.uri loop false, waveform WaveformBars 80 points, detectedBpm from analyzeAudio",
            "Handles testID trim-start-handle / trim-end-handle PanResponder, safeDuration guard, clampTrimBounds MIN 250ms",
            "Beat grid BEATS_OPTIONS 2/4/8/16, nearestBeatOption, lockBeatsPerLoop before confirm — gridBeats passed to confirmLoop",
            "Zoom 1/2/4/8 buttons, play/pause preview isPlaying, seekTo + waitFor seeked, videoError overlay",
            "Buttons: Discard → discardPending, Confirm trim-confirm testID → confirmLoop(start,end)",
        ],
        [
            "pendingLoop persisted via savePendingLoop, pendingBracketMs defaultBracketMs",
            "masterDuration still null — BPM null until confirm",
            "confirmLoop validates loopLen>0 finite, sets loops[0], masterDuration = end-start, phase playing",
            "effects SAVE_MASTER + SAVE_LOOPS + SYNC_LOOP + START_CLOCK from 0",
        ],
        [
            ("expect(page.getByText('SET LOOP LENGTH')).toBeVisible()", "sheet opened"),
            ("getByTestId('trim-start-handle').dragTo()", "handles draggable"),
            ("getByTestId('trim-confirm').click()", "confirms — sheet closes"),
        ],
        "Confirm → loops 1, D locked, transport running, VideoStack begins looping first layer"
    )

    moment_block(5, "MASTER CONFIRMATION", "Single layer loop — master tempo locked", "D is now the fixed loop length for all later layers.",
        ["TrimEditor confirmLoop called with valid start/end", "beatsPerLoop locked (2/4/8/16) before confirm"],
        [
            "StackedTimeline not yet — bottom card shows controlRow with MonitorCompact left, RecordButton center, transport-toggle right",
            "Layer count topBar \"1/5\" savedDot primary, BPM box now shows bpm = round(beatsPerLoop*60000/D)",
            "Hint \"1 layer remaining · tap anywhere to record\" or \"4 layers remaining\" — computed maxLoops-loops.length",
            "VideoStack VideoLayer for loop 0: createVideoPlayer loop.videoUri, p.loop false, seek to startTrim, scheduleNext with SEEK_LEAD 150ms, RESYNC_EVERY 30 loops",
            "PendingTrim null, showPending false — VideoStack loops.map rendering",
            "Next layer button arrow-forward \"next layer\" bg primary when loops<max",
        ],
        [
            "masterDuration = D persisted looplayer_master_duration, beatsPerLoop persisted looplayer_beats_per_loop",
            "loops[0] {id uuid, videoUri, duration, startTrim, endTrim, bracketStartMs=startTrim, layerIndex 0, volume1 muted false videoOpacity0.85 fullRecordingUri}",
            "phase playing, transport running, clock epoch Date.now(), tick 100ms modulo D",
            "isGlobalPlaying true — loopsPlaying true → VideoStack isPlaying true",
        ],
        [
            ("expect(page.getByText(/1\\/5/)).toBeVisible()", "layer count 1/5"),
            ("expect.poll(() => bpmVal.text).not.toBe('—')", "BPM computed"),
            ("getByTestId('transport-toggle') → visible", "play/stop appears"),
            ("expect(page.locator('text=next layer')).toBeVisible()", "next layer cta"),
        ],
        "Tap next layer or anywhere when playing → armForNextTake dispatch ARM"
    )

    moment_block(6, "ARM NEXT LAYER", "Quantized arm — waiting for boundary", "Playback never stops; next recording will start exactly at 0ms.",
        ["loops ≥1, masterDuration >0, phase playing, currentCount<5", "loopsPlaying true, clock running"],
        [
            "RecordButton isArmed true — filled yellow circle #a78bfa with arrow-forward, outer border armedYellow 1.5",
            "ArmRing remainingFrac beats cycle, beatsPerLoop prop, ring withRepeat",
            "Armed overlay yellow rgba 0.06 border 2 armedYellow margin 40 radius 8 z19 pointer none",
            "Top center \"ARMED · WAITING...\" tracking 3 armedYellow, hint \"armed — the rest of the loop is lit; recording begins as it closes (tap to cancel)\"",
            "Tap-anywhere capture Pressable z20 onPress handleTapCapture → disarm when armed",
            "Disarm timer 10000ms via SET_DISARM_TIMER, extendDisarmTimer extends to remaining+2000 min 10000",
        ],
        [
            "dispatch ARM → if browsing pendingLoop provisional commit loop before armed, phase armed, haptic warning",
            "if !clockRunning START_CLOCK 0 else keep running — transport running",
            "getNextLoopBoundary computes (currentCycle+1)*loopLen - elapsed for scheduling",
            "useArmedCountIn subscribes to clock, armRemainingFrac, beatFlashKey increments each downbeat, beginRecording at boundary when cameraReady",
        ],
        [
            ("getByLabel('Next layer').click() → getByLabel('Cancel armed recording')", "arms"),
            ("expect(page.getByText('ARMED · WAITING')).toBeVisible()", "armed label"),
            ("expect(page.locator('text=armed —')).toBeVisible()", "hint"),
        ],
        "At next master boundary (polled via clock) → beginRecording auto-starts; or tap cancel → DISARM → playing"
    )

    moment_block(7, "SECOND LAYER RECORDING", "Overdub — playback continues underneath", "New take records while hearing/seeing prior layers in sync.",
        ["phase armed, masterDuration set, cameraReady true or web videoEl srcObject ready"],
        [
            "Same RecordButton now isRecording true — inner rounded 8 red, ring pulse, gold downbeat flash beatFlashKey",
            "Top timer loopPositionLabel recordingMs/masterDuration/beatsPerLoop → \"1 LOOPS + 2 BEATS\" when master",
            "Hint \"recording — tap anywhere to stop and place your loop\" — tap capture active",
            "WebRecorder level probe onLevel pushes to liveLevelsRef every 100ms, LiveRecordTimeline would show levels if mounted",
            "Stop via record button or tap capture → stopRecording → WebRecorder.stop / cameraRef.stopRecording",
        ],
        [
            "START_RECORDING → phase recording, recordingDuration reset 0, clear disarm timer",
            "stopAndMeasure elapsed Date.now - recordingStartTime, STOP_RECORDING durationMs, phase stays recording until RECORDING_COMPLETE",
            "RECORDING_COMPLETE uri duration waveform → pendingLoop, phase browsing, pendingBracketMs defaultBracketMs(duration, D)",
            "If masterDuration && !clockRunning START_CLOCK — keeps clock from restart when already running",
        ],
        [
            ("expect(getByLabel('Stop recording')).toBeVisible({timeout: 3000})", "auto-started recording"),
            ("expect.poll(() => timer).toMatch(/LOOP/)", "position label shows loops+beats"),
        ],
        "Stop → EnvelopeDock collapsed appears, VideoStack still playing underneath (opacity 0 only when isRecording||isArmed hides stack visuals but audio continues)"
    )

    moment_block(8, "BRACKET ENVELOPE", "Choose the phrase — fixed window D over raw take", "Every subsequent layer reuses same D; envelope slides to select best phrase.",
        ["phase browsing, pendingLoop {uri, duration}, masterDuration D, beatsPerLoop 4"],
        [
            "EnvelopeDock auditionActive not browseExpanded — shows Keep / Discard, nudge beats -1/+1 testID envelope-keep / envelope-discard, expand → TimelineBrowser",
            "Collapsed hint \"your take is already in the loop — nudge the envelope, or keep going\"",
            "TimelineBrowser sheet CHOOSE YOUR SECTION subtitle Layer 2 of 5, masterDuration prop, syncWithClock true → preview locks to master clock",
            "Bracket PanResponder: startRatio, zoom 1/2/4/8, nudgeBracket beat grid k·τ clamped [0, duration-D], onBracketChange→setPendingBracket",
            "WaveformBars 80, video preview syncWithClock uses useClockSyncedPreview offset, controls Move bracket one beat earlier/later, browser-confirm testID",
            "Volume fader VerticalFader if editing, onVolumeChange→updateLoopTrack, confirmLabel \"record next loop\" vs \"Save Changes\"",
        ],
        [
            "pendingBracketMs state + ref shared via setPendingBracket clamped max = duration-D",
            "nudgePendingBracket dir -1/1 uses nudgeBracket(cur, dir, {duration, masterDuration, beatsPerLoop}) beat = D/beatsPerLoop",
            "confirmBracket reads pendingBracketMsRef, dispatch CONFIRM_BRACKET bracketStartMs, volume clamped 0-1, creates Loop layerIndex loops.length, start = clampBracketStart, end = start+D",
            "discardPending revokes blob URIs pendingLoop.uri + fullRecordingUri, phase→playing/idle, bracket 0",
        ],
        [
            ("getByTestId('envelope-keep').click() or getByText('Open full envelope editor').click()", "envelope dock visible then expand"),
            ("expect(page.getByText('CHOOSE YOUR SECTION')).toBeVisible()", "browser sheet"),
            ("getByTestId('browser-confirm')", "confirm visible"),
            ("page.getByLabel('Move bracket one beat earlier').click()", "nudge works, clamped"),
        ],
        "Keep → CONFIRM_BRACKET adds loop, phase playing, transport running — no clock restart"
    )

    moment_block(9, "SECOND LAYER CONFIRMATION", "Stack 2 — two phrases in sync", "Master unchanged, second layer joins at chosen phrase.",
        ["Envelope keep or browser confirm with bracketStartMs", "loops 1, pending duration ≥ D"],
        [
            "StackedTimeline now 2 rows rooted loop bottom, layer 1 at 0, layer 2 above — each row swipe to scrub bracket, tap to edit",
            "Row controls: mute layer testID mute? accessibility Mute layer N, solo layer long-press, delete-layer-N testID, bracket scrub PanResponder",
            "VideoStack 2 VideoLayer instances: loop 0 z1, loop 1 z2, each createVideoPlayer, SEEK_LEAD 150ms, scheduleNext epoch re-sync every 30 loops",
            "Opacity effectiveOpacity silenced 0.35 when soloed else videoOpacity 0.85, volume effectiveVolume muted 0 else loop.volume*globalVolume",
            "TopBar layer count \"2/5\", BPM unchanged, transport-toggle still visible, hint \"3 layers remaining\"",
        ],
        [
            "loops 2 each {bracketStartMs, startTrim=bracket, endTrim=bracket+D, layerIndex 0/1}", "masterDuration unchanged persisted",
            "transport running, clock not restarted (if already running no START_CLOCK)", "SAVE_LOOPS + SYNC_LOOP for new loop",
            "pendingLoop null, pendingBracketMs 0 reset",
        ],
        [
            ("expect(page.locator('text=2/5')).toBeVisible()", "stack 2"),
            ("expect(page.getByTestId('delete-layer-2')).toBeVisible()", "delete affordance"),
            ("expect(page.locator('[style*=\"z-index\"]')).toHaveCount(2)", "two video layers"),
        ],
        "Repeat M06-M09 for layers 3-5 until max"
    )

    moment_block(10, "LAYERS 3-5 REPETITION", "Fill to max — same quantized loop", "Reuses identical mechanics; BPM never changes after D.",
        ["loops 2-4, masterDuration locked", "Each cycle arm → record → bracket → confirm"],
        [
            "Next layer button remains \"next layer\" until loops==maxLoops then label switches to \"save\" icon save-outline",
            "Hint updates \"2 layers remaining\" → \"1 layer remaining\" → \"all layers recorded · tap a track to re-trim\"",
            "StackedTimeline rows grow to 5, each row height fixed, layerIndex reassigned on delete via map layerIndex i",
            "Beat grid BEATS_OPTIONS 2/4/8/16 still selectable before confirm only when masterDuration null — after locked no-op",
            "Volume per layer VerticalFader in re-edit, opacity solo dim 0.35",
        ],
        [
            "canArm guard currentCount<5 blocks sixth arm → rejected \"Max 5 layers reached\" toast",
            "Each CONFIRM_BRACKET clamps start Math.max(0, min(bracket, duration-D)), end = start+D, volume clamp 0-1",
            "Loops length 5 → next layer button save affordance, finalizeProject enabled",
        ],
        [
            ("for (let i=3;i<=5;i++) { arm, record 1.5s, confirm bracket 0 }", "repeatable"),
            ("expect(page.getByText('save')).toBeVisible()", "when 5 layers"),
            ("getByLabel('Max 5 layers') not yet", "guard not triggered prematurely"),
        ],
        "At 5 layers, arm blocked; finalize becomes primary"
    )

    moment_block(11, "FINALIZE / SAVE", "Persist project — auto-stored session", "Composition moves to finalized, saved to sessions.",
        ["loops 5 (or 1-5 with at least 1), phase playing or browsing, not finalized"],
        [
            "Button save testID next-layer-btn when loops>=maxLoops → \"save\" bg primary border primary icon save-outline",
            "After finalize tap: button becomes transparent \"saved · auto-stored\" border primary text primary icon checkmark",
            "Hint \"composition saved · tap a track to re-trim\"",
            "SavedSessions modal via saved button on entrance and via saveCurrentToSessions before clearAll — sessionMeta savedAt formatWhen, layerCount, masterDuration formatClock",
        ],
        [
            "dispatch FINALIZE → if browsing pendingLoop provisional commit then phase finalized, transport running, editingLoop null, START_CLOCK 0",
            "If loops 0 && !pending rejected \"Record at least one layer first\" toast",
            "saveCurrentToSessions creates SavedSession {id sessionId, savedAt Date.now, layerCount, masterDuration, loops, beatsPerLoop} prepend to savedSessions persisted looplayer_saved_sessions",
            "Persist saveSessionId, saveBeats, saveLoops, saveMasterDuration",
        ],
        [
            ("getByTestId('next-layer-btn').click() → expect('saved · auto-stored')", "finalize"),
            ("expect.poll(() => localStorage).toContain('looplayer_saved_sessions')", "persisted"),
            ("getByText('FINALIZED') isVisible", "phase tag"),
        ],
        "Project saved; can still re-edit layers in finalized via Tap layer → TimelineBrowser"
    )

    moment_block(12, "STACK MANAGEMENT", "Edit, mute, solo, delete, re-anchor tempo", "Every stack operation is an intent guarded by canEditLoop/canRemoveLoop.",
        ["loops ≥1, phase playing or finalized, not trimming/browsing"],
        [
            "Tap layer row → startEditLoop id → modal RE-EDIT LAYER N subtitle Slide bracket to new section → TimelineBrowser initialBracketStartMs bracketStartMs",
            "Re-edit controls: same bracket pan + VerticalFader volumeProp onVolumeChange→updateLoopTrack, confirm Save Changes testID browser-confirm → CONFIRM_EDIT",
            "Row buttons: Solo layer accessibilityLabel Solo layer N long-press audition, Mute layer N, Delete layer N testID delete-layer-N, volume fader",
            "Trash flow TopBar clearAll → Alert confirm → dispatch CLEAR_ALL revokes blob URIs, STOP_CLOCK, CLEAR_MASTER, phase idle loops []",
            "Delete single layer → REMOVE_LOOP → if deleted layerIndex 0 re-anchor masterDuration nextMaster = updated[0].endTrim-updated[0].startTrim, toast \"Tempo re-anchored\"",
        ],
        [
            "EDIT_LOOP canEditLoop playing||finalized → editingLoop set, else rejected", "CONFIRM_EDIT clamps start max 0 min(editingLoop.duration-D), updates loops map, SAVE_LOOPS",
            "CANCEL_EDIT clears editingLoop", "REMOVE_LOOP revokes videoUri + fullRecordingUri blob, DELETE_SERVER_LOOP stub, SAVE_LOOPS, if 0 loops phase idle master null STOP_CLOCK CLEAR_MASTER",
            "updateLoopTrack bypasses machine, persistLoops debounced 180ms, flushPersist on unmount",
            "toggleGlobalPlayback START/STOP_CLOCK, soloedId state local",
        ],
        [
            ("page.getByLabel('Layer 1 — swipe horizontally').click()", "opens re-edit"),
            ("expect(page.getByText('RE-EDIT LAYER 1')).toBeVisible()", "re-edit sheet"),
            ("getByLabel('Mute layer 1').click() → expect muted", "mute toggle"),
            ("getByTestId('delete-layer-2').click()", "delete gated to playing/finalized"),
        ],
        "Stack edits keep master sync; deleted layer file existence re-checked on next load via filterLiveLoops"
    )

    moment_block(13, "EXPORT", "Materialize phrases — clips + composite + manifest", "Export never silent-fails; blob hygiene enforced.",
        ["loops ≥1, masterDuration D>0 || loops[0].duration, Platform web vs native divergence"],
        [
            "ExportPanel bottom sheet ExportPanel visible header EXPORT CLIPS subtitle each layer loop phrase in order",
            "Composite card web only: VIDEO · ALL LAYERS {loops} composited, Export button accessibility Export video with all layers, compositeRunning Rendering…",
            "Layer rows Layer N window startMs→endMs fileName, tag FULL TAKE when untrimmed, Save/Share button Save testID save per clip",
            "Native hint banner information-circle \"native export copies the full take — trimming needs native module not included in Expo Go. web export trims precisely.\"",
            "Footer buttons Export Project Bundle looplayer_manifest.json dialogTitle Looplayer Project Manifest, Export all layer clips",
            "Empty state no layers yet illustration videocam-outline",
            "Close clears blobs: clipsRef revoke blob: URIs, composite revoke",
        ],
        [
            "exportLoopClip web trimClipOnWeb: hidden video captureStream 60fps, seekTo startMs, playAudibly muted→unmute, poll until video.ended||currentT>=end-30||hardStop playMs+2500, MediaRecorder 8Mbps, resolve blob → URL.createObjectURL → ExportedClip {layerIndex, fileName Layer N.webm, mime, uri blob:, windowMs [start,end], untrimmed false}",
            "copyClipOnNative: FileSystem Directory Looplayer Exports, source.copy dest, untrimmed true, uri file://",
            "exportCompositeOnWeb: AudioContext dest, per layer video + Gain muted?0:volume, canvas COVER-fit layerOpacity 0.28+ i/max*0.48 last 1, draw per frame, seek correction >120ms, wrapped flag after 30 frames → recorder.stop → blob → Looplayer Composition.webm",
            "exportProjectBundle: manifest {app Looplayer version 1.0.0 exportedAt, masterDurationMs, beatsPerLoop, bpm round(beats*60000/D), layers [{id,layerIndex,durationMs,startTrimMs,endTrimMs,bracketStartMs,volume,videoUri}]} → web Blob json manifestUri blob:, native File looplayer_manifest.json",
            "G41/G14 blob hygiene: revoke previous clips blob on sheet reopen/close, revoke pending fullRecordingUri distinct from uri",
        ],
        [
            ("getByTestId('share-outline').click() → expect ExportPanel visible", "open export"),
            ("expect(page.getByText('EXPORT CLIPS')).toBeVisible()", "header"),
            ("Platform.OS==='web' → getByLabel('Export video with all layers').click() → expect blob url", "composite web"),
            ("expect(page.getByText('FULL TAKE')).toHaveCount(native?1:0)", "native flag honesty"),
            ("after close → expect URL.revokeObjectURL called via clip cleanup", "hygiene"),
        ],
        "Journey complete — project is a finalized, mutable, exportable 5-layer composition persisted in AsyncStorage"
    )

    # Appendix A mechanic index
    story.append(Paragraph("APPENDIX A — MECHANIC INDEX", styles["SectionHeader"]))
    story.append(Paragraph("Every mechanic cross-referenced to its source file and line — playwright and reviewer share the same map.", styles["BodyMuted"]))
    mech_data = [
        [Paragraph("<b>Mechanic</b>", styles["CellTitle"]), Paragraph("<b>Source</b>", styles["CellTitle"]), Paragraph("<b>Playwright Selector</b>", styles["CellTitle"])],
        [Paragraph("Record button states", styles["CellText"]), Paragraph("components/RecordButton.tsx:112 testID record-button, isArmed→yellow filled, isRecording→red rounded 8", styles["CellMono"]), Paragraph("getByTestId('record-button')", styles["CellMono"])],
        [Paragraph("Arm / disarm timer", styles["CellText"]), Paragraph("lib/loopMachine.ts:91 canArm, hooks/useArmedCountIn.ts, LoopStateProvider SET_DISARM_TIMER 10000", styles["CellMono"]), Paragraph("getByLabel('ARMED · WAITING')", styles["CellMono"])],
        [Paragraph("Camera stage", styles["CellText"]), Paragraph("components/camera/CameraStage.tsx:1 NAVY_BG #0A0D14, rails 64, frame radius 18", styles["CellMono"]), Paragraph("locator('[data-role=camera-preview]')", styles["CellMono"])],
        [Paragraph("Storage monitor", styles["CellText"]), Paragraph("hooks/useStorageMonitor.ts:4 getFreeDiskStorageAsync poll 10s, BYTES_PER_SEC 550k", styles["CellMono"]), Paragraph("hint no assert, storageLow<10min", styles["CellMono"])],
        [Paragraph("Exit guard", styles["CellText"]), Paragraph("hooks/useExitGuard.ts:8 Alert recording/armed/pending, router.back/replace", styles["CellMono"]), Paragraph("getByLabel('Go back').click()", styles["CellMono"])],
        [Paragraph("TrimEditor", styles["CellText"]), Paragraph("components/TrimEditor.tsx:381 trim-start-handle, 458 trim-confirm, clampTrimBounds MIN250", styles["CellMono"]), Paragraph("getByTestId('trim-confirm')", styles["CellMono"])],
        [Paragraph("TimelineBrowser", styles["CellText"]), Paragraph("components/TimelineBrowser.tsx:527 browser-confirm, nudge beat earlier/later, syncWithClock", styles["CellMono"]), Paragraph("getByTestId('browser-confirm')", styles["CellMono"])],
        [Paragraph("EnvelopeDock", styles["CellText"]), Paragraph("components/EnvelopeDock.tsx:231 expand, 299 discard, 308 keep", styles["CellMono"]), Paragraph("getByTestId('envelope-keep')", styles["CellMono"])],
        [Paragraph("StackedTimeline", styles["CellText"]), Paragraph("components/StackedTimeline.tsx:307 swipe row, 326 delete-layer-N, 254 solo, 283 mute", styles["CellMono"]), Paragraph("getByTestId('delete-layer-2')", styles["CellMono"])],
        [Paragraph("VideoStack seek", styles["CellText"]), Paragraph("components/VideoStack.tsx:20 SEEK_LEAD 150, RESYNC_EVERY 30, createVideoPlayer loop false", styles["CellMono"]), Paragraph("expect 2 VideoView zIndex", styles["CellMono"])],
        [Paragraph("State machine", styles["CellText"]), Paragraph("lib/loopMachine.ts:80 MAX_LOOPS 5, canArm <, ARM provisional commit, id crypto.randomUUID", styles["CellMono"]), Paragraph("rejected toast via lastRejected", styles["CellMono"])],
        [Paragraph("Persistence", styles["CellText"]), Paragraph("context/LoopPersistenceProvider.tsx:5 looplayer_loops_v3, loops_v3, master, beats, pending, sessions, session_id", styles["CellMono"]), Paragraph("poll localStorage looplayer_*", styles["CellMono"])],
        [Paragraph("Export", styles["CellText"]), Paragraph("utils/export-clips.ts:252 Looplayer Composition, 351 Looplayer Exports, loopSync local shim", styles["CellMono"]), Paragraph("getByLabel('Export video with all layers')", styles["CellMono"])],
    ]
    mt = Table(mech_data, colWidths=[110, 240, 170], repeatRows=1)
    mt.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), CARD_ALT),
        ('BOX', (0,0), (-1,-1), 0.6, BORDER),
        ('INNERGRID', (0,0), (-1,-1), 0.4, BORDER),
        ('PADDING', (0,0), (-1,-1), 4),
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [CARD_BG, colors.HexColor("#121C34")]),
    ]))
    story.append(mt)
    story.append(Spacer(1, 6))

    story.append(Paragraph("APPENDIX B — PLAYWRIGHT SELECTOR MAP", styles["SectionHeader"]))
    sel_data = [
        [Paragraph("<b>Control</b>", styles["CellTitle"]), Paragraph("<b>Selector</b>", styles["CellTitle"]), Paragraph("<b>Moment</b>", styles["CellTitle"])],
        [Paragraph("new loop", styles["CellText"]), Paragraph("getByLabel('Create a new loop')", styles["CellMono"]), Paragraph("M01", styles["CellText"])],
        [Paragraph("record / stop / cancel", styles["CellText"]), Paragraph("getByTestId('record-button')", styles["CellMono"]), Paragraph("M03,M06,M07", styles["CellText"])],
        [Paragraph("transport play/stop", styles["CellText"]), Paragraph("getByTestId('transport-toggle')", styles["CellMono"]), Paragraph("M05,M09", styles["CellText"])],
        [Paragraph("next layer / save", styles["CellText"]), Paragraph("getByTestId('next-layer-btn')", styles["CellMono"]), Paragraph("M06,M10,M11", styles["CellText"])],
        [Paragraph("trim confirm", styles["CellText"]), Paragraph("getByTestId('trim-confirm')", styles["CellMono"]), Paragraph("M04", styles["CellText"])],
        [Paragraph("browser confirm", styles["CellText"]), Paragraph("getByTestId('browser-confirm')", styles["CellMono"]), Paragraph("M08", styles["CellText"])],
        [Paragraph("envelope keep/discard", styles["CellText"]), Paragraph("getByTestId('envelope-keep') / discard", styles["CellMono"]), Paragraph("M08", styles["CellText"])],
        [Paragraph("delete layer", styles["CellText"]), Paragraph("getByTestId('delete-layer-N')", styles["CellMono"]), Paragraph("M12", styles["CellText"])],
        [Paragraph("export open", styles["CellText"]), Paragraph("getByLabel('Export project') share-outline", styles["CellMono"]), Paragraph("M13", styles["CellText"])],
        [Paragraph("settings cog", styles["CellText"]), Paragraph("getByLabel('Open settings')", styles["CellMono"]), Paragraph("M00", styles["CellText"])],
        [Paragraph("monitor headset", styles["CellText"]), Paragraph("getByLabel('Monitor device settings')", styles["CellMono"]), Paragraph("M02", styles["CellText"])],
    ]
    st = Table(sel_data, colWidths=[120, 230, 50], repeatRows=1)
    st.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), CARD_ALT),
        ('BOX', (0,0), (-1,-1), 0.6, BORDER),
        ('INNERGRID', (0,0), (-1,-1), 0.4, BORDER),
        ('PADDING', (0,0), (-1,-1), 4),
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [CARD_BG, colors.HexColor("#121C34")]),
    ]))
    story.append(st)
    story.append(Spacer(1, 6))

    story.append(Paragraph("APPENDIX C — FAILURE TAXONOMY", styles["SectionHeader"]))
    story.append(Paragraph("Every failure is a toast via lastRejected / rejected string. Playwright asserts absence of rejected to pass, presence to prove guard.", styles["BodyMuted"]))
    fail_data = [
        [Paragraph("<b>Rejected</b>", styles["CellTitle"]), Paragraph("<b>When</b>", styles["CellTitle"]), Paragraph("<b>Expected handling</b>", styles["CellTitle"])],
        [Paragraph("Max 5 layers reached", styles["CellText"]), Paragraph("ARM when loops 5 or browsing pending would be 6th", styles["CellText"]), Paragraph("toast, no phase change, record disabled", styles["CellText"])],
        [Paragraph("Record a loop first", styles["CellText"]), Paragraph("ARM when masterDuration null", styles["CellText"]), Paragraph("toast, stay idle", styles["CellText"])],
        [Paragraph("Invalid trim bounds", styles["CellText"]), Paragraph("CONFIRM_TRIM end-start ≤0 or NaN", styles["CellText"]), Paragraph("toast, stay trimming", styles["CellText"])],
        [Paragraph("Invalid bracket — take too short", styles["CellText"]), Paragraph("CONFIRM_BRACKET end≤start", styles["CellText"]), Paragraph("toast, stay browsing", styles["CellText"])],
        [Paragraph("Record at least one layer first", styles["CellText"]), Paragraph("FINALIZE with 0 loops", styles["CellText"]), Paragraph("toast, stay playing/browsing", styles["CellText"])],
        [Paragraph("Layer not found", styles["CellText"]), Paragraph("EDIT/REMOVE unknown id", styles["CellText"]), Paragraph("toast", styles["CellText"])],
        [Paragraph("Camera stream not ready", styles["CellText"]), Paragraph("web videoEl srcObject null after poll", styles["CellText"]), Paragraph("Alert Recording Error, disarm", styles["CellText"])],
        [Paragraph("No camera stream", styles["CellText"]), Paragraph("videoEl null", styles["CellText"]), Paragraph("Alert, disarm", styles["CellText"])],
    ]
    ft = Table(fail_data, colWidths=[140, 190, 190], repeatRows=1)
    ft.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), CARD_ALT),
        ('BOX', (0,0), (-1,-1), 0.6, BORDER),
        ('INNERGRID', (0,0), (-1,-1), 0.4, BORDER),
        ('PADDING', (0,0), (-1,-1), 4),
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [CARD_BG, colors.HexColor("#121C34")]),
    ]))
    story.append(ft)

    story.append(Spacer(1, 14))
    story.append(hline())
    story.append(Paragraph("This rubric is executable. Run <font face=\"Courier\" color=\"#E6C166\">npx playwright test</font> against http://localhost:8086. Every moment's Controls and Side-effects become expect() calls in e2e/looplayer.spec.ts. Keep this PDF beside the trace viewer.", ParagraphStyle("BodyMuted", fontName="Helvetica", fontSize=7.2, textColor=TEXT_MUTED, alignment=TA_CENTER)))
    story.append(Paragraph("looplayer · 14 moments · 5 layers · 1 master clock · zero silent failures", ParagraphStyle("FooterText", fontName="Helvetica", fontSize=7, textColor=GOLD)))

    doc.build(story, onFirstPage=paint_bg, onLaterPages=paint_bg)
    print(f"Rubric PDF generated at {filename}")

if __name__ == "__main__":
    out_path = os.path.join(os.path.dirname(__file__), "Looplayer_Rubric.pdf")
    create_rubric_pdf(out_path)

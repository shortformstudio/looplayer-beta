import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { CameraView } from "expo-camera";

import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import * as Haptics from "expo-haptics";

import { useLoops } from "@/context/LoopContext";
import { useColors } from "@/hooks/useColors";
import { font, tracking } from "@/constants/typography";
import VideoStack from "@/components/VideoStack";
import Transport from "@/components/Transport";
import TrimEditor from "@/components/TrimEditor";
import TimelineBrowser from "@/components/TimelineBrowser";
import StackedTimeline from "@/components/StackedTimeline";
// metronome ball removed 2026-10-05 — restore: re-add `import Metronome from "@/components/Metronome";`
import EnvelopeDock from "@/components/EnvelopeDock";
import LoopEnvelope from "@/components/LoopEnvelope";
import SlotsSheet from "@/components/SlotsSheet";
import SaveSheet from "@/components/SaveSheet";
import BeatsSheet from "@/components/BeatsSheet";
import GhostEnvelope from "@/components/GhostEnvelope";
import WaterBackground from "@/components/WaterBackground";
import MonitorCompact from "@/components/MonitorCompact";
import MonitorSheet, { type MonitorRoute } from "@/components/MonitorSheet";
import ExportPanel from "@/components/studio/ExportPanel";
import ToastHUD from "@/components/ToastHUD";

import { useAudioSession } from "@/hooks/useAudioSession";
import { useCameraStage } from "@/hooks/useCameraStage";
import { useRecording } from "@/hooks/useRecording";
import { useArmedCountIn } from "@/hooks/useArmedCountIn";
import { useMetronome } from "@/hooks/useMetronome";
import { useStorageMonitor } from "@/hooks/useStorageMonitor";
import { useExitGuard } from "@/hooks/useExitGuard";
import { CameraTopBar } from "@/components/camera/TopBar";
import { CameraStage } from "@/components/camera/CameraStage";
import { formatDuration } from "@/lib/loopModel";

const NAVY_BG = "#040a14";

const BEATS_OPTIONS = [2, 4, 8, 16] as const;

function SheetHeader({
  title,
  subtitle,
  onClose,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
}) {
  const colors = useColors();
  return (
    <View style={[shH.row, { borderBottomColor: colors.border }]}>
      <TouchableOpacity onPress={onClose} style={shH.close}>
        <Ionicons name="close" size={22} color={colors.foreground} />
      </TouchableOpacity>
      <View style={shH.center}>
        <Text style={[shH.title, { fontFamily: font.thin, color: colors.foreground, letterSpacing: tracking.wide }]}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[shH.sub, { fontFamily: font.thin, color: colors.mutedForeground }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={{ width: 40 }} />
    </View>
  );
}
const shH = StyleSheet.create({
  row: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  close: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  center: { flex: 1, alignItems: "center", gap: 2 },
  title: { fontSize: 13 },
  sub: { fontSize: 12 },
});

type RatioKind = "1:1" | "4:5" | "9:16";

export default function CameraScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const { ratio: paramRatio } = useLocalSearchParams<{ ratio?: RatioKind }>();
  if (__DEV__) console.log("[camera] CameraScreen render — phase booting");

  const {
    loops, phase, pendingLoop, recordingDuration,
    isGlobalPlaying, masterDuration, isMasterLocked, lockMasterDuration, editingLoop, soloedId,
    monitorOn, setMonitorOn, metronomeOn, setMetronomeOn,
    startRecording, stampCaptureStart, stopAndMeasure, abortRecording, onRecordingCompleteWithRaw,
    confirmLoop, confirmBracket, resizeBracket,
    discardPending, removeLoop, toggleGlobalPlayback,
    clearAll, maxLoops, startEditLoop, confirmEditBracket,
    cancelEditLoop, armRecording, disarmRecording,
    finalizeProject, saveCurrentToSessions, updateLoopTrack,
    moveLoop, duplicateLoop,
    setSoloedId, beatsPerLoop, lockBeatsPerLoop, setBeatsPerLoop,
    subscribePlayback, getPlaybackPosition, getTimeline, epochVersion,
    pendingBracketMs, setPendingBracket,
    lastRejected, clearRejected, restorePlaybackAudioMode,
    extendDisarmTimer,
  } = useLoops();

  // ── Audio session ─────────────────────────────────────────────────────
  const {
    audioRecordMode,
    queueAudioMode,
    applyAudioModeRef,
    monitorVolume,
    monitorRoute,
    setMonitorRoutePersist,
    setMonitorVolumePersist,
  } = useAudioSession({ monitorOn, restorePlaybackAudioMode, phase });

  // ── Camera stage ──────────────────────────────────────────────────────
  const {
    cameraRef,
    cameraPermission,
    requestCameraPermission,
    micPermission,
    requestMicPermission,
    facing,
    setFacing,
    cameraReady,
    cameraFrameSize,
    focusPoint,
    focusAnimStyle,
    triggerFocusIndicator,
    cameraRatio,
  } = useCameraStage({ paramRatio });

  // ── Capture mode ───────────────────────────────────────────────────────
  // This branch is audio-only: layers are captured as pure audio at the
  // capture profile's high fidelity (48 kHz, speech DSP off), with no camera
  // in the signal path. The take is the performance — no video artifact to
  // post-edit around. Flip to false to restore camera-coupled video takes.
  const [audioOnly] = useState(true);

  // ── Recording ─────────────────────────────────────────────────────────
  const {
    recordingActive,
    stopFlag,
    webRecorderRef,
    audioRecorderRef,
    beginRecording,
    stopRecording,
  } = useRecording({
    startRecording,
    stampCaptureStart,
    stopAndMeasure,
    abortRecording,
    onRecordingCompleteWithRaw,
    disarmRecording,
    cameraRef,
    cameraReady,
    audioRecordMode,
    queueAudioMode,
    monitorRoute,
    audioOnly,
  });

  // ── Phase flags ───────────────────────────────────────────────────────
  const isRecording = phase === "recording";
  const isArmed = phase === "armed";
  const isTrimming = phase === "trimming";
  const isBrowsing = phase === "browsing";
  const isFinalized = phase === "finalized";
  const isPlaying = phase === "playing";

  // ── Armed count-in & beat pulse ───────────────────────────────────────
  const { armRemainingFrac, beatFlashKey } = useArmedCountIn({
    isArmed,
    isRecording,
    masterDuration,
    beatsPerLoop,
    getPlaybackPosition,
    subscribePlayback,
    beginRecording,
    cameraReady,
    reducedMotion,
    extendDisarmTimer,
  });

  // Metronome (deliberation 14) — audible click during the count-in and
  // while recording, monitor-only routing. Device-global (deliberation 17).
  useMetronome({
    active: metronomeOn && (isArmed || isRecording),
    masterDuration,
    beatsPerLoop,
    getPlaybackPosition,
    subscribePlayback,
    getTimeline,
    epochVersion,
    monitorOn,
    monitorRoute,
  });

  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const [showExport, setShowExport] = useState(false);
  const [showSlots, setShowSlots] = useState(false);
  const [showBeats, setShowBeats] = useState(false);
  const [monitorSheetOpen, setMonitorSheetOpen] = useState(false);
  const [browseExpanded, setBrowseExpanded] = useState(false);

  // ── Live envelope — opens on the newest loop the moment a take lands ────
  const [envelopeLoopId, setEnvelopeLoopId] = useState<string | null>(null);
  // Take nonce — bumped every time a take lands so the whole VideoStack
  // re-kickoffs together from the restarted master epoch (restart-together).
  const [takeNonce, setTakeNonce] = useState(0);
  const prevLoopsLen = useRef(0);
  useEffect(() => {
    if (loops.length > prevLoopsLen.current && loops.length > 0) {
      setEnvelopeLoopId(loops[loops.length - 1].id);
      setTakeNonce((n) => n + 1);
    }
    prevLoopsLen.current = loops.length;
  }, [loops]);
  const envelopeLoop = envelopeLoopId ? loops.find((l) => l.id === envelopeLoopId) ?? null : null;

  // BPM is derived from the master loop — strictly read-only.
  const bpm = masterDuration
    ? Math.round((beatsPerLoop * 60_000) / masterDuration)
    : null;

  const { storageLow, storageText } = useStorageMonitor();

  // Unmount cleanup — stop any active recording.
  useEffect(() => {
    return () => {
      if (recordingActive.current) {
        if (Platform.OS === "web") {
          // Dispose whichever web recorder is live.
          webRecorderRef.current?.dispose();
          webRecorderRef.current = null;
          audioRecorderRef.current?.dispose();
          audioRecorderRef.current = null;
        } else {
          Promise.resolve(cameraRef.current?.stopRecording()).catch(() => {});
        }
        stopAndMeasure();
        recordingActive.current = false;
        disarmRecording();
      }
    };
  }, [stopAndMeasure, disarmRecording]);

  const handleExit = useExitGuard({
    phase,
    pendingLoop,
    disarmRecording,
    discardPending,
    confirmBracket,
    restorePlaybackAudioMode,
    stopRecording,
    stopFlag,
  });

  // Arm the next take — quantized overdub. Closing the envelope first keeps
  // the transport area clean while the take is being cut.
  const armForNextTake = useCallback(() => {
    setEnvelopeLoopId(null);
    if (!armRecording()) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  }, [armRecording]);

  const handleStartRecording = async () => {
    if (phase === "armed") return;
    // Permission auto-resume (G04): after granting, continue into arming/recording.
    // Audio-only takes never touch the camera, so the camera gate is skipped.
    if (!audioOnly && !cameraPermission?.granted) {
      const result = await requestCameraPermission();
      if (!result.granted) return;
    }
    if (Platform.OS !== "web" && !micPermission?.granted) {
      const result = await requestMicPermission();
      // Mic denial is silent video — show banner, don't block. (G05)
      if (!result.granted) {
        // Continue anyway — silent video is better than dead-end.
      }
    }
    if (loops.length >= maxLoops) { Alert.alert("Max Loops", `Up to ${maxLoops} layers.`); return; }

    // If master tempo is set, arm and count-in to the next loop boundary —
    // playback keeps running the whole time (quantized overdub).
    if (masterDuration) {
      armForNextTake();
    } else {
      await beginRecording();
    }
  };

  const handleRecordPress = async () => {
    if (phase === "recording") {
      stopFlag.current = true;
      stopRecording();
    } else if (phase === "armed") {
      disarmRecording();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } else {
      await handleStartRecording();
    }
  };

  const handleConfirmLoop = useCallback(
    (start: number, end: number, gridBeats: number | null) => {
      // Lock the beat grid before the master tempo is set — once D exists
      // the lock is a no-op and the BPM is fixed for the project.
      if (gridBeats && (BEATS_OPTIONS as readonly number[]).includes(gridBeats)) {
        lockBeatsPerLoop(gridBeats as (typeof BEATS_OPTIONS)[number]);
      }
      confirmLoop(start, end);
    },
    [confirmLoop, lockBeatsPerLoop]
  );

  const handleBrowserConfirm = useCallback(
    (ms: number) => {
      confirmBracket(ms);
    },
    [confirmBracket]
  );

  const loopsPlaying = isRecording || isArmed || isBrowsing || isTrimming
    ? true
    : isGlobalPlaying && (isPlaying || isFinalized);

  // Stack reveal fade — committed layers fade out under the live stage
  // while armed/recording and fade back in on stop, so each successive
  // clip lands with a quick crossfade instead of a hard pop.
  const stackOpacity = useSharedValue(1);
  useEffect(() => {
    // While the envelope is open the ear is working — the stack falls
    // back to a dim motion bed instead of competing with the bracket.
    const target = isRecording || isArmed ? 0 : envelopeLoopId ? 0.35 : 1;
    stackOpacity.value = withTiming(target, { duration: 200 });
  }, [isRecording, isArmed, envelopeLoopId, stackOpacity]);
  const stackStyle = useAnimatedStyle(() => ({ opacity: stackOpacity.value }));

  // Save + exit — stash the composition into saved sessions and return to
  // the main menu, where recent loops surface on open.
  const [saveSheetOpen, setSaveSheetOpen] = useState(false);
  const handleSaveToMenu = useCallback(() => {
    setSaveSheetOpen(true);
  }, []);
  const handleSheetSave = useCallback((name: string) => {
    saveCurrentToSessions(name);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setSaveSheetOpen(false);
  }, [saveCurrentToSessions]);
  const handleSheetSaveExit = useCallback((name: string) => {
    saveCurrentToSessions(name);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setSaveSheetOpen(false);
    router.replace("/");
  }, [saveCurrentToSessions]);
  const handleSheetFinalize = useCallback((name: string) => {
    saveCurrentToSessions(name);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    finalizeProject();
    // FINALIZE restarts the clock from 0 — re-anchor the stack.
    setTakeNonce((n) => n + 1);
    setSaveSheetOpen(false);
  }, [saveCurrentToSessions, finalizeProject]);

  // Trim — (re)open the time envelope on the newest loop for precise edits.
  const handleTrimPress = useCallback(() => {
    if (loops.length === 0) return;
    const newestId = loops[loops.length - 1].id;
    Haptics.selectionAsync().catch(() => {});
    setEnvelopeLoopId((prev) => (prev === newestId ? null : newestId));
  }, [loops]);

  const showCamera = isRecording || isArmed || loops.length === 0 || isPlaying;
  const showStack = loops.length > 0;
  const canRecord = loops.length < maxLoops && !isTrimming && !isBrowsing && !isFinalized && !isArmed;
  // Save + trim surface whenever a project exists outside record/arm/trim flows.
  const showSave = loops.length > 0 && !isRecording && !isArmed && !isTrimming && !isBrowsing;
  const showTrim = showSave;

  useEffect(() => {
    if (!showCamera) cameraReady.current = false;
  }, [showCamera]);

  // Collapse the expanded envelope editor whenever the browsing phase ends.
  useEffect(() => {
    if (!isBrowsing) setBrowseExpanded(false);
  }, [isBrowsing]);

  // Tap capture is reserved for recording stop + armed cancel only — the
  // video stays clean during playback; record/play live in the card below.
  const tapLayerActive = isRecording || isArmed;

  const handleTapCapture = () => {
    // One gesture per phase: playing→arm · armed→cancel · recording→stop ·
    // browsing→keep the take and arm the next layer.
    if (phase === "playing" && loops.length >= maxLoops) return;
    if (phase === "browsing") {
      handleBrowserConfirm(pendingBracketMs);
      return;
    }
    handleRecordPress();
  };

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;
  const { width: screenW, height: screenH } = useWindowDimensions();
  // The camera frame is a rectangle whose TOP reaches just below the title.
  // Its BOTTOM stays where the original square's bottom sat — the space
  // underneath belongs to the layered timelines.
  const stageW = screenW - 24 - 128 - 20;
  const stageH = screenH - (topPad + 56) - (bottomPad + 204);
  const frameBottomMargin = Math.max(0, (stageH - stageW) / 2);

  if (!cameraPermission) {
    return (
      <View style={[perm.box, { backgroundColor: colors.background }]}>
        <Text style={[perm.text, { fontFamily: font.thin, color: colors.foreground }]}>
          Checking permissions...
        </Text>
      </View>
    );
  }
  if (!cameraPermission.granted) {
    return (
      <View style={[perm.box, { backgroundColor: colors.background, paddingTop: topPad + 16 }]}>
        <Ionicons name="camera-outline" size={44} color={colors.mutedForeground} />
        <Text style={[perm.title, { fontFamily: font.thin, color: colors.foreground, letterSpacing: tracking.wide }]}>
          camera access needed
        </Text>
        <Text style={[perm.body, { fontFamily: font.thin, color: colors.mutedForeground }]}>
          Looplayer needs camera and microphone access to record your loops.
        </Text>
        <TouchableOpacity
          style={[perm.btn, { backgroundColor: colors.primary }]}
          accessibilityRole="button"
          onPress={async () => { await requestCameraPermission(); await requestMicPermission(); }}
        >
          <Text style={[perm.btnTxt, { fontFamily: font.thin, color: colors.primaryForeground }]}>
            grant access
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />

      {/* Painted water under glass — the breathing stream bed behind
          everything; the camera stage and cards are glass over it. */}
      <WaterBackground />

      {/* Video stack (z:2) — audio keeps playing while armed/recording, but
          the visuals drop away: the frame stays the dark camera stage. */}
      {showStack && (
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { zIndex: 2 },
            stackStyle,
          ]}
        >
          <VideoStack
            loops={loops}
            isPlaying={loopsPlaying}
            volume={monitorVolume}
            soloedId={soloedId}
            pendingUri={pendingLoop?.uri ?? null}
            pendingTrim={pendingLoop && masterDuration ? [0, Math.min(pendingLoop.duration, masterDuration)] : null}
            masterPositionMs={getPlaybackPosition() ?? undefined}
            masterDuration={masterDuration}
            syncKey={takeNonce}
          />
        </Animated.View>
      )}

      {/* Scrim (z:3) — pond glass over playback: the takes stay visible
          but never compete with the controls; deeper while the envelope
          is open and the ear is working. */}
      {showStack && !isRecording && !isArmed && (
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: envelopeLoop
                ? "rgba(4,10,22,0.5)"
                : "rgba(4,10,22,0.32)",
              zIndex: 3,
            },
          ]}
          pointerEvents="none"
        />
      )}

      <CameraStage
        showCamera={showCamera}
        topPad={topPad}
        bottomPad={bottomPad}
        frameBottomMargin={frameBottomMargin}
        cameraRef={cameraRef}
        cameraReady={cameraReady}
        applyAudioModeRef={applyAudioModeRef}
        disarmRecording={disarmRecording}
        facing={facing}
        cameraRatio={cameraRatio}
        cameraFrameSize={cameraFrameSize}
        focusPoint={focusPoint}
        focusAnimStyle={focusAnimStyle}
        triggerFocusIndicator={triggerFocusIndicator}
        monitorOn={monitorOn}
        monitorRoute={monitorRoute}
        monitorVolume={monitorVolume}
        setMonitorSheetOpen={setMonitorSheetOpen}
        setMonitorOn={setMonitorOn}
        setMonitorVolumePersist={setMonitorVolumePersist}
        isRecording={isRecording}
        isArmed={isArmed}
        loopsPlaying={loopsPlaying}
        beatsPerLoop={beatsPerLoop}
        masterDuration={masterDuration}
        bpm={bpm}
        metronomeOn={metronomeOn}
        onToggleMetronome={() => setMetronomeOn(!metronomeOn)}
      />
      {/* Armed overlay — yellow glow */}
      {isArmed && masterDuration && (
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              zIndex: 19,
              backgroundColor: "rgba(226, 198, 68, 0.06)",
              borderWidth: 2,
              borderColor: colors.armedYellow,
              margin: 40,
              borderRadius: 8,
            },
          ]}
          pointerEvents="none"
        />
      )}

      {/* Tap-anywhere capture layer (z:20) — one gesture per phase */}
      {tapLayerActive && (
        <Pressable
          style={[StyleSheet.absoluteFill, { zIndex: 20 }]}
          onPress={handleTapCapture}
          accessibilityRole="button"
          accessibilityLabel={
            isBrowsing ? "Keep take and arm recording"
              : isArmed ? "Cancel recording"
                : isRecording ? "Stop recording"
                  : "Start recording"
          }
        />
      )}

      <CameraTopBar
        topPad={topPad}
        loopsLength={loops.length}
        maxLoops={maxLoops}
        masterDuration={masterDuration}
        beatsPerLoop={beatsPerLoop}
        phase={phase}
        recordingDuration={recordingDuration}
        isFinalized={isFinalized}
        clearAll={clearAll}
        setShowExport={setShowExport}
        setShowSlots={setShowSlots}
        setShowBeats={setShowBeats}
        setFacing={setFacing}
        handleExit={handleExit}
        bpm={bpm}
        showSave={showSave}
        onSave={handleSaveToMenu}
      />

      {/* BOTTOM CARD (z:22) — the single vertical column */}
      <View
        style={[
          styles.card,
          {
            backgroundColor: "rgba(4,10,20,0.9)",
            paddingBottom: bottomPad + 16,
            borderTopColor: colors.border,
            zIndex: 22,
          },
        ]}
      >
        {/* Top-edge inner highlight — the glass sandwich's lit rim */}
        <View style={styles.glassHighlight} pointerEvents="none" />
        <View style={[styles.handle, { backgroundColor: colors.muted }]} />

        {/* Stacked tracks — root loop anchored at the bottom */}
        {loops.length > 0 && !isTrimming && !isBrowsing && (
          <StackedTimeline
            loops={loops}
            masterDuration={masterDuration}
            beatsPerLoop={beatsPerLoop}
            soloedId={soloedId}
            onEditLoop={(id) => { setShowExport(false); startEditLoop(id); }}
            onToggleMute={(id) => {
              const loop = loops.find(l => l.id === id);
              if (loop) updateLoopTrack(id, { muted: !loop.muted });
            }}
            onToggleSolo={(id) => setSoloedId(soloedId === id ? null : id)}
            onRemoveLoop={isFinalized ? () => {} : removeLoop}
            onBracketChange={(id, bracketStartMs) => {
              const md = masterDuration ?? 0;
              updateLoopTrack(id, {
                bracketStartMs,
                startTrim: bracketStartMs,
                endTrim: bracketStartMs + md,
              });
            }}
            onAuditionSolo={(id) => setSoloedId(id)}
          />
        )}

        {/* Ghost envelope — the first-take invitation (deliberation 18): the
            loop's visual language, rendered before any sound exists. */}
        {loops.length === 0 && !isRecording && !isArmed && (
          <GhostEnvelope />
        )}

        {/* Envelope dock — provisional commit surface during browsing */}
        {isBrowsing && pendingLoop && masterDuration !== null && (
          <EnvelopeDock
            onExpand={() => setBrowseExpanded(true)}
            auditionActive={!browseExpanded}
            onKeep={() => handleBrowserConfirm(pendingBracketMs)}
          />
        )}

        {/* Inline loop envelope — full waveform + draggable bracket, live
            while the loop plays. Root layer retimes the project length. */}
        {envelopeLoop && !isRecording && !isArmed && !isTrimming && (
          <LoopEnvelope
            loop={envelopeLoop}
            masterDuration={masterDuration}
            lockedLength={envelopeLoop.layerIndex !== 0 || isMasterLocked}
            beatsPerLoop={beatsPerLoop}
            onBracketChange={(s, e) => {
              if (envelopeLoop.layerIndex === 0) {
                resizeBracket(envelopeLoop.id, s, e);
              } else {
                updateLoopTrack(envelopeLoop.id, {
                  bracketStartMs: s,
                  startTrim: s,
                  endTrim: e,
                });
              }
            }}
            onFxChange={(fx) => updateLoopTrack(envelopeLoop.id, { fx })}
            onDone={() => {
              lockMasterDuration();
              setEnvelopeLoopId(null);
            }}
            getPlaybackPosition={getPlaybackPosition}
            manageable={isPlaying || isFinalized}
            onMoveUp={() => moveLoop(envelopeLoop.id, -1)}
            onMoveDown={() => moveLoop(envelopeLoop.id, 1)}
            onDuplicate={() => duplicateLoop(envelopeLoop.id)}
          />
        )}

        {/* Status + count-in — displays ABOVE the record button */}
        <View style={styles.statusBlock}>
          <Text
            testID="status-line"
            style={[styles.statusLine, { fontFamily: font.thin, color: colors.mutedForeground }]}
          >
            {isRecording && `recording ${formatDuration(recordingDuration)} — tap stop to drop the loop`}
            {isArmed && `recording starts in ${Math.max(1, Math.ceil(armRemainingFrac * beatsPerLoop))} beat${Math.ceil(armRemainingFrac * beatsPerLoop) === 1 ? "" : "s"} — tap to cancel`}
            {!isRecording && !isArmed && loops.length === 0 && "tap record to begin your first loop"}
            {!isRecording && !isArmed && envelopeLoop && (envelopeLoop.layerIndex === 0
              ? (isMasterLocked
                  ? "master locked · drag to place window"
                  : "drag handles or pinch for loop length · drag body to place · tap checkmark to lock")
              : "your take is in the loop — drag the envelope to place it")}
            {!isRecording && !isArmed && !envelopeLoop && isFinalized && "composition saved · tap a track to re-trim"}
            {!isRecording && !isArmed && !envelopeLoop && !isFinalized && loops.length > 0
              && `${loops.length}/${maxLoops} layers · ${bpm ?? "—"} bpm · record for layer ${loops.length + 1}`}
          </Text>
        </View>

        {/* Utility row just above transport: monitor left, trim right */}
        <View style={styles.utilRow}>
          <View style={[styles.sideCell, styles.cellLeft]}>
            {!showCamera && loops.length > 0 && (
              <View style={styles.leftCluster}>
                <MonitorCompact
                  monitorOn={monitorOn}
                  route={monitorRoute}
                  onToggle={() => setMonitorOn(!monitorOn)}
                  onOpenSettings={() => setMonitorSheetOpen(true)}
                />
                {/* metronome ball removed 2026-10-05 — restore: <Metronome beatsPerLoop={beatsPerLoop} active={loopsPlaying} prominent={isRecording} /> */}
              </View>
            )}
          </View>
          <View style={styles.sideCell} />
          <View style={[styles.sideCell, styles.cellRight]}>
            {showTrim && (
              <TouchableOpacity
                testID="trim-btn"
                onPress={handleTrimPress}
                style={[styles.iconBtn, { borderColor: colors.border }]}
                accessibilityRole="button"
                accessibilityLabel="Open trim envelope"
              >
                <Ionicons name="cut-outline" size={18} color={colors.foreground} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Transport — one intelligent workflow in glass: the primary orb
            morphs begin → stop → record → cancel → play, with the armed
            countdown living inside it. Save rides at the right end. */}
        <View style={styles.controlRow}>
          <Transport
            isRecording={isRecording}
            isArmed={isArmed}
            isFinalized={isFinalized}
            isGlobalPlaying={isGlobalPlaying}
            loopsLength={loops.length}
            maxLoops={maxLoops}
            armRemainingFrac={armRemainingFrac}
            beatsPerLoop={beatsPerLoop}
            beatFlashKey={beatFlashKey}
            disabled={!canRecord && !isRecording && !isArmed && !isFinalized}
            onPrimary={handleRecordPress}
            onTogglePlayback={toggleGlobalPlayback}
          />

          <View style={styles.deckSpacer} />

          <View style={[styles.sideCell, styles.cellRight]}>
            {showSave && (
              <TouchableOpacity
                testID="save-menu-btn"
                onPress={handleSaveToMenu}
                style={[styles.iconBtn, { borderColor: colors.border }]}
                accessibilityRole="button"
                accessibilityLabel="Save project"
              >
                <Ionicons name="save-outline" size={18} color={colors.foreground} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Next layer — below the core controls. Arms the next take while
            layers remain; saves the composition once the stack is full. */}
        {!isTrimming && !isBrowsing && !isArmed && !isRecording && loops.length > 0 && (
          <TouchableOpacity
            testID="next-layer-btn"
            onPress={() => {
              if (isFinalized) return;
              if (loops.length >= maxLoops) {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                finalizeProject();
                // FINALIZE restarts the clock from 0 — re-anchor the stack.
                setTakeNonce((n) => n + 1);
              } else {
                armForNextTake();
              }
            }}
            style={[
              styles.saveBtn,
              {
                backgroundColor: isFinalized ? "transparent" : colors.primary,
                borderColor: colors.primary,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel={loops.length >= maxLoops ? "Save project" : "Next layer"}
          >
            <Ionicons
              name={
                isFinalized
                  ? "checkmark"
                  : loops.length >= maxLoops
                    ? "save-outline"
                    : "arrow-forward"
              }
              size={16}
              color={isFinalized ? colors.primary : colors.primaryForeground}
            />
            <Text
              style={[
                styles.saveTxt,
                {
                  fontFamily: font.thin,
                  color: isFinalized ? colors.primary : colors.primaryForeground,
                },
              ]}
            >
              {isFinalized
                ? "saved · auto-stored"
                : loops.length >= maxLoops
                  ? "save"
                  : "next layer"}
            </Text>
          </TouchableOpacity>
        )}

        {/* Status line moved ABOVE the record button (statusBlock) */}
      </View>

      {/* MODALS */}
      <Modal
        visible={isTrimming && !!pendingLoop}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={discardPending}
      >
        <View style={[styles.sheet, { backgroundColor: colors.background }]}>
          <SheetHeader title="set loop length" subtitle="This length becomes the master tempo" onClose={discardPending} />
          {pendingLoop && (
            <TrimEditor
              uri={pendingLoop.uri}
              duration={pendingLoop.duration}
              waveformData={pendingLoop.waveformData}
              detectedBpm={pendingLoop.detectedBpm}
              onConfirm={handleConfirmLoop}
              onDiscard={discardPending}
            />
          )}
        </View>
      </Modal>

      <Modal
        visible={browseExpanded && isBrowsing && !!pendingLoop}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setBrowseExpanded(false)}
      >
        <View style={[styles.sheet, { backgroundColor: colors.background }]}>
          <SheetHeader title="choose your section" subtitle={`Layer ${loops.length + 1} of ${maxLoops}`} onClose={() => setBrowseExpanded(false)} />
          {pendingLoop && masterDuration !== null && (
            <TimelineBrowser
              uri={pendingLoop.uri}
              duration={pendingLoop.duration}
              masterDuration={masterDuration}
              waveformData={pendingLoop.waveformData}
              loopNumber={loops.length + 1}
              bracketStartMs={pendingBracketMs}
              onBracketChange={setPendingBracket}
              beatsPerLoop={beatsPerLoop}
              syncWithClock
              confirmLabel="record next loop"
              onConfirm={(ms) => handleBrowserConfirm(ms)}
              onDiscard={discardPending}
            />
          )}
        </View>
      </Modal>

      <Modal
        visible={!!editingLoop}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={cancelEditLoop}
      >
        <View style={[styles.sheet, { backgroundColor: colors.background }]}>
          <SheetHeader
            title={`re-edit layer ${editingLoop ? editingLoop.layerIndex + 1 : ""}`}
            subtitle="Slide the bracket to a new section"
            onClose={cancelEditLoop}
          />
          {editingLoop && masterDuration !== null && (
            <TimelineBrowser
              uri={editingLoop.fullRecordingUri || editingLoop.videoUri}
              duration={editingLoop.fullRecordingDuration || editingLoop.duration}
              masterDuration={masterDuration}
              waveformData={editingLoop.waveformData}
              loopNumber={editingLoop.layerIndex + 1}
              initialBracketStartMs={editingLoop.bracketStartMs}
              beatsPerLoop={beatsPerLoop}
              confirmLabel="Save Changes"
              volume={editingLoop.volume}
              onVolumeChange={(v) => updateLoopTrack(editingLoop.id, { volume: v })}
              onConfirm={(ms) => confirmEditBracket(editingLoop.id, ms)}
              onDiscard={cancelEditLoop}
            />
          )}
        </View>
      </Modal>

      <ExportPanel
        visible={showExport}
        loops={loops}
        onClose={() => setShowExport(false)}
      />

      <SlotsSheet
        visible={showSlots}
        onClose={() => setShowSlots(false)}
      />

      <SaveSheet
        visible={saveSheetOpen}
        onClose={() => setSaveSheetOpen(false)}
        layerCount={loops.length}
        onSave={handleSheetSave}
        onSaveAndExit={handleSheetSaveExit}
        onFinalize={handleSheetFinalize}
      />

      <BeatsSheet
        visible={showBeats}
        current={beatsPerLoop}
        onSelect={setBeatsPerLoop}
        onClose={() => setShowBeats(false)}
      />

      <MonitorSheet
        visible={monitorSheetOpen}
        onClose={() => setMonitorSheetOpen(false)}
        monitorOn={monitorOn}
        onMonitorToggle={() => setMonitorOn(!monitorOn)}
        volume={monitorVolume}
        onVolumeChange={setMonitorVolumePersist}
        route={monitorRoute}
        onRouteChange={setMonitorRoutePersist}
        isRecording={isRecording}
      />

      <ToastHUD
        message={lastRejected}
        onDismiss={clearRejected}
        topOffset={topPad + 48}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: NAVY_BG },

  recordWrap: {
    width: 80,
    height: 80,
    alignItems: "center",
    justifyContent: "center",
  },

  card: {
    position: "absolute", bottom: 0, left: 0, right: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 8,
    gap: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.10,
    shadowRadius: 20,
    elevation: 12,
  },
  glassHighlight: {
    position: "absolute", top: 0, left: 0, right: 0, height: 2,
    backgroundColor: "rgba(255,255,255,0.10)",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  handle: { width: 36, height: 3, borderRadius: 2, alignSelf: "center" },

  controlRow: {
    flexDirection: "row", alignItems: "center",
    justifyContent: "center", paddingHorizontal: 24,
  },
  deckSpacer: { flex: 1 },
  utilRow: {
    flexDirection: "row", alignItems: "center",
    justifyContent: "center", paddingHorizontal: 32,
  },
  sideCell: { flex: 1, alignItems: "center" },
  cellLeft: { alignItems: "flex-start" },
  cellRight: { alignItems: "flex-end" },
  leftCluster: { flexDirection: "row", alignItems: "center", gap: 14 },

  iconBtn: {
    width: 42, height: 42, borderRadius: 21, borderWidth: 1,
    alignItems: "center", justifyContent: "center",
  },
  finalIcon: {
    width: 72, height: 72, borderRadius: 36, borderWidth: 1.5,
    alignItems: "center", justifyContent: "center",
  },

  saveBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginHorizontal: 32,
  },
  saveTxt: { fontSize: 14, letterSpacing: 2 },

  hint: { textAlign: "center", fontSize: 12, letterSpacing: 0.3, paddingHorizontal: 24 },
  statusBlock: { paddingHorizontal: 32, paddingTop: 2 },
  statusLine: { textAlign: "center", fontSize: 11.5, letterSpacing: 0.4, lineHeight: 16 },

  sheet: { flex: 1 },
});

const perm = StyleSheet.create({
  box: { flex: 1, alignItems: "center", justifyContent: "center", gap: 18, padding: 36 },
  title: { fontSize: 13, textAlign: "center" },
  body: { fontSize: 15, textAlign: "center", lineHeight: 22 },
  text: { fontSize: 15, textAlign: "center" },
  btn: { paddingHorizontal: 36, paddingVertical: 15, borderRadius: 14, marginTop: 8 },
  btnTxt: { fontSize: 16 },
});

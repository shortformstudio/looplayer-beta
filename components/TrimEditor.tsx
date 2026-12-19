import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  PanResponder,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { VideoView } from "expo-video";
import type { VideoPlayer } from "expo-video";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useColors } from "@/hooks/useColors";
import { useConfirmOnce } from "@/hooks/useConfirmOnce";
import { usePreviewPlayer } from "@/hooks/usePreviewPlayer";
import { font, tracking } from "@/constants/typography";
import { formatTime } from "@/lib/loopModel";
import { safeDuration, clampTrimBounds } from "@/lib/loopModel";
import WaveformBars from "@/components/WaveformBars";
import Svg, { Rect } from "react-native-svg";

const PAD = 24;
const HANDLE_W = 20;
const MIN_LOOP_MS = 250;
const BEATS_OPTIONS = [2, 4, 8, 16] as const;

interface TrimEditorProps {
  uri: string;
  duration: number;
  waveformData: number[];
  /** Tempo detected from the recording (web); null when unknown */
  detectedBpm?: number | null;
  /** When true, renders a compact audio audition deck instead of a tall black video canvas. */
  audioOnly?: boolean;
  onConfirm: (startTrim: number, endTrim: number, gridBeats: number | null) => void;
  onDiscard: () => void;
}

/** Coarse, uncluttered time readout — integer seconds. */
/** Snap a beat count to the nearest supported grid (2/4/8/16), min 2. */
function nearestBeatOption(beats: number): number {
  let best = 2;
  for (const option of BEATS_OPTIONS) {
    if (Math.abs(option - beats) < Math.abs(best - beats)) best = option;
  }
  return best;
}

export default function TrimEditor({
  uri,
  duration,
  waveformData,
  detectedBpm,
  audioOnly = false,
  onConfirm,
  onDiscard,
}: TrimEditorProps) {
  const colors = useColors();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const waveW = Math.max(80, screenW - PAD * 2);
  const playerRef = useRef<VideoPlayer | null>(null);
  // Auto-plays on mount — the take starts looping its frame the moment
  // recording stops; the trim handles reshape it live.
  const [isPlaying, setIsPlaying] = useState(true);
  // Place the selector at the end of the loop, extending a quarter back.
  const initialEndRatio = 1;
  const initialStartRatio = Math.max(0, 0.75);
  const [startRatio, setStartRatio] = useState(initialStartRatio);
  const [endRatio, setEndRatio] = useState(initialEndRatio);
  const startRef = useRef(initialStartRatio);
  const endRef = useRef(initialEndRatio);
  const [zoomLevel, setZoomLevel] = useState(1); // 1 = full, 2/4/8 = zoomed in
  const seekingRef = useRef(false);
  const startSnapTick = useRef(false);
  const endSnapTick = useRef(false);

  // Red playhead — sweeps across the waveform wherever the preview plays.
  const playheadX = useSharedValue(0);
  const playheadStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: playheadX.value }],
  }));
  const seekCooldownRef = useRef(0);

  // Snap config lives in refs so the PanResponders (created once) never
  // capture stale closures mid-gesture. Snapping follows the detected tempo
  // silently — BPM is a read-only parameter.
  const beatMsRef = useRef<number | null>(detectedBpm ? 60000 / detectedBpm : null);
  // Update when async BPM analysis resolves post-mount. (G20 fix.)
  useEffect(() => {
    beatMsRef.current = detectedBpm ? 60000 / detectedBpm : null;
  }, [detectedBpm]);

  // Guard against zero/NaN duration — prevents NaN px layout and redbox. (G18)
  const safeDur = safeDuration(duration);
  const startMs = startRatio * safeDur;
  const endMs = endRatio * safeDur;
  const loopLen = endMs - startMs;
  const beatMs = beatMsRef.current;
  const selectionBeats = beatMs ? loopLen / beatMs : null;
  const derivedBpm = loopLen > 0 ? Math.round((60000 / loopLen) * 10) / 10 : null;

  const beatMarkers = useMemo(() => {
    if (!beatMs) return [];
    const markers: number[] = [];
    const count = Math.floor(safeDur / beatMs);
    for (let k = 1; k <= count; k++) {
      const r = (k * beatMs) / safeDur;
      if (r < 1) markers.push(r);
    }
    return markers;
  }, [beatMs, safeDur]);

  const { isReady } = usePreviewPlayer(playerRef, {
    uri,
    volume: 1,
    autoplay: true,
    onPlayingChange: setIsPlaying,
    onTimeUpdate: (curMs, p) => {
      playheadX.value = (curMs / Math.max(1, safeDur)) * waveW;

      if (seekingRef.current) return;
      if (Date.now() - seekCooldownRef.current < 250) return;
      const startEdge = startRef.current * safeDur;
      const endEdge = endRef.current * safeDur;
      if (curMs >= endEdge - 80 || curMs < startEdge - 300) {
        seekingRef.current = true;
        p.currentTime = startEdge / 1000;
        if (!p.playing) p.play();
        seekCooldownRef.current = Date.now();
        seekingRef.current = false;
      }
    },
    extraDeps: [safeDur, waveW],
  });

  const togglePlay = async () => {
    const p = playerRef.current;
    if (!p) return;
    if (!isPlaying) {
      try {
        p.currentTime = (startRef.current * safeDur) / 1000;
        p.play();
        setIsPlaying(true);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      } catch {
        setIsPlaying(false);
      }
    } else {
      try {
        p.pause();
        setIsPlaying(false);
      } catch {}
    }
  };

  /** Snap a raw time to the nearest beat when within a quarter-beat magnet zone. */
  const snapMs = useCallback(
    (ms: number): { value: number; snapped: boolean } => {
      const beat = beatMsRef.current;
      if (!beat) return { value: ms, snapped: false };
      const snappedMs = Math.round(ms / beat) * beat;
      const engaged = Math.abs(ms - snappedMs) <= beat * 0.25;
      return { value: engaged ? snappedMs : ms, snapped: engaged };
    },
    []
  );

  const startPan = useMemo(() => {
    // Snapshot the handle position at gesture grant — gs.dx is the TOTAL
    // delta from grant, so it must be added to the grant-time value. Adding
    // it to the live value re-applied every move event, which made the
    // handles rocket to min/max ("too sensitive").
    let grantR = 0;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        grantR = startRef.current;
        Haptics.selectionAsync();
      },
      onPanResponderMove: (_, gs) => {
        const rawMs = (grantR + gs.dx / waveW) * safeDur;
        const { value, snapped } = snapMs(rawMs);
        if (snapped && !startSnapTick.current) Haptics.selectionAsync();
        startSnapTick.current = snapped;
        const maxR = Math.max(0, (endRef.current * safeDur - MIN_LOOP_MS) / safeDur);
        const next = Math.min(maxR, Math.max(0, value / safeDur));
        startRef.current = next;
        setStartRatio(next);
      },
      onPanResponderRelease: () => {
        startSnapTick.current = false;
        Haptics.selectionAsync();
      },
    });
  }, [safeDur, snapMs, waveW]);

  const endPan = useMemo(() => {
    let grantR = 1;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        grantR = endRef.current;
        Haptics.selectionAsync();
      },
      onPanResponderMove: (_, gs) => {
        const rawMs = (grantR + gs.dx / waveW) * safeDur;
        const { value, snapped } = snapMs(rawMs);
        if (snapped && !endSnapTick.current) Haptics.selectionAsync();
        endSnapTick.current = snapped;
        const minR = Math.min(1, (startRef.current * safeDur + MIN_LOOP_MS) / safeDur);
        const next = Math.min(1, Math.max(minR, value / safeDur));
        endRef.current = next;
        setEndRatio(next);
      },
      onPanResponderRelease: () => {
        endSnapTick.current = false;
        Haptics.selectionAsync();
      },
    });
  }, [safeDur, snapMs, waveW]);

  // Keep handles from overlapping on very short loops
  const startPx = startRatio * waveW;
  const endPx = endRatio * waveW;
  const startLeft = Math.min(startPx - HANDLE_W / 2, endPx - HANDLE_W);
  const endLeft = Math.max(endPx - HANDLE_W / 2, startPx);

  const handleConfirm = useConfirmOnce(() => {
    // Clamp through the model layer — zero/NaN/negative impossible. (G18/G27.)
    const { start, end } = clampTrimBounds(safeDur, startMs, endMs);
    const gridBeats =
      beatMs && selectionBeats !== null && selectionBeats > 0
        ? nearestBeatOption(Math.round(selectionBeats))
        : null;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onConfirm(start, end, gridBeats);
  });

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Video / Audio audition preview */}
      <View
        style={[
          styles.video,
          {
            height: audioOnly ? 96 : Math.min(screenW * 0.52, Math.max(120, screenH * 0.28)),
            backgroundColor: audioOnly ? colors.cardAlt : "#07090d",
            borderBottomWidth: audioOnly ? StyleSheet.hairlineWidth : 0,
            borderBottomColor: colors.border,
          },
        ]}
      >
        {isReady && playerRef.current ? (
          <VideoView
            player={playerRef.current}
            style={audioOnly ? { position: "absolute", width: 1, height: 1, opacity: 0 } : StyleSheet.absoluteFill}
            contentFit="cover"
            nativeControls={false}
          />
        ) : null}
        <TouchableOpacity
          testID="trim-play-pause"
          onPress={togglePlay}
          style={[styles.playBtn, { backgroundColor: colors.overlay, borderWidth: 1, borderColor: colors.border }]}
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? "Pause preview" : "Play preview"}
        >
          <Ionicons name={isPlaying ? "pause" : "play"} size={26} color={colors.onDark} />
        </TouchableOpacity>
        <View style={[styles.badge, { backgroundColor: colors.overlay }]}>
          <Text style={[styles.badgeText, { fontFamily: font.thin, color: colors.primary }]}>
            {audioOnly ? `audio clip · ${formatTime(loopLen)}` : formatTime(loopLen)}
          </Text>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Waveform + handles */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionLabel, { fontFamily: font.thin, color: colors.mutedForeground, letterSpacing: tracking.wide }]}>
              trim loop · drag handles
            </Text>
            {/* Zoom controls */}
            <View style={styles.zoomRow}>
              <TouchableOpacity
                onPress={() => { setZoomLevel((z) => Math.max(1, z - 1)); Haptics.selectionAsync(); }}
                style={styles.zoomBtn}
                disabled={zoomLevel <= 1}
                accessibilityRole="button"
                accessibilityLabel="Zoom out"
              >
                <Ionicons name="remove" size={13} color={zoomLevel <= 1 ? colors.mutedForeground : colors.foreground} />
              </TouchableOpacity>
              <Text style={[styles.zoomLabel, { fontFamily: font.mono, color: colors.mutedForeground }]}>
                {zoomLevel}×
              </Text>
              <TouchableOpacity
                onPress={() => { setZoomLevel((z) => Math.min(8, z + 1)); Haptics.selectionAsync(); }}
                style={styles.zoomBtn}
                disabled={zoomLevel >= 8}
                accessibilityRole="button"
                accessibilityLabel="Zoom in"
              >
                <Ionicons name="add" size={13} color={zoomLevel >= 8 ? colors.mutedForeground : colors.foreground} />
              </TouchableOpacity>
            </View>
          </View>

          <View style={{ position: "relative" }}>
            {zoomLevel === 1 ? (
              <WaveformBars
                data={waveformData}
                width={waveW}
                height={68}
                startRatio={startRatio}
                endRatio={endRatio}
                activeColor={colors.primary}
                inactiveColor={colors.waveInactive}
                beatMarkers={beatMarkers}
                markerColor={`${colors.foreground}26`}
              />
            ) : (
              <ZoomedWaveform
                data={waveformData}
                width={waveW}
                height={68}
                startRatio={startRatio}
                endRatio={endRatio}
                zoom={zoomLevel}
                activeColor={colors.primary}
                inactiveColor={colors.waveInactive}
              />
            )}
            {/* Red playhead — follows the preview position */}
            <Animated.View
              pointerEvents="none"
              style={[styles.playhead, playheadStyle]}
            />
            {/* Start handle */}
            <View
              {...startPan.panHandlers}
              testID="trim-start-handle"
              style={[styles.handle, { left: startLeft, backgroundColor: colors.primary }]}
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel="Trim start"
              accessibilityValue={{ min: 0, max: duration, now: Math.round(startMs) }}
            >
              <Ionicons name="chevron-forward" size={11} color={colors.primaryForeground} />
            </View>
            {/* End handle */}
            <View
              {...endPan.panHandlers}
              testID="trim-end-handle"
              style={[styles.handle, { left: endLeft, backgroundColor: colors.primary }]}
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel="Trim end"
              accessibilityValue={{ min: 0, max: duration, now: Math.round(endMs) }}
            >
              <Ionicons name="chevron-back" size={11} color={colors.primaryForeground} />
            </View>
          </View>

          {/* Read-only tempo readout */}
          <View style={[styles.timeRow, { backgroundColor: colors.cardAlt }]}>
            <View style={styles.timeCell}>
              <Text style={[styles.timeLabel, { fontFamily: font.thin, color: colors.mutedForeground, letterSpacing: tracking.wide }]}>bpm</Text>
              <Text style={[styles.timeVal, { fontFamily: font.mono, color: derivedBpm ? colors.primary : colors.mutedForeground }]}>
                {derivedBpm ?? "—"}
              </Text>
            </View>
            <View style={[styles.timeDivider, { backgroundColor: colors.border }]} />
            <View style={styles.timeCell}>
              <Text style={[styles.timeLabel, { fontFamily: font.thin, color: colors.mutedForeground, letterSpacing: tracking.wide }]}>time</Text>
              <Text style={[styles.timeVal, { fontFamily: font.mono, color: colors.foreground }]}>{formatTime(loopLen)}</Text>
            </View>
          </View>
        </View>

          <Text style={[styles.tip, { fontFamily: font.thin, color: colors.mutedForeground }]}>
            this length sets the master tempo for every layer
          </Text>

        {/* Actions — the sheet header ✕ discards; confirm sets the loop */}
        <View style={styles.actions}>
          <TouchableOpacity
            testID="trim-confirm"
            onPress={handleConfirm}
            style={[styles.btnPri, { backgroundColor: colors.primary }]}
            accessibilityRole="button"
            accessibilityLabel="Confirm loop length"
          >
            <Text style={[styles.btnPriTxt, { fontFamily: font.thin, color: colors.primaryForeground }]}>record next loop</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flex: 1 },
  scrollContent: { paddingBottom: 32 },
  video: { width: "100%", backgroundColor: "#07090d", alignItems: "center", justifyContent: "center" },
  playBtn: { width: 54, height: 54, borderRadius: 27, alignItems: "center", justifyContent: "center" },
  badge: {
    position: "absolute", bottom: 12, right: 12,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 16,
  },
  badgeText: { fontSize: 13 },
  section: { paddingHorizontal: PAD, paddingTop: 24, gap: 14 },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionLabel: { fontSize: 10 },
  handle: {
    position: "absolute", top: 0, bottom: 0,
    width: HANDLE_W, borderRadius: 5,
    alignItems: "center", justifyContent: "center", zIndex: 10,
  },
  playhead: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    width: 2,
    borderRadius: 1,
    backgroundColor: "#6fb4ce",
    zIndex: 5,
  },
  zoomRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: PAD, paddingTop: 8 },
  zoomBtn: {
    width: 28, height: 28, borderRadius: 14,
    borderWidth: 1, alignItems: "center", justifyContent: "center",
  },
  zoomLabel: { fontSize: 10, minWidth: 20, textAlign: "center" },
  timeRow: { flexDirection: "row", borderRadius: 12, overflow: "hidden" },
  timeCell: { flex: 1, paddingVertical: 12, alignItems: "center", gap: 4 },
  timeLabel: { fontSize: 9 },
  timeVal: { fontSize: 16 },
  timeDivider: { width: StyleSheet.hairlineWidth, marginVertical: 8 },
  tip: { textAlign: "center", fontSize: 12, paddingHorizontal: PAD, marginTop: 8 },
  actions: { flexDirection: "row", gap: 10, paddingHorizontal: PAD, paddingTop: 20 },
  btnPri: {
    flex: 1, paddingVertical: 16, borderRadius: 14,
    alignItems: "center", justifyContent: "center",
  },
  btnPriTxt: { fontSize: 15 },
});

// ── Zoomed waveform — centers on the selection and magnifies ──────────

function ZoomedWaveform({
  data,
  width,
  height,
  startRatio,
  endRatio,
  zoom,
  activeColor,
  inactiveColor,
}: {
  data: number[];
  width: number;
  height: number;
  startRatio: number;
  endRatio: number;
  zoom: number;
  activeColor: string;
  inactiveColor: string;
}) {
  const barCount = Math.max(1, data.length);
  const gap = 2;
  const barW = Math.max(1, Math.min(width, (width - gap * (barCount - 1)) / barCount));

  // The visible window is centered on the selection midpoint, magnified.
  const mid = (startRatio + endRatio) / 2;
  const halfSpan = 0.5 / zoom;
  const visStart = Math.max(0, mid - halfSpan);
  const visEnd = Math.min(1, mid + halfSpan);
  const visRange = visEnd - visStart;

  return (
    <View style={{ width, height }}>
      <Svg width={width} height={height}>
        {data.map((value, i) => {
          const ratio = (i + 0.5) / barCount;
          if (ratio < visStart || ratio > visEnd) return null;
          const isActive = ratio >= startRatio && ratio <= endRatio;
          const barHeight = Math.max(3, value * height * 0.9);
          const x = ((ratio - visStart) / visRange) * width;
          const y = (height - barHeight) / 2;
          return (
            <Rect
              key={i}
              x={Math.max(0, x - barW * zoom / 2)}
              y={y}
              width={Math.max(1, barW * zoom)}
              height={barHeight}
              rx={Math.max(1, barW * zoom / 2)}
              fill={isActive ? activeColor : inactiveColor}
            />
          );
        })}
      </Svg>
    </View>
  );
}

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { ROT } from "@/constants/colors";
import { font, tracking } from "@/constants/typography";
import { formatMs, formatTimecode } from "@/lib/loopModel";
import type { Loop, LayerFx } from "@/lib/loopTypes";

const MIN_WINDOW_MS = 250;
const BAR_COUNT = 80;

const FX_PRESETS: LayerFx[] = [
  { preset: "dry" },
  { preset: "space", filterHz: 3200, mix: 0.4 },
  { preset: "echo", delayMs: 260, feedback: 0.42, mix: 0.4 },
  { preset: "space+echo", filterHz: 3200, delayMs: 260, feedback: 0.38, mix: 0.35 },
];

interface LoopEnvelopeProps {
  /** The committed loop being retimed. */
  loop: Loop;
  /** Project loop length — non-root envelopes are locked to it. */
  masterDuration: number | null;
  /** True when the window length is fixed to the master (non-root layers). */
  lockedLength: boolean;
  /** Beats per loop — draws the beat grid inside the bracket. */
  beatsPerLoop?: number;
  onBracketChange: (startMs: number, endMs: number) => void;
  /** Track fx preset change (deliberation 13). */
  onFxChange?: (fx: LayerFx) => void;
  onDone?: () => void;
  getPlaybackPosition?: () => number | null;
  /** Final-phase management — reorder and duplicate this layer. */
  manageable?: boolean;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onDuplicate?: () => void;
  /** Redo this layer in-place without skipping a beat on other layers. */
  onRerecord?: () => void;
  /** Delete the currently focused layer (rendered at bottom-right of waveform). */
  onDelete?: () => void;
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * The waveform strip — dim full recording underneath, the chosen window
 * rendered again at full brightness inside a clipped portal so the bars
 * stay pixel-aligned (the Lumina bracket treatment). Memoized so the 60fps
 * playhead updates never reconcile 160 bars.
 */
const WaveformLayer = React.memo(function WaveformLayer({
  bars,
  innerW,
  dimColor,
  activeColor,
  clipLeft,
  clipWidth,
}: {
  bars: number[];
  innerW: number;
  dimColor: string;
  activeColor: string;
  clipLeft: number;
  clipWidth: number;
}) {
  return (
    <>
      <View style={[styles.barsRow, { width: innerW }]} pointerEvents="none">
        {bars.map((h, i) => (
          <View
            key={`d${i}`}
            style={[styles.bar, { height: `${Math.round(h * 100)}%`, backgroundColor: dimColor }]}
          />
        ))}
      </View>
      <View
        style={[styles.clip, { left: clipLeft, width: Math.max(0, clipWidth) }]}
        pointerEvents="none"
      >
        <View style={[styles.barsRow, { width: innerW, marginLeft: -clipLeft }]}>
          {bars.map((h, i) => (
            <View
              key={`a${i}`}
              style={[styles.bar, { height: `${Math.round(h * 100)}%`, backgroundColor: activeColor }]}
            />
          ))}
        </View>
      </View>
    </>
  );
});

/**
 * LoopEnvelope — the inline retime surface.
 *
 * The FULL recording renders as its entire waveform — dimmed beneath a
 * glowing bracket, with the chosen window bright inside the clip. Two
 * handles set the window's start and end; dragging the body moves the
 * whole window — every edit clipped to the entire recording. For the root
 * layer the window length IS the project loop length — it re-anchors live.
 * The playback head sweeps INSIDE the bracket, so the pin always matches
 * the audio you hear.
 */
export default function LoopEnvelope({
  loop,
  masterDuration,
  lockedLength,
  beatsPerLoop = 4,
  onBracketChange,
  onFxChange,
  onDone,
  getPlaybackPosition,
  manageable = false,
  onMoveUp,
  onMoveDown,
  onDuplicate,
  onRerecord,
  onDelete,
}: LoopEnvelopeProps) {
  const colors = useColors();
  const [width, setWidth] = useState(1);
  const widthRef = useRef(1);
  const duration = Math.max(1, loop.fullRecordingDuration || loop.duration);
  const start = clamp(loop.startTrim, 0, Math.max(0, duration - MIN_WINDOW_MS));
  const end = clamp(loop.endTrim, start + MIN_WINDOW_MS, duration);
  const windowLen = end - start;
  const [headMs, setHeadMs] = useState<number | null>(null);
  // Playhead position rides a shared value at 60fps (zero react renders);
  // the readout text mirrors at 10hz. Geometry mirrors live per render.
  const headX = useSharedValue(0);
  const textMsRef = useRef(-1);
  const geomRef = useRef({ start: 0, end: 0, width: 1, duration: 1, md: 0 });
  geomRef.current = { start, end, width, duration, md: masterDuration ?? 0 };

  const bars = useMemo(() => {
    const data = loop.waveformData && loop.waveformData.length > 0 ? loop.waveformData : null;
    const out: number[] = [];
    for (let i = 0; i < BAR_COUNT; i++) {
      if (data) {
        const idx = Math.min(data.length - 1, Math.floor((i / BAR_COUNT) * data.length));
        out.push(Math.max(0.06, Math.min(1, data[idx])));
      } else {
        out.push(0.2 + 0.5 * Math.abs(Math.sin(i * 0.7)) * (1 - i / BAR_COUNT));
      }
    }
    return out;
  }, [loop.waveformData]);

  // Live playback head — read from the clock provider each frame.
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      if (getPlaybackPosition) {
        const pos = getPlaybackPosition();
        if (pos !== null) {
          const g = geomRef.current;
          if (g.md > 0 && g.duration > 0 && g.width > 0) {
            const sx = (g.start / g.duration) * g.width;
            const ww = Math.max(2, ((g.end - g.start) / g.duration) * g.width);
            headX.value = sx + (Math.min(g.md, Math.max(0, pos)) / g.md) * ww;
          }
          const bucket = Math.floor(pos / 100);
          if (bucket !== textMsRef.current) {
            textMsRef.current = bucket;
            setHeadMs(pos);
          }
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [getPlaybackPosition, headX]);

  type DragMode = "start" | "end" | "body" | "pinch";

  interface DragState {
    mode: DragMode;
    start0: number;
    end0: number;
    pinchDist0?: number;
    center0?: number;
    span0?: number;
  }

  const dragState = useRef<DragState | null>(null);

  // Responders are created once; grant-time and move-time values must be read live —
  // a first-render closure would retime against a stale window or stale duration.
  const liveRef = useRef({ start, end, duration });
  liveRef.current = { start, end, duration };

  const applyDrag = useCallback(
    (dxMs: number) => {
      const st = dragState.current;
      if (!st) return;
      let s = st.start0;
      let e = st.end0;
      if (st.mode === "start") {
        if (lockedLength && masterDuration) {
          s = clamp(st.start0 + dxMs, 0, duration - masterDuration);
          e = s + masterDuration;
        } else {
          s = clamp(st.start0 + dxMs, 0, e - MIN_WINDOW_MS);
        }
      } else if (st.mode === "end") {
        if (lockedLength && masterDuration) {
          e = clamp(st.end0 + dxMs, masterDuration, duration);
          s = e - masterDuration;
        } else {
          e = clamp(st.end0 + dxMs, s + MIN_WINDOW_MS, duration);
        }
      } else if (st.mode === "body") {
        const len = st.end0 - st.start0;
        s = clamp(st.start0 + dxMs, 0, duration - len);
        e = s + len;
      }
      onBracketChange(Math.round(s), Math.round(e));
    },
    [duration, lockedLength, masterDuration, onBracketChange]
  );

  const applyPinch = useCallback(
    (scale: number) => {
      const st = dragState.current;
      if (!st || st.mode !== "pinch") return;
      if (lockedLength && masterDuration) return;
      const span0 = st.span0 ?? (st.end0 - st.start0);
      const center0 = st.center0 ?? ((st.start0 + st.end0) / 2);
      const newSpan = clamp(span0 * scale, MIN_WINDOW_MS, duration);
      let s = center0 - newSpan / 2;
      let e = center0 + newSpan / 2;
      if (s < 0) {
        e = Math.min(duration, e - s);
        s = 0;
      }
      if (e > duration) {
        s = Math.max(0, s - (e - duration));
        e = duration;
      }
      onBracketChange(Math.round(s), Math.round(e));
    },
    [duration, lockedLength, masterDuration, onBracketChange]
  );

  const applyDragRef = useRef(applyDrag);
  applyDragRef.current = applyDrag;
  const applyPinchRef = useRef(applyPinch);
  applyPinchRef.current = applyPinch;

  const makeResponder = (mode: "start" | "end" | "body") =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        const touches = evt.nativeEvent.touches;
        const { start: s0, end: e0 } = liveRef.current;
        if (touches && touches.length >= 2) {
          const t1 = touches[0];
          const t2 = touches[1];
          const dist = Math.hypot(t1.pageX - t2.pageX, t1.pageY - t2.pageY);
          dragState.current = {
            mode: "pinch",
            start0: s0,
            end0: e0,
            pinchDist0: Math.max(10, dist),
            center0: (s0 + e0) / 2,
            span0: e0 - s0,
          };
        } else {
          dragState.current = { mode, start0: s0, end0: e0 };
        }
      },
      onPanResponderMove: (evt, gesture) => {
        const touches = evt.nativeEvent.touches;
        if (touches && touches.length >= 2) {
          const t1 = touches[0];
          const t2 = touches[1];
          const currentDist = Math.hypot(t1.pageX - t2.pageX, t1.pageY - t2.pageY);
          if (dragState.current?.mode !== "pinch") {
            const { start: s0, end: e0 } = liveRef.current;
            dragState.current = {
              mode: "pinch",
              start0: s0,
              end0: e0,
              pinchDist0: Math.max(10, currentDist),
              center0: (s0 + e0) / 2,
              span0: e0 - s0,
            };
          } else {
            const scale = currentDist / Math.max(10, dragState.current.pinchDist0 ?? 1);
            applyPinchRef.current(scale);
          }
        } else if (dragState.current && dragState.current.mode !== "pinch") {
          const dxMs = (gesture.dx / Math.max(1, widthRef.current)) * liveRef.current.duration;
          applyDragRef.current(dxMs);
        }
      },
      onPanResponderRelease: () => {
        dragState.current = null;
      },
      onPanResponderTerminate: () => {
        dragState.current = null;
      },
    });

  const startResponder = useRef(makeResponder("start")).current;
  const endResponder = useRef(makeResponder("end")).current;
  const bodyResponder = useRef(makeResponder("body")).current;

  const startX = (start / duration) * width;
  const endX = (end / duration) * width;
  const windowW = Math.max(2, endX - startX);

  // Playhead stays INSIDE the bracket: loop position 0 → start handle,
  // master length → end handle. Paused positions hold where they stopped.
  // (headPos drives the readout text; the pin itself rides headX at 60fps.)
  const headPos = headMs !== null && masterDuration
    ? Math.min(masterDuration, Math.max(0, headMs))
    : 0;
  const headStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: headX.value }],
  }));

  // Beat grid inside the bracket — project tempo made visible.
  const beatLines = useMemo(() => {
    const beats = Math.max(2, Math.min(32, beatsPerLoop));
    const lines: number[] = [];
    for (let b = 1; b < beats; b++) {
      lines.push(startX + (b / beats) * windowW);
    }
    return lines;
  }, [beatsPerLoop, startX, windowW]);

  return (
    <View style={styles.wrap}>
      <View style={styles.glassHighlight} pointerEvents="none" />

      <View style={styles.headerRow}>
        <Text
          numberOfLines={1}
          style={[styles.meta, { fontFamily: font.mono, color: colors.foreground }]}>
          {`L${loop.layerIndex + 1}`}
          {headMs !== null && masterDuration ? ` · ${(headPos / 1000).toFixed(2)}s` : ""}
        </Text>
        {onFxChange && (
          <TouchableOpacity
            testID="envelope-fx"
            onPress={() => {
              const idx = FX_PRESETS.findIndex((p) => p.preset === (loop.fx?.preset ?? "dry"));
              onFxChange(FX_PRESETS[(idx + 1) % FX_PRESETS.length]);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Track fx: ${loop.fx?.preset ?? "dry"} — tap to cycle`}
            style={[
              styles.fxBtn,
              {
                borderColor: loop.fx && loop.fx.preset !== "dry" ? colors.primary : colors.border,
              },
            ]}
          >
            <Text
              style={[
                styles.fxTxt,
                {
                  fontFamily: font.thin,
                  color: loop.fx && loop.fx.preset !== "dry" ? colors.primary : colors.mutedForeground,
                },
              ]}
            >
              fx
            </Text>
          </TouchableOpacity>
        )}
        {manageable && onMoveUp && (
          <TouchableOpacity
            testID="envelope-move-up"
            onPress={onMoveUp}
            accessibilityRole="button"
            accessibilityLabel="Move layer up"
            style={[styles.miniBtn, { borderColor: colors.border }]}
          >
            <Ionicons name="chevron-up" size={14} color={colors.mutedForeground} />
          </TouchableOpacity>
        )}
        {manageable && onMoveDown && (
          <TouchableOpacity
            testID="envelope-move-down"
            onPress={onMoveDown}
            accessibilityRole="button"
            accessibilityLabel="Move layer down"
            style={[styles.miniBtn, { borderColor: colors.border }]}
          >
            <Ionicons name="chevron-down" size={14} color={colors.mutedForeground} />
          </TouchableOpacity>
        )}
        {manageable && onDuplicate && (
          <TouchableOpacity
            testID="envelope-duplicate"
            onPress={onDuplicate}
            accessibilityRole="button"
            accessibilityLabel="Duplicate layer"
            style={[styles.miniBtn, { borderColor: colors.border }]}
          >
            <Ionicons name="copy-outline" size={13} color={colors.mutedForeground} />
          </TouchableOpacity>
        )}
        {onDone && (
          <TouchableOpacity
            testID="envelope-done"
            onPress={onDone}
            accessibilityRole="button"
            accessibilityLabel="Done retiming"
            style={[styles.done, { backgroundColor: colors.primary }]}
          >
            <Ionicons name="checkmark" size={14} color={colors.primaryForeground} />
          </TouchableOpacity>
        )}
      </View>

      <View
        testID="envelope-track"
        style={styles.track}
        onLayout={(e) => {
          widthRef.current = e.nativeEvent.layout.width;
          setWidth(e.nativeEvent.layout.width);
        }}
      >
        {/* dim full waveform + bright clipped window, pixel-aligned */}
        <WaveformLayer
          bars={bars}
          innerW={Math.max(1, width - 2)}
          dimColor="rgba(82,125,126,0.32)"
          activeColor={colors.primary}
          clipLeft={startX}
          clipWidth={windowW}
        />

        {/* bracket window */}
        <View
          style={[
            styles.bracket,
            { left: startX, width: windowW, borderColor: colors.primary, backgroundColor: `${colors.primary}12` },
          ]}
        >
          {/* move body */}
          <View style={styles.bodyHit} {...bodyResponder.panHandlers} />
          {/* start handle */}
          <View testID="envelope-start" style={[styles.handleHit, styles.handleLeft]} {...startResponder.panHandlers}>
            <View style={[styles.handleKnob, { backgroundColor: colors.primary }]} />
          </View>
          {/* end handle */}
          <View testID="envelope-end" style={[styles.handleHit, styles.handleRight]} {...endResponder.panHandlers}>
            <View style={[styles.handleKnob, { backgroundColor: colors.primary }]} />
          </View>
        </View>

        {/* beat grid inside the bracket */}
        <View style={styles.beatLayer} pointerEvents="none">
          {beatLines.map((x, i) => (
            <View key={`beat-${i}`} style={[styles.beatLine, { left: x }]} />
          ))}
        </View>

        {/* playback head — pinned to the bracket window */}
        <Animated.View style={[styles.head, { left: 0 }, headStyle]} pointerEvents="none" />
      </View>

      <View style={styles.timeRow}>
        <View style={styles.timeCell}>
          <Text style={[styles.timeCap, { fontFamily: font.thin, color: colors.mutedForeground, letterSpacing: tracking.wide }]}>start</Text>
          <Text style={[styles.timeVal, { fontFamily: font.mono, color: colors.foreground }]}>{formatTimecode(start)}</Text>
        </View>
        <View style={[styles.timeDivider, { backgroundColor: colors.border }]} />
        <View style={styles.timeCell}>
          <Text style={[styles.timeCap, { fontFamily: font.thin, color: colors.mutedForeground, letterSpacing: tracking.wide }]}>end</Text>
          <Text style={[styles.timeVal, { fontFamily: font.mono, color: colors.foreground }]}>{formatTimecode(end)}</Text>
        </View>
        <View style={[styles.timeDivider, { backgroundColor: colors.border }]} />
        <View style={styles.timeCell}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
            <Text style={[styles.timeCap, { fontFamily: font.thin, color: colors.mutedForeground, letterSpacing: tracking.wide }]}>loop</Text>
            {lockedLength && <Ionicons name="lock-closed" size={9} color={colors.primary} />}
          </View>
          <Text style={[styles.timeVal, { fontFamily: font.mono, color: colors.primary }]}>{formatMs(windowLen)}</Text>
        </View>
        {onRerecord && (
          <>
            <View style={[styles.timeDivider, { backgroundColor: colors.border }]} />
            <TouchableOpacity
              testID="envelope-rerecord"
              onPress={onRerecord}
              accessibilityRole="button"
              accessibilityLabel={`Rerecord layer ${loop.layerIndex + 1}`}
              style={styles.trashCell}
            >
              <Ionicons name="refresh-outline" size={15} color={colors.primary} />
              <Text style={[styles.timeCap, { fontFamily: font.thin, color: colors.primary, letterSpacing: tracking.wide }]}>
                rerecord
              </Text>
            </TouchableOpacity>
          </>
        )}
        {onDelete && (
          <>
            <View style={[styles.timeDivider, { backgroundColor: colors.border }]} />
            <TouchableOpacity
              testID="envelope-delete-layer"
              onPress={onDelete}
              accessibilityRole="button"
              accessibilityLabel={`Delete layer ${loop.layerIndex + 1}`}
              style={styles.trashCell}
            >
              <Ionicons name="trash-outline" size={15} color={ROT[5]} />
              <Text style={[styles.timeCap, { fontFamily: font.thin, color: ROT[5], letterSpacing: tracking.wide }]}>
                delete
              </Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(255,255,255,0.04)",
    padding: 12,
    gap: 8,
    position: "relative",
    overflow: "hidden",
  },
  glassHighlight: {
    position: "absolute", top: 0, left: 0, right: 0, height: 2,
    backgroundColor: "rgba(255,255,255,0.10)",
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
  },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  title: { fontSize: 13, flex: 0 },
  meta: { fontSize: 13, flex: 1 },
  fxBtn: {
    width: 32, height: 32, borderRadius: 16,
    borderWidth: 1,
    alignItems: "center", justifyContent: "center",
  },
  fxTxt: { fontSize: 11, letterSpacing: 0.4 },
  miniBtn: {
    width: 32, height: 32, borderRadius: 16,
    borderWidth: 1,
    alignItems: "center", justifyContent: "center",
  },
  done: {
    width: 32, height: 32, borderRadius: 16,
    alignItems: "center", justifyContent: "center",
  },
  track: {
    height: 58,
    borderRadius: 10,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(111,180,206,0.25)",
    backgroundColor: "rgba(7,9,13,0.68)",
    position: "relative",
  },
  barsRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 2, gap: 1.5, height: "100%" },
  bar: { flex: 1, borderRadius: 1 },
  clip: { position: "absolute", top: 0, bottom: 0, overflow: "hidden" },
  bracket: {
    position: "absolute", top: 0, bottom: 0,
    borderLeftWidth: 2, borderRightWidth: 2,
    borderTopWidth: 2, borderBottomWidth: 2,
    borderRadius: 8,
  },
  bodyHit: { ...StyleSheet.absoluteFill as any },
  handleHit: {
    position: "absolute", top: 0, bottom: 0, width: 40,
    alignItems: "center", justifyContent: "center",
  },
  handleLeft: { left: -16 },
  handleRight: { right: -16 },
  handleKnob: { width: 8, height: 26, borderRadius: 4 },
  beatLayer: { ...StyleSheet.absoluteFill as any },
  beatLine: {
    position: "absolute", top: 0, bottom: 0, width: 1,
    backgroundColor: "rgba(111,180,206,0.22)",
  },
  head: {
    position: "absolute", top: -2, bottom: -2, width: 2,
    backgroundColor: "#6fb4ce",
  },
  timeRow: {
    flexDirection: "row",
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.03)",
  },
  timeCell: { flex: 1, paddingVertical: 8, alignItems: "center", gap: 3 },
  trashCell: { paddingHorizontal: 14, paddingVertical: 8, alignItems: "center", justifyContent: "center", gap: 3 },
  timeCap: { fontSize: 11 },
  timeVal: { fontSize: 14 },
  timeDivider: { width: StyleSheet.hairlineWidth, marginVertical: 6 },
});

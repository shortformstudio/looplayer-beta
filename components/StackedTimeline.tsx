/**
 * StackedTimeline — full-width stacked waveform tracks.
 *
 * Each layer renders one horizontal waveform row spanning the full screen
 * width; rows stack vertically with the root loop anchored at the BOTTOM.
 * A single live playhead line sweeps across all rows in lockstep with the
 * shared playback clock. Tapping a row routes the user to the choose-section
 * phase for that layer (non-destructive trim / delete).
 */
import React, { useCallback, useEffect, useMemo, useRef } from "react";
import {
  PanResponder,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import Svg, { Line, Rect } from "react-native-svg";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";

import type { Loop } from "@/context/LoopContext";
import { useLoops } from "@/context/LoopContext";
import { useColors } from "@/hooks/useColors";
import { BLUE, BLUE_DEEP, layerChipColor, METAL, ROT } from "@/constants/colors";
import { font } from "@/constants/typography";

const ROW_H = 38;
const ROW_GAP = 8;
const BAR_GAP = 1.5;
const BAR_COUNT = 72;
const LABEL_W = 40;
/** Three rows visible — the stack scrolls for layers 4-5, numbers ride
 *  on the left of every row so position survives the scroll. */
const VISIBLE_ROWS = 3;
const FOOTER_H = 32;

interface StackedTimelineProps {
  loops: Loop[];
  masterDuration: number | null;
  beatsPerLoop: number;
  focusedLoopId: string | null;
  onFocusLoop: (id: string) => void;
  /** Open non-destructive bracket editor for a layer */
  onEditLoop: (id: string) => void;
  onToggleMute: (id: string) => void;
  onRerecordLoop?: (id: string) => void;
  onRemoveLoop?: (id: string) => void;
  onBracketChange?: (id: string, bracketStartMs: number) => void;
  /** Compact viewport (2 visible rows) while inline LoopEnvelope is expanded so bottom card never collides with TopBar */
  maxVisibleRows?: number;
}

/** Slice the loop's waveform to its phrase window, resampled to BAR_COUNT. */
function phraseBars(waveform: number[], startTrim: number, endTrim: number, duration: number): number[] {
  const bars: number[] = [];
  const dur = Math.max(1, duration);
  const s = Math.max(0, Math.min(startTrim, dur));
  const e = Math.max(s, Math.min(endTrim, dur));
  const span = Math.max(1, e - s);
  for (let i = 0; i < BAR_COUNT; i++) {
    const idx = Math.min(
      waveform.length - 1,
      Math.floor(((s + (i / BAR_COUNT) * span) / dur) * waveform.length)
    );
    bars.push(waveform[Math.max(0, idx)] ?? 0.35);
  }
  return bars;
}

function WaveformRow({
  loop,
  width,
  color,
  dimmed,
}: {
  loop: Loop;
  width: number;
  color: string;
  dimmed: boolean;
}) {
  const bars = useMemo(
    () => phraseBars(loop.waveformData, loop.startTrim, loop.endTrim, loop.fullRecordingDuration || loop.duration),
    [loop.waveformData, loop.startTrim, loop.endTrim, loop.fullRecordingDuration, loop.duration]
  );
  const barW = Math.max(1.5, (width - BAR_GAP * (BAR_COUNT - 1)) / BAR_COUNT);

  return (
    <Svg width={width} height={ROW_H}>
      {bars.map((v, i) => {
        const h = Math.max(3, v * (ROW_H - 12) * 0.92);
        const x = i * (barW + BAR_GAP);
        const y = (ROW_H - h) / 2;
        return (
          <Rect
            key={i}
            x={x}
            y={y}
            width={barW}
            height={h}
            rx={barW / 2}
            fill={color}
            opacity={dimmed ? 0.3 : 0.92}
          />
        );
      })}
    </Svg>
  );
}

function BeatGrid({ beats, width, color }: { beats: number; width: number; color: string }) {
  const lines = useMemo(() => {
    const ls: React.ReactElement[] = [];
    for (let b = 1; b < beats; b++) {
      const x = (b / beats) * width;
      ls.push(
        <Line key={b} x1={x} y1={6} x2={x} y2={ROW_H - 6} stroke={color} strokeWidth={0.75} strokeDasharray="3 4" />
      );
    }
    return ls;
  }, [beats, width]);
  return (
    <Svg width={width} height={ROW_H} style={StyleSheet.absoluteFill} pointerEvents="none">
      {lines}
    </Svg>
  );
}

interface TrackRowProps {
  loop: Loop;
  isMaster: boolean;
  isFocused: boolean;
  rowColor: string;
  dimmed: boolean;
  waveW: number;
  beatsPerLoop: number;
  masterDuration: number | null;
  onFocus: (id: string) => void;
  onEdit: (id: string) => void;
  onToggleMute: (id: string) => void;
  onBracketChange?: (id: string, bracketStartMs: number) => void;
  colors: ReturnType<typeof useColors>;
}

function TrackRow({
  loop,
  isMaster,
  isFocused,
  rowColor,
  dimmed,
  waveW,
  beatsPerLoop,
  masterDuration,
  onFocus,
  onEdit,
  onToggleMute,
  onBracketChange,
  colors,
}: TrackRowProps) {
  const md = masterDuration ?? 0;
  const beatMs = md > 0 && beatsPerLoop > 0 ? md / beatsPerLoop : 500;
  const initialBracket = useRef(loop.bracketStartMs);
  const maxBracket = Math.max(0, loop.fullRecordingDuration - (md || loop.duration));

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gs) =>
          !isMaster && Math.abs(gs.dx) > 8 && Math.abs(gs.dx) > Math.abs(gs.dy),
        onPanResponderGrant: () => {
          initialBracket.current = loop.bracketStartMs;
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        },
        onPanResponderMove: (_, gs) => {
          if (isMaster || !onBracketChange || maxBracket <= 0) return;
          const shiftBeats = Math.round((-gs.dx / waveW) * beatsPerLoop);
          const candidate = initialBracket.current + shiftBeats * beatMs;
          const clamped = Math.max(0, Math.min(maxBracket, candidate));
          if (Math.abs(clamped - loop.bracketStartMs) >= beatMs * 0.8) {
            onBracketChange(loop.id, clamped);
            Haptics.selectionAsync();
          }
        },
        onPanResponderRelease: () => {},
      }),
    [isMaster, onBracketChange, maxBracket, waveW, beatsPerLoop, beatMs, loop.bracketStartMs, loop.id]
  );

  return (
    <View style={styles.rowTouch}>
      <View style={[styles.labelCol, { width: LABEL_W }]}>
        <TouchableOpacity
          testID={`focus-badge-${loop.layerIndex + 1}`}
          onPress={() => onFocus(loop.id)}
          style={[
            styles.badge,
            {
              backgroundColor: isFocused ? `${rowColor}40` : `${rowColor}1C`,
              borderWidth: isFocused ? 1 : StyleSheet.hairlineWidth,
              borderColor: isFocused ? rowColor : `${rowColor}77`,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel={`Focus layer ${loop.layerIndex + 1}`}
          accessibilityState={{ selected: isFocused }}
          hitSlop={4}
        >
          <Text
            style={[
              styles.badgeNum,
              {
                fontFamily: font.demi,
                color: rowColor,
              },
            ]}
          >
            {loop.layerIndex + 1}
          </Text>
        </TouchableOpacity>
        <View style={styles.smRow}>
          <TouchableOpacity
            testID={`mute-layer-${loop.layerIndex + 1}`}
            onPress={() => {
              Haptics.selectionAsync();
              onToggleMute(loop.id);
            }}
            style={[
              styles.smBtn,
              {
                backgroundColor: loop.muted ? `${colors.foreground}24` : "transparent",
                borderColor: loop.muted ? colors.foreground : colors.border,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Mute layer ${loop.layerIndex + 1}`}
            accessibilityState={{ selected: loop.muted }}
            hitSlop={4}
          >
            <Text
              style={[
                styles.smTxt,
                {
                  fontFamily: font.thin,
                  color: loop.muted ? colors.foreground : colors.mutedForeground,
                },
              ]}
            >
              M
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <TouchableOpacity
        testID={`track-row-${loop.layerIndex + 1}`}
        activeOpacity={0.85}
        onPress={() => onFocus(loop.id)}
        onLongPress={() => onEdit(loop.id)}
        style={[
          styles.wave,
          {
            width: waveW,
            borderRadius: 7,
            borderWidth: isFocused ? 1 : StyleSheet.hairlineWidth,
            borderColor: isFocused ? `${rowColor}AA` : "rgba(111,180,206,0.10)",
            backgroundColor: isFocused ? "rgba(14,59,110,0.22)" : "transparent",
          },
        ]}
        {...panResponder.panHandlers}
        accessibilityRole="button"
        accessibilityState={{ selected: isFocused }}
        accessibilityLabel={`Layer ${loop.layerIndex + 1} — tap to focus or re-edit`}
      >
        <WaveformRow loop={loop} width={waveW} color={rowColor} dimmed={dimmed} />
        <BeatGrid beats={Math.max(2, beatsPerLoop)} width={waveW} color={`${colors.foreground}1E`} />
        {!loop.muted && (
          <View
            style={[
              styles.volLine,
              {
                width: `${(loop.volume ?? 1) * 100}%`,
                backgroundColor: rowColor,
                opacity: isFocused ? 0.92 : 0.58,
              },
            ]}
          />
        )}
      </TouchableOpacity>
    </View>
  );
}

export default function StackedTimeline({
  loops,
  masterDuration,
  beatsPerLoop,
  focusedLoopId,
  onFocusLoop,
  onEditLoop,
  onToggleMute,
  onRerecordLoop,
  onRemoveLoop,
  onBracketChange,
  maxVisibleRows = VISIBLE_ROWS,
}: StackedTimelineProps) {
  const colors = useColors();
  const { width: screenW } = useWindowDimensions();
  const waveW = Math.max(80, screenW - LABEL_W - 28);

  const { subscribePlayback } = useLoops();

  const playheadX = useSharedValue(-1);
  const mdRef = useRef(masterDuration);
  mdRef.current = masterDuration;

  useEffect(() => {
    const unsub = subscribePlayback((pos) => {
      const md = mdRef.current;
      if (!md || md <= 0) {
        playheadX.value = -1;
        return;
      }
      // Direct assignment — a 120ms timing on a 100ms tick queues
      // overlapping animations; the tick itself is the motion.
      playheadX.value = LABEL_W + (pos / md) * waveW;
    });
    return unsub;
  }, [subscribePlayback, waveW]);

  const playheadStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: playheadX.value }],
    opacity: playheadX.value < 0 ? 0 : 1,
  }));

  const handleRowFocus = useCallback(
    (id: string) => {
      Haptics.selectionAsync().catch(() => {});
      if (id === focusedLoopId) {
        onEditLoop(id);
      } else {
        onFocusLoop(id);
      }
    },
    [focusedLoopId, onFocusLoop, onEditLoop]
  );

  const handleRowEdit = useCallback(
    (id: string) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      onFocusLoop(id);
      onEditLoop(id);
    },
    [onFocusLoop, onEditLoop]
  );

  // Root loop (layerIndex 0) anchors the bottom.
  const ordered = useMemo(() => [...loops].sort((a, b) => a.layerIndex - b.layerIndex), [loops]);
  const topToBottom = useMemo(() => [...ordered].reverse(), [ordered]);
  const focusedLoop = useMemo(
    () => ordered.find((l) => l.id === focusedLoopId) ?? ordered[ordered.length - 1] ?? null,
    [ordered, focusedLoopId]
  );
  const trackCount = topToBottom.length;
  const totalH = Math.max(0, trackCount * (ROW_H + ROW_GAP) - (trackCount > 0 ? ROW_GAP : 0));
  const capRows = Math.max(1, maxVisibleRows);
  const visibleRows = Math.min(trackCount, capRows);
  const viewportH = Math.max(0, visibleRows * (ROW_H + ROW_GAP) - (visibleRows > 0 ? ROW_GAP : 0));
  const showFooter = !!focusedLoop && !!onRemoveLoop;

  return (
    <View
      testID="stacked-timeline"
      style={[styles.container, { height: viewportH + 12 + (showFooter ? FOOTER_H : 0) }]}
    >
      <ScrollView
        style={{ height: viewportH, maxHeight: viewportH }}
        contentContainerStyle={{ height: totalH }}
        showsVerticalScrollIndicator={trackCount > capRows}
        bounces={false}
      >
        <View style={{ height: totalH }}>
          {/* Playhead sweeps across every row — inside the scroll content
              so it stays registered with its rows */}
          <View style={[styles.playheadLayer, { height: totalH }]} pointerEvents="none">
            <Animated.View
              style={[styles.playhead, playheadStyle]}
            />
          </View>

          {topToBottom.map((loop, i) => {
            const isMaster = loop.layerIndex === 0;
            const isFocused = focusedLoop?.id === loop.id;
            // Master holds BLUE (#6fb4ce); non-masters deterministically rotate ROT in declaration order
            const rowColor = layerChipColor(loop.layerIndex);
            const dimmed = loop.muted;

            return (
              <View key={loop.id} style={[styles.rowWrap, { marginTop: i === 0 ? 0 : ROW_GAP }]}>
                <TrackRow
                  loop={loop}
                  isMaster={isMaster}
                  isFocused={isFocused}
                  rowColor={rowColor}
                  dimmed={dimmed}
                  waveW={waveW}
                  beatsPerLoop={beatsPerLoop}
                  masterDuration={masterDuration}
                  onFocus={handleRowFocus}
                  onEdit={handleRowEdit}
                  onToggleMute={onToggleMute}
                  onBracketChange={onBracketChange}
                  colors={colors}
                />
              </View>
            );
          })}
        </View>
      </ScrollView>

      {showFooter && focusedLoop && onRemoveLoop && (
        <View style={styles.footerRow}>
          <View style={styles.focusTag}>
            <View
              style={[
                styles.focusDot,
                { backgroundColor: layerChipColor(focusedLoop.layerIndex) },
              ]}
            />
            <Text style={[styles.focusTxt, { fontFamily: font.medium, color: colors.foreground }]}>
              {`L${focusedLoop.layerIndex + 1}`}
            </Text>
          </View>

          <View style={styles.footerActions}>
            {onRerecordLoop && (
              <TouchableOpacity
                testID="rerecord-focused-layer"
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  onRerecordLoop(focusedLoop.id);
                }}
                style={[
                  styles.footerBtn,
                  {
                    borderColor: `${BLUE}66`,
                    backgroundColor: `${BLUE_DEEP}3A`,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Rerecord focused layer ${focusedLoop.layerIndex + 1}`}
                hitSlop={4}
              >
                <Ionicons name="refresh-outline" size={14} color={BLUE} />
                <Text style={[styles.footerBtnTxt, { fontFamily: font.medium, color: BLUE }]}>
                  rerecord
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              testID="edit-focused-layer"
              onPress={() => handleRowEdit(focusedLoop.id)}
              style={[
                styles.footerBtn,
                {
                  borderColor: colors.border,
                  backgroundColor: `${BLUE_DEEP}2E`,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Re-edit focused layer ${focusedLoop.layerIndex + 1}`}
              hitSlop={4}
            >
              <Ionicons name="options-outline" size={14} color={colors.foreground} />
              <Text style={[styles.footerBtnTxt, { fontFamily: font.medium, color: colors.foreground }]}>
                trim
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              testID="delete-focused-layer"
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                onRemoveLoop(focusedLoop.id);
              }}
              style={[
                styles.trashBtn,
                {
                  borderColor: `${ROT[5]}66`,
                  backgroundColor: `${ROT[5]}18`,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Delete focused layer ${focusedLoop.layerIndex + 1}`}
              hitSlop={6}
            >
              <Ionicons name="trash-outline" size={15} color={ROT[5]} />
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    paddingHorizontal: 14,
    paddingVertical: 6,
    position: "relative",
    backgroundColor: METAL.coreBg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: METAL.coreBorder,
  },
  playheadLayer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
  },
  playhead: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 2,
    borderRadius: 1,
    backgroundColor: BLUE,
    shadowColor: BLUE,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 8,
  },
  rowWrap: {
    flexDirection: "row",
    alignItems: "center",
  },
  rowTouch: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  labelCol: {
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingRight: 6,
  },
  badge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeNum: { fontSize: 12 },
  smRow: { flexDirection: "row", gap: 3 },
  smBtn: {
    width: 26,
    height: 18,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  smTxt: { fontSize: 11, letterSpacing: 0.4 },
  wave: {
    height: ROW_H,
    position: "relative",
    overflow: "hidden",
  },
  volLine: {
    position: "absolute",
    bottom: 1,
    left: 0,
    height: 2,
    borderRadius: 1,
  },
  footerRow: {
    height: FOOTER_H,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 5,
  },
  focusTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  focusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  focusTxt: {
    fontSize: 13,
    letterSpacing: 0.4,
  },
  footerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  footerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    height: 28,
    borderRadius: 7,
    borderWidth: StyleSheet.hairlineWidth,
  },
  footerBtnTxt: {
    fontSize: 12,
    letterSpacing: 0.4,
  },
  trashBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
    height: 28,
    borderRadius: 7,
    borderWidth: 1,
  },
  trashTxt: {
    fontSize: 12,
    letterSpacing: 0.4,
  },
});

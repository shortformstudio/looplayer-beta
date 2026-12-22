import React, { useEffect } from "react";
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useColors } from "@/hooks/useColors";
import { BLUE, BLUE_DEEP, METAL, ON_TEXT } from "@/constants/colors";
import { font } from "@/constants/typography";
import ArmRing from "@/components/ArmRing";

/**
 * Transport — Unified 4-action reactive bottom control bar:
 *   [ RECORD ]   [ PLAY / PAUSE ]   [ SAVE ]   [ EXPORT ]
 *
 * - Record button is a robust, spring-reactive hardware pad that morphs
 *   smoothly across idle → armed (beat countdown + closing ring) → recording
 *   (pulsing coral core + stop square + downbeat flash) → full.
 * - Play/Pause, Save, and Export sit cleanly alongside it in one balanced
 *   4-control deck with crisp, readable 13px labels.
 *
 * Preserves testIDs: record-button, transport-toggle, save-menu-btn, export-bar-btn.
 */

interface TransportProps {
  isRecording: boolean;
  isArmed: boolean;
  isFinalized: boolean;
  isGlobalPlaying: boolean;
  loopsLength: number;
  maxLoops: number;
  armRemainingFrac: number;
  beatsPerLoop: number;
  beatFlashKey?: number;
  disabled?: boolean;
  onPrimary: () => void;
  onTogglePlayback: () => void;
  onSave?: () => void;
  onExport?: () => void;
}

export default function Transport({
  isRecording,
  isArmed,
  isFinalized,
  isGlobalPlaying,
  loopsLength,
  maxLoops,
  armRemainingFrac,
  beatsPerLoop,
  beatFlashKey = 0,
  disabled = false,
  onPrimary,
  onTogglePlayback,
  onSave,
  onExport,
}: TransportProps) {
  const colors = useColors();

  const isFull = loopsLength >= maxLoops && !isRecording && !isArmed;
  const recordDisabled = disabled || isFinalized || isFull;
  const hasLoops = loopsLength > 0;
  const canTogglePlay = hasLoops && !isRecording && !isArmed;
  const canSaveOrExport = hasLoops && !isRecording && !isArmed;

  const safeBeats = Math.max(1, Math.min(32, Math.round(beatsPerLoop) || 4));
  const beatsLeft = isArmed ? Math.max(1, Math.ceil(armRemainingFrac * safeBeats)) : 0;

  // ── Reactive press & state animations for the Record pad ───────────────
  const pressScale = useSharedValue(1);
  const pulseOpacity = useSharedValue(0);
  const pulseScale = useSharedValue(1);

  useEffect(() => {
    if (isRecording) {
      pulseOpacity.value = withRepeat(
        withSequence(
          withTiming(0.75, { duration: 420, easing: Easing.out(Easing.quad) }),
          withTiming(0.18, { duration: 420, easing: Easing.in(Easing.quad) })
        ),
        -1,
        true
      );
      pulseScale.value = withRepeat(
        withSequence(withTiming(1.16, { duration: 420 }), withTiming(1.02, { duration: 420 })),
        -1,
        true
      );
    } else if (isArmed) {
      pulseOpacity.value = withRepeat(
        withSequence(withTiming(0.65, { duration: 360 }), withTiming(0.15, { duration: 360 })),
        -1,
        true
      );
      pulseScale.value = withTiming(1.12, { duration: 200 });
    } else if (!recordDisabled && loopsLength === 0) {
      pulseOpacity.value = withRepeat(
        withSequence(withTiming(0.42, { duration: 1100 }), withTiming(0.08, { duration: 1100 })),
        -1,
        true
      );
      pulseScale.value = withRepeat(
        withSequence(withTiming(1.12, { duration: 1100 }), withTiming(1.0, { duration: 1100 })),
        -1,
        true
      );
    } else {
      pulseOpacity.value = withTiming(0, { duration: 200 });
      pulseScale.value = withTiming(1, { duration: 200 });
    }
  }, [isRecording, isArmed, recordDisabled, loopsLength, pulseOpacity, pulseScale]);

  // Downbeat flash while recording
  useEffect(() => {
    if (beatFlashKey === 0 || !isRecording) return;
    pulseScale.value = withSequence(
      withTiming(1.22, { duration: 80 }),
      withTiming(1.04, { duration: 280 })
    );
  }, [beatFlashKey, isRecording, pulseScale]);

  const recordAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));

  const haloAnimStyle = useAnimatedStyle(() => ({
    opacity: pulseOpacity.value,
    transform: [{ scale: pulseScale.value }],
  }));

  const recAccent = isArmed
    ? colors.armedYellow
    : isRecording
      ? colors.recordRed
      : colors.recordRed;

  const recLabel = isRecording
    ? "stop"
    : isArmed
      ? `${beatsLeft}`
      : isFull
        ? "full"
        : "record";

  const handleRecordPress = () => {
    if (recordDisabled) return;
    Haptics.impactAsync(
      isRecording ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Medium
    ).catch(() => {});
    onPrimary();
  };

  return (
    <View testID="bottom-control-bar" style={t.bar}>
      {/* 1. REACTIVE RECORD PAD */}
      <View style={t.slot}>
        <View style={t.recWrap}>
          {isArmed && <ArmRing remainingFrac={armRemainingFrac} beats={safeBeats} />}
          <Animated.View
            pointerEvents="none"
            style={[
              t.recHalo,
              {
                borderColor: recAccent,
                backgroundColor: `${recAccent}18`,
              },
              haloAnimStyle,
            ]}
          />
          <Pressable
            testID="record-button"
            onPress={handleRecordPress}
            onPressIn={() => {
              if (!recordDisabled) {
                pressScale.value = withSpring(0.9, { damping: 14, stiffness: 320 });
              }
            }}
            onPressOut={() => {
              pressScale.value = withSpring(1, { damping: 12, stiffness: 260 });
            }}
            disabled={recordDisabled}
            accessibilityRole="button"
            accessibilityLabel={
              isRecording
                ? "Stop recording"
                : isArmed
                  ? "Cancel armed recording"
                  : isFull
                    ? "Stack full"
                    : "Record"
            }
            accessibilityState={{ disabled: recordDisabled }}
            style={{ opacity: recordDisabled ? 0.35 : 1 }}
          >
            <Animated.View
              style={[
                t.recBtn,
                recordAnimStyle,
                {
                  borderColor: isRecording || isArmed ? recAccent : METAL.dialBorder,
                  backgroundColor: isRecording
                    ? `${colors.recordRed}2E`
                    : isArmed
                      ? `${colors.armedYellow}26`
                      : METAL.metal1,
                },
              ]}
            >
              {isArmed ? (
                <Text style={[t.countdownNum, { fontFamily: font.mono, color: colors.armedYellow }]}>
                  {beatsLeft}
                </Text>
              ) : isRecording ? (
                <View style={[t.stopSquare, { backgroundColor: colors.recordRed }]} />
              ) : (
                <View style={[t.recDot, { backgroundColor: colors.recordRed }]} />
              )}
            </Animated.View>
          </Pressable>
        </View>
        <Text
          style={[
            t.label,
            {
              fontFamily: font.medium,
              color: isRecording ? colors.recordRed : isArmed ? colors.armedYellow : ON_TEXT,
            },
          ]}
        >
          {recLabel}
        </Text>
      </View>

      {/* 2. PLAY / PAUSE */}
      <TouchableOpacity
        testID="transport-toggle"
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          onTogglePlayback();
        }}
        disabled={!canTogglePlay}
        activeOpacity={0.78}
        style={[
          t.actionBtn,
          {
            borderColor: canTogglePlay && isGlobalPlaying ? BLUE : METAL.border,
            backgroundColor:
              canTogglePlay && isGlobalPlaying ? "rgba(111,180,206,0.20)" : "rgba(14,59,110,0.22)",
            opacity: canTogglePlay ? 1 : 0.35,
          },
        ]}
        accessibilityRole="button"
        accessibilityLabel={isGlobalPlaying ? "Pause" : "Play"}
        accessibilityState={{ disabled: !canTogglePlay }}
      >
        <Ionicons
          name={isGlobalPlaying ? "pause" : "play"}
          size={24}
          color={canTogglePlay && isGlobalPlaying ? ON_TEXT : colors.foreground}
        />
        <Text
          style={[
            t.label,
            {
              fontFamily: font.medium,
              color: canTogglePlay && isGlobalPlaying ? ON_TEXT : colors.foreground,
            },
          ]}
        >
          {isGlobalPlaying ? "pause" : "play"}
        </Text>
      </TouchableOpacity>

      {/* 3. SAVE */}
      <TouchableOpacity
        testID="save-menu-btn"
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          onSave?.();
        }}
        disabled={!canSaveOrExport || !onSave}
        activeOpacity={0.78}
        style={[
          t.actionBtn,
          {
            borderColor: canSaveOrExport ? METAL.line : METAL.border,
            backgroundColor: "rgba(14,59,110,0.22)",
            opacity: canSaveOrExport && onSave ? 1 : 0.35,
          },
        ]}
        accessibilityRole="button"
        accessibilityLabel="Save project"
        accessibilityState={{ disabled: !canSaveOrExport || !onSave }}
      >
        <Ionicons name="save-outline" size={23} color={colors.foreground} />
        <Text style={[t.label, { fontFamily: font.medium, color: colors.foreground }]}>
          save
        </Text>
      </TouchableOpacity>

      {/* 4. EXPORT */}
      <TouchableOpacity
        testID="export-bar-btn"
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          onExport?.();
        }}
        disabled={!canSaveOrExport || !onExport}
        activeOpacity={0.78}
        style={[
          t.actionBtn,
          {
            borderColor: canSaveOrExport ? BLUE : METAL.border,
            backgroundColor: canSaveOrExport ? `${BLUE_DEEP}66` : "rgba(14,59,110,0.22)",
            opacity: canSaveOrExport && onExport ? 1 : 0.35,
          },
        ]}
        accessibilityRole="button"
        accessibilityLabel="Export project"
        accessibilityState={{ disabled: !canSaveOrExport || !onExport }}
      >
        <Ionicons name="share-outline" size={23} color={canSaveOrExport ? BLUE : colors.foreground} />
        <Text
          style={[
            t.label,
            {
              fontFamily: font.medium,
              color: canSaveOrExport ? ON_TEXT : colors.foreground,
            },
          ]}
        >
          export
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const t = StyleSheet.create({
  bar: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  slot: {
    flex: 1.15,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  recWrap: {
    width: 72,
    height: 72,
    alignItems: "center",
    justifyContent: "center",
  },
  recHalo: {
    position: "absolute",
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2,
  },
  recBtn: {
    width: 62,
    height: 62,
    borderRadius: 31,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: METAL.field,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.7,
    shadowRadius: 8,
    elevation: 5,
  },
  recDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  stopSquare: {
    width: 22,
    height: 22,
    borderRadius: 4,
  },
  countdownNum: {
    fontSize: 24,
    fontWeight: "600",
  },
  actionBtn: {
    flex: 1,
    height: 64,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  label: {
    fontSize: 13,
    letterSpacing: 0.4,
    textTransform: "lowercase",
  },
});

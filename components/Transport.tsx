import React, { useEffect } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { useColors } from "@/hooks/useColors";
import { METAL } from "@/constants/colors";
import { font } from "@/constants/typography";
import ArmRing from "@/components/ArmRing";

/**
 * Transport — one intelligent workflow, glass.
 *
 * A single primary orb morphs through the whole performance:
 *   begin → stop → record → cancel → stop → play …
 * and a lightweight glass satellite handles pause/play of the stack.
 * The armed countdown lives inside the orb (beat numeral + closing ring
 * + beat pips) so the wait is felt in the hand, not read in a caption.
 *
 * testIDs preserved: record-button (primary), transport-toggle (satellite).
 */

type OrbKind = "begin" | "record" | "stop" | "cancel" | "play" | "pause" | "full";

function OrbGlyph({ kind, color }: { kind: OrbKind; color: string }) {
  if (kind === "stop") {
    return <View style={[glyph.square, { backgroundColor: color }]} />;
  }
  if (kind === "full") {
    return <View style={[glyph.ring, { borderColor: color }]} />;
  }
  if (kind === "play") {
    return <View style={[glyph.triangle, { borderLeftColor: color }]} />;
  }
  if (kind === "pause") {
    return (
      <View style={glyph.bars}>
        <View style={[glyph.bar, { backgroundColor: color }]} />
        <View style={[glyph.bar, { backgroundColor: color }]} />
      </View>
    );
  }
  // begin + record + cancel share the dot — color carries the meaning.
  return <View style={[glyph.dot, { backgroundColor: color }]} />;
}

const glyph = StyleSheet.create({
  dot: { width: 20, height: 20, borderRadius: 10 },
  ring: { width: 20, height: 20, borderRadius: 10, borderWidth: 2 },
  square: { width: 18, height: 18, borderRadius: 3 },
  triangle: {
    width: 0, height: 0, marginLeft: 4,
    borderTopWidth: 10, borderTopColor: "transparent",
    borderBottomWidth: 10, borderBottomColor: "transparent",
    borderLeftWidth: 17,
  },
  bars: { flexDirection: "row", gap: 5 },
  bar: { width: 6, height: 19, borderRadius: 2 },
});

interface TransportProps {
  isRecording: boolean;
  isArmed: boolean;
  isFinalized: boolean;
  isGlobalPlaying: boolean;
  loopsLength: number;
  maxLoops: number;
  armRemainingFrac: number;
  beatsPerLoop: number;
  /** Increments on each master downbeat while recording — orb flash. */
  beatFlashKey?: number;
  disabled?: boolean;
  onPrimary: () => void;
  onTogglePlayback: () => void;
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
}: TransportProps) {
  const colors = useColors();

  // ── Workflow state — one orb, six faces ─────────────────────────────
  let kind: OrbKind;
  if (isFinalized) kind = isGlobalPlaying ? "pause" : "play";
  else if (isRecording) kind = "stop";
  else if (isArmed) kind = "cancel";
  else if (loopsLength === 0) kind = "begin";
  else if (loopsLength >= maxLoops) kind = "full";
  else kind = isGlobalPlaying ? "record" : "play";

  const label =
    kind === "begin" ? "begin"
    : kind === "record" ? "record"
    : kind === "stop" ? "stop"
    : kind === "cancel" ? "cancel"
    : kind;

  const accent =
    kind === "stop" || kind === "begin" || kind === "record" ? colors.recordRed
    : kind === "cancel" ? colors.armedYellow
    : colors.primary;

  // ── Countdown ─────────────────────────────────────────────────────────
  const safeBeats = Math.max(1, Math.min(32, Math.round(beatsPerLoop) || 4));
  const beatsLeft = isArmed ? Math.max(1, Math.ceil(armRemainingFrac * safeBeats)) : 0;
  const elapsed = safeBeats - beatsLeft;

  // ── Breathing: invitation halo when empty, gold breath while armed ────
  const haloOpacity = useSharedValue(0);
  const haloScale = useSharedValue(1);
  const invite = loopsLength === 0 && !isRecording && !isArmed && !isFinalized;
  useEffect(() => {
    if (invite) {
      haloOpacity.value = withRepeat(
        withSequence(withTiming(0.5, { duration: 1100 }), withTiming(0.12, { duration: 1100 })),
        -1, true
      );
      haloScale.value = withRepeat(
        withSequence(withTiming(1.18, { duration: 1100 }), withTiming(1.02, { duration: 1100 })),
        -1, true
      );
    } else if (isArmed) {
      haloOpacity.value = withRepeat(
        withSequence(withTiming(0.55, { duration: 650 }), withTiming(0.15, { duration: 650 })),
        -1, true
      );
      haloScale.value = withTiming(1.1, { duration: 250 });
    } else {
      haloOpacity.value = withTiming(0, { duration: 250 });
      haloScale.value = withTiming(1, { duration: 250 });
    }
  }, [invite, isArmed, haloOpacity, haloScale]);

  const haloStyle = useAnimatedStyle(() => ({
    opacity: haloOpacity.value,
    transform: [{ scale: haloScale.value }],
  }));

  // Downbeat flash while recording — the orb kisses gold on every master
  // downbeat so the performer stays anchored to the grid.
  useEffect(() => {
    if (beatFlashKey === 0 || !isRecording) return;
    haloScale.value = 1;
    haloOpacity.value = withSequence(
      withTiming(0.85, { duration: 90 }),
      withTiming(0, { duration: 420 })
    );
  }, [beatFlashKey, isRecording, haloOpacity, haloScale]);

  const handlePrimary = () => {
    Haptics.impactAsync(
      isRecording ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Medium
    ).catch(() => {});
    onPrimary();
  };

  const showSatellite = loopsLength > 0 && !isRecording && !isArmed && !isFinalized;

  return (
    <View style={t.cluster}>
      <View style={t.orbColumn}>
        {/* Beat pips — the grid, made countable while waiting */}
        {isArmed && (
          <View style={t.pips} accessibilityLabel={`${beatsLeft} beats until recording`}>
            {Array.from({ length: safeBeats }, (_, i) => (
              <View
                key={i}
                style={[
                  t.pip,
                  {
                    backgroundColor: i < elapsed ? colors.armedYellow : colors.muted,
                    opacity: i < elapsed ? 1 : 0.5,
                  },
                ]}
              />
            ))}
          </View>
        )}
        <View style={t.orbWrap}>
          {isArmed && <ArmRing remainingFrac={armRemainingFrac} beats={safeBeats} />}
          <Animated.View
            pointerEvents="none"
            style={[t.halo, { borderColor: isRecording || isArmed ? colors.primary : colors.secondary }, haloStyle]}
          />
          <TouchableOpacity
            testID="record-button"
            onPress={handlePrimary}
            disabled={disabled}
            activeOpacity={0.8}
            style={[t.orb, { opacity: disabled ? 0.3 : 1 }]}
            accessibilityRole="button"
            accessibilityLabel={
              kind === "stop" ? "Stop recording"
              : kind === "cancel" ? "Cancel armed recording"
              : kind === "play" ? "Play the loop stack"
              : kind === "pause" ? "Pause the loop stack"
              : kind === "begin" ? "Begin the first loop"
              : kind === "full" ? "The stack is full — save to keep it"
              : "Record the next layer"
            }
            accessibilityState={{ disabled }}
          >
            <View
              style={[
                t.face,
                {
                  borderColor: METAL.dialBorder,
                  backgroundColor: METAL.metal1,
                  // @ts-ignore web backdrop-filter
                  backdropFilter: undefined,
                },
              ]}
            >
              <View
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  {
                    borderRadius: 39,
                    borderWidth: 1,
                    borderColor: `${accent}55`,
                  },
                ]}
              />
              {isArmed ? (
                <Text style={[t.numeral, { fontFamily: font.thin, color: colors.armedYellow }]}>
                  {beatsLeft}
                </Text>
              ) : (
                <OrbGlyph kind={kind} color={accent} />
              )}
            </View>
          </TouchableOpacity>
        </View>
        <Text style={[t.orbLabel, { fontFamily: font.thin, color: colors.mutedForeground }]}>
          {label}
        </Text>
      </View>

      {/* Satellite — the stack's pause/play, glass and quiet */}
      {showSatellite && (
        <TouchableOpacity
          testID="transport-toggle"
          onPress={onTogglePlayback}
          activeOpacity={0.8}
          style={[t.sat, { borderColor: colors.border }]}
          accessibilityRole="button"
          accessibilityLabel={isGlobalPlaying ? "Pause the loop stack" : "Play the loop stack"}
        >
          <OrbGlyph kind={isGlobalPlaying ? "pause" : "play"} color={colors.foreground} />
          <Text style={[t.satLabel, { fontFamily: font.thin, color: colors.mutedForeground }]}>
            {isGlobalPlaying ? "pause" : "play"}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const t = StyleSheet.create({
  cluster: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 18,
  },
  orbColumn: {
    alignItems: "center",
    gap: 6,
  },
  pips: {
    flexDirection: "row",
    gap: 5,
    height: 8,
    alignItems: "center",
  },
  pip: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  orbWrap: {
    width: 116,
    height: 116,
    alignItems: "center",
    justifyContent: "center",
  },
  halo: {
    position: "absolute",
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 1.5,
  },
  orb: {
    width: 78,
    height: 78,
    alignItems: "center",
    justifyContent: "center",
  },
  face: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: METAL.field,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.7,
    shadowRadius: 8,
    elevation: 4,
  },
  numeral: {
    fontSize: 26,
    letterSpacing: 1,
  },
  orbLabel: {
    fontSize: 9,
    letterSpacing: 2,
  },
  sat: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    backgroundColor: "rgba(14,59,110,0.22)",
  },
  satLabel: {
    fontSize: 10,
    letterSpacing: 2,
  },
});

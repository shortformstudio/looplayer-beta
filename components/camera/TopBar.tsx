import React, { useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useColors } from "@/hooks/useColors";
import { font } from "@/constants/typography";
import { formatDuration, loopPositionLabel } from "@/lib/loopModel";

function TopBtn({
  onPress,
  onLongPress,
  name,
  color,
  label,
}: {
  onPress: () => void;
  onLongPress?: () => void;
  name: keyof typeof Ionicons.glyphMap;
  color: string;
  label: string;
  caption?: string;
}) {
  const colors = useColors();
  return (
    <TouchableOpacity
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={[topS.btn, { borderColor: colors.border }]}
    >
      <Ionicons name={name} size={19} color={color} />
    </TouchableOpacity>
  );
}
const topS = StyleSheet.create({
  btn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});

export function CameraTopBar({
  topPad,
  loopsLength,
  maxLoops,
  masterDuration,
  beatsPerLoop,
  phase,
  recordingDuration,
  isFinalized,
  clearAll,
  setShowExport,
  setShowSlots,
  setShowBeats,
  setFacing,
  handleExit,
  bpm,
  showSave,
  onSave,
  canUndo = false,
  undoLabel = null,
  onUndo,
  audioOnly = false,
  workflowMode = "guided",
}: {
  topPad: number;
  loopsLength: number;
  maxLoops: number;
  masterDuration: number | null;
  beatsPerLoop: number;
  phase: string;
  recordingDuration: number;
  isFinalized: boolean;
  clearAll: () => void;
  setShowExport: (v: boolean) => void;
  setShowSlots: (v: boolean) => void;
  setShowBeats: (v: boolean) => void;
  setFacing: (fn: (p: "front" | "back") => "front" | "back") => void;
  handleExit: () => void;
  bpm: number | null;
  showSave: boolean;
  onSave: () => void;
  canUndo?: boolean;
  undoLabel?: string | null;
  onUndo?: () => void;
  audioOnly?: boolean;
  workflowMode?: "guided" | "freeplay";
}) {
  const colors = useColors();
  const isRecording = phase === "recording";
  const isArmed = phase === "armed";

  // Hold-to-clear — the trash can only fires on a deliberate second tap
  // within three seconds. One thumb-slip can no longer end a composition.
  const [clearArmed, setClearArmed] = useState(false);
  const clearTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const doClear = () => {
    const fire = () => clearAll();
    // @ts-ignore web confirm
    if (typeof window !== "undefined" && window.confirm) {
      if (window.confirm("Remove all loops and reset?")) fire();
    } else {
      const { Alert } = require("react-native");
      Alert.alert("Clear Project", "Remove all loops and reset?", [
        { text: "Cancel", style: "cancel" },
        { text: "Clear", style: "destructive", onPress: fire },
      ]);
    }
  };
  const handleClearPress = () => {
    if (!clearArmed) {
      setClearArmed(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      if (clearTimer.current) clearTimeout(clearTimer.current);
      clearTimer.current = setTimeout(() => setClearArmed(false), 3000);
      return;
    }
    if (clearTimer.current) clearTimeout(clearTimer.current);
    setClearArmed(false);
    doClear();
  };

  return (
    <View style={[styles.topBar, { paddingTop: topPad + 8, zIndex: 25 }]}>
      <View style={styles.topSide}>
        <TopBtn
          name="chevron-back"
          color={colors.foreground}
          label="Go back"
          caption="back"
          onPress={handleExit}
        />
        {loopsLength > 0 && (
          <View style={styles.savedRow}>
            <Text style={[styles.layerCount, { fontFamily: font.thin, color: colors.foreground }]}>
              {loopsLength}/{maxLoops}
            </Text>
            <View style={[styles.savedDot, { backgroundColor: colors.primary }]} />
          </View>
        )}
      </View>

      <View style={styles.topCenter}>
        {!isRecording && !isArmed && loopsLength === 0 && (
          <Text style={[styles.wordmark, { fontFamily: font.thin, color: colors.primary }]}>looplayer</Text>
        )}
        {isRecording && (
          <Text
            style={[
              styles.timer,
              { fontFamily: font.thin, color: colors.foreground },
            ]}
          >
            {masterDuration
              ? loopPositionLabel(recordingDuration, masterDuration, beatsPerLoop).toLowerCase()
              : formatDuration(recordingDuration)}
          </Text>
        )}
        {isArmed && (
          <Text style={[styles.armedLabel, { fontFamily: font.thin, color: colors.armedYellow }]}>armed · waiting</Text>
        )}
      </View>

      <View style={styles.topRight}>
        {loopsLength > 0 && masterDuration && (
          <TouchableOpacity
            onPress={() => setShowBeats(true)}
            style={styles.bpmBox}
            accessibilityRole="button"
            accessibilityLabel={`${bpm ?? "—"} bpm, ${beatsPerLoop} beats per loop — tap to change the beat grid`}
          >
            <Text style={[styles.bpmVal, { fontFamily: font.mono, color: colors.primary }]}>{bpm ?? "—"}</Text>
            <Text style={[styles.bpmLabel, { fontFamily: font.medium, color: colors.mutedForeground }]}>BPM</Text>
          </TouchableOpacity>
        )}
        {!isRecording && !isArmed && canUndo && onUndo && (
          <TouchableOpacity
            testID="undo-btn"
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              onUndo();
            }}
            accessibilityRole="button"
            accessibilityLabel={undoLabel ?? "Undo last action"}
            hitSlop={8}
            style={[topS.btn, { borderColor: colors.primary }]}
          >
            <Ionicons name="arrow-undo-outline" size={18} color={colors.primary} />
          </TouchableOpacity>
        )}
        {!isRecording && !isArmed && (
          <TopBtn
            name="layers-outline"
            color={colors.foreground}
            label="Song slots"
            onPress={() => {
              setShowSlots(true);
            }}
          />
        )}
        {!isRecording && !isArmed && loopsLength > 0 && (
          <TopBtn
            name="trash-outline"
            color={clearArmed ? colors.recordRed : colors.mutedForeground}
            label={clearArmed ? "Tap again to clear the project" : "Clear project — tap twice"}
            onPress={handleClearPress}
          />
        )}
        {!isRecording && !isArmed && loopsLength === 0 && !audioOnly && (
          <TopBtn
            name="camera-reverse-outline"
            color={colors.foreground}
            label="Flip camera"
            onPress={() => {
              setFacing((f) => (f === "back" ? "front" : "back"));
            }}
          />
        )}
      </View>
      {/* Finalized banner — its own lane beneath the top bar, never
          overprinted on live readouts. */}
      {!isRecording && !isArmed && isFinalized && (
        <View style={[styles.finLane, { top: topPad + 66 }]} pointerEvents="none">
          <View style={[styles.finPill, { borderColor: colors.primary }]}>
            <Text style={[styles.finTxt, { fontFamily: font.thin, color: colors.primary }]}>finalized</Text>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "flex-start",
    paddingHorizontal: 12,
    paddingBottom: 10,
  },
  topSide: { flexShrink: 0, flexDirection: "row", alignItems: "flex-start", gap: 6 },
  topCenter: { flex: 1, alignItems: "center", minWidth: 0 },
  topRight: { flexShrink: 1, flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 5 },
  wordmark: { fontSize: 16, letterSpacing: 4 },
  timer: { fontSize: 16, letterSpacing: 1.5 },
  armedLabel: { fontSize: 14, letterSpacing: 2 },
  finLane: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
  },
  finPill: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  finTxt: { fontSize: 11, letterSpacing: 2 },
  savedRow: { flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 8 },
  savedDot: { width: 6, height: 6, borderRadius: 3 },
  layerCount: { fontSize: 15, letterSpacing: 0.6 },
  bpmBox: { alignItems: "center", paddingTop: 2, paddingHorizontal: 4 },
  bpmVal: { fontSize: 17, lineHeight: 19 },
  bpmLabel: { fontSize: 10, letterSpacing: 1 },
});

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
  caption,
}: {
  onPress: () => void;
  onLongPress?: () => void;
  name: keyof typeof Ionicons.glyphMap;
  color: string;
  label: string;
  caption: string;
}) {
  const colors = useColors();
  return (
    <View style={topS.wrap}>
      <TouchableOpacity
        onPress={onPress}
        onLongPress={onLongPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={8}
        style={[topS.btn, { borderColor: colors.border }]}
      >
        <Ionicons name={name} size={17} color={color} />
      </TouchableOpacity>
      <Text style={[topS.cap, { fontFamily: font.thin, color: colors.mutedForeground }]}>
        {caption}
      </Text>
    </View>
  );
}
const topS = StyleSheet.create({
  wrap: {
    alignItems: "center",
    gap: 2,
    minWidth: 34,
  },
  cap: {
    fontSize: 6.5,
    letterSpacing: 1,
  },
  btn: {
    width: 32,
    height: 32,
    borderRadius: 16,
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
          color="rgba(255,255,255,0.7)"
          label="Go back"
          caption="back"
          onPress={handleExit}
        />
        {loopsLength > 0 && (
          <View style={styles.savedRow}>
            <Text style={[styles.layerCount, { fontFamily: font.thin, color: "rgba(255,255,255,0.65)" }]}>
              {loopsLength}/{maxLoops}
            </Text>
            <View style={[styles.savedDot, { backgroundColor: colors.primary }]} />
          </View>
        )}
      </View>

      <View style={styles.topCenter}>
        {!isRecording && !isArmed && loopsLength === 0 && (
          <Text style={[styles.wordmark, { fontFamily: font.thin, color: "#fff" }]}>looplayer</Text>
        )}
        {isRecording && (
          <Text
            style={[
              styles.timer,
              { fontFamily: font.thin, color: "rgba(255,255,255,0.55)" },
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
            <Text style={[styles.bpmLabel, { fontFamily: font.thin, color: "rgba(255,255,255,0.6)" }]}>BPM</Text>
          </TouchableOpacity>
        )}
        {showSave && (
          <TopBtn
            name="save-outline"
            color="rgba(255,255,255,0.65)"
            label="Save project and go to menu"
            caption="save"
            onPress={onSave}
          />
        )}
        {loopsLength > 0 && (
          <TopBtn
            name="share-outline"
            color="rgba(255,255,255,0.65)"
            label="Export project"
            caption="export"
            onPress={() => {
              setShowExport(true);
            }}
          />
        )}
        {!isRecording && !isArmed && (
          <TopBtn
            name="layers-outline"
            color="rgba(255,255,255,0.65)"
            label="Song slots"
            caption="slots"
            onPress={() => {
              setShowSlots(true);
            }}
          />
        )}
        {!isRecording && !isArmed && loopsLength > 0 && (
          <TopBtn
            name="trash-outline"
            color={clearArmed ? colors.accent : "rgba(255,255,255,0.45)"}
            label={clearArmed ? "Tap again to clear the project" : "Clear project — tap twice"}
            caption={clearArmed ? "sure?" : "clear"}
            onPress={handleClearPress}
          />
        )}
        {!isRecording && !isArmed && loopsLength === 0 && (
          <TopBtn
            name="camera-reverse-outline"
            color="rgba(255,255,255,0.7)"
            label="Flip camera"
            caption="flip"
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
  topSide: { flex: 1, flexDirection: "row", alignItems: "flex-start", gap: 10 },
  topCenter: { flex: 2, alignItems: "center" },
  topRight: { flex: 1, flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 8 },
  wordmark: { fontSize: 13, letterSpacing: 6 },
  timer: { fontSize: 13, letterSpacing: 2 },
  armedLabel: { fontSize: 11, letterSpacing: 3 },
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
  finTxt: { fontSize: 9, letterSpacing: 3 },
  savedRow: { flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 8 },
  savedDot: { width: 5, height: 5, borderRadius: 3 },
  layerCount: { fontSize: 13, letterSpacing: 1 },
  bpmBox: { alignItems: "center", paddingTop: 2 },
  bpmVal: { fontSize: 15, lineHeight: 17 },
  bpmLabel: { fontSize: 8, letterSpacing: 1.5 },
});

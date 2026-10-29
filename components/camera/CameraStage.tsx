import React from "react";
import { Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { CameraView } from "expo-camera";
import Animated from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { font, tracking } from "@/constants/typography";
// metronome ball removed 2026-10-05 — restore: re-add `import Metronome from "@/components/Metronome";`
import VerticalFader from "@/components/VerticalFader";
import type { MonitorRoute } from "@/components/MonitorSheet";

const STAGE_GLASS = "rgba(4,10,22,0.55)";

export function CameraStage({
  showCamera,
  topPad,
  bottomPad,
  frameBottomMargin,
  cameraRef,
  cameraReady,
  applyAudioModeRef,
  disarmRecording,
  facing,
  cameraRatio,
  cameraFrameSize,
  focusPoint,
  focusAnimStyle,
  triggerFocusIndicator,
  monitorOn,
  monitorRoute,
  monitorVolume,
  setMonitorSheetOpen,
  setMonitorOn,
  setMonitorVolumePersist,
  isRecording,
  isArmed,
  loopsPlaying,
  beatsPerLoop,
  masterDuration,
  bpm,
  metronomeOn,
  onToggleMetronome,
}: any) {
  const colors = useColors();
  if (!showCamera) return null;

  return (
    <View
      style={[
        styles.cameraStage,
        {
          zIndex: 10,
          backgroundColor: STAGE_GLASS,
          paddingTop: topPad + 56,
          paddingBottom: bottomPad + 204,
        },
      ]}
    >
      <View style={styles.sideRail}>
        <Text style={[styles.railLabel, { fontFamily: font.thin, color: colors.mutedForeground, letterSpacing: tracking.wide }]}>
          metro
        </Text>
        {/* metronome toggle (deliberation 14) — click during count-in + recording */}
        <TouchableOpacity
          testID="metronome-toggle"
          onPress={onToggleMetronome}
          style={[
            styles.railBtn,
            {
              borderColor: metronomeOn ? colors.secondary : colors.border,
              backgroundColor: metronomeOn ? `${colors.secondary}22` : "rgba(245,240,232,0.05)",
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel={metronomeOn ? "Metronome on — tap to mute the click" : "Metronome off — tap to hear the click"}
        >
          <Ionicons
            name={metronomeOn ? "pulse" : "pulse-outline"}
            size={20}
            color={metronomeOn ? colors.secondary : colors.mutedForeground}
          />
        </TouchableOpacity>
        <Text style={[styles.railSub, { fontFamily: font.thin, color: colors.mutedForeground }]}>
          {masterDuration ? `${bpm ?? "—"} bpm` : "—"}
        </Text>
      </View>

      <View
        {...(Platform.OS === "web" ? { dataSet: { role: "camera-preview" } } : {})}
        onLayout={(e) => {
          cameraFrameSize.current = {
            w: e.nativeEvent.layout.width,
            h: e.nativeEvent.layout.height,
          };
        }}
        style={[styles.cameraFrame, { marginBottom: frameBottomMargin }]}
      >
        <CameraView
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          facing={facing}
          mode="video"
          autofocus="on"
          ratio={cameraRatio}
          onCameraReady={() => {
            cameraReady.current = true;
            applyAudioModeRef.current();
          }}
          onMountError={(e: any) => {
            cameraReady.current = false;
            disarmRecording();
            const { Alert } = require("react-native");
            Alert.alert("Camera Error", e.message || "The camera could not be started.");
          }}
        />

        {!isRecording && !isArmed && (
          <View
            style={StyleSheet.absoluteFill}
            onTouchEnd={(e: any) => {
              const { locationX, locationY } = e.nativeEvent;
              triggerFocusIndicator(locationX, locationY);
            }}
            pointerEvents="auto"
            importantForAccessibility="no-hide-descendants"
          />
        )}

        {focusPoint && !isRecording && (
          <Animated.View
            style={[
              focusAnimStyle,
              {
                position: "absolute",
                left: focusPoint.x - 44,
                top: focusPoint.y - 44,
                width: 88,
                height: 88,
                borderRadius: 44,
                borderWidth: 2,
                borderColor: colors.primary,
                pointerEvents: "none",
              },
            ]}
          />
        )}
      </View>

      <View style={styles.sideRail}>
        <Text style={[styles.railLabel, { fontFamily: font.thin, color: colors.mutedForeground, letterSpacing: tracking.wide }]}>
          monitor
        </Text>
        <TouchableOpacity
          onPress={() => setMonitorSheetOpen(true)}
          onLongPress={() => setMonitorOn(!monitorOn)}
          style={[
            styles.railBtn,
            {
              borderColor: monitorOn ? colors.primary : colors.border,
              backgroundColor: monitorOn ? `${colors.primary}22` : "rgba(245,240,232,0.05)",
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Monitor device settings"
        >
          <Ionicons name={monitorOn ? "headset" : "headset-outline"} size={20} color={monitorOn ? colors.primary : colors.mutedForeground} />
        </TouchableOpacity>
        <VerticalFader value={monitorVolume} onChange={setMonitorVolumePersist} height={160} />
        <Text style={[styles.railSub, { fontFamily: font.thin, color: colors.mutedForeground }]}>{Math.round(monitorVolume * 100)}%</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cameraStage: {
    ...StyleSheet.absoluteFill as any,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 12,
  },
  sideRail: { width: 64, alignItems: "center", justifyContent: "center", gap: 14 },
  railLabel: { fontSize: 9, letterSpacing: 2 },
  railSub: { fontSize: 11, letterSpacing: 0.5 },
  railBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  cameraFrame: { flex: 1, alignSelf: "stretch", overflow: "hidden", borderRadius: 18, borderWidth: 1, borderColor: "rgba(245,240,232,0.16)" },
});

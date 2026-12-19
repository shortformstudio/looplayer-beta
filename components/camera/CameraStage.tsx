import React from "react";
import { Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { CameraView } from "expo-camera";
import Animated from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { font, tracking } from "@/constants/typography";
// metronome ball removed 2026-10-05 — restore: re-add `import Metronome from "@/components/Metronome";`
import VerticalFader from "@/components/VerticalFader";
import VisualMetronome from "@/components/VisualMetronome";
import InputLevelMeter from "@/components/InputLevelMeter";
import type { MonitorRoute } from "@/components/MonitorSheet";

const STAGE_GLASS = "rgba(7,9,13,0.62)";

export function CameraStage({
  showCamera,
  audioOnly = false,
  workflowMode = "guided",
  armRemainingFrac = 0,
  loopsLength = 0,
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
  subscribePlayback,
  getPlaybackPosition,
}: any) {
  const colors = useColors();
  if (!showCamera) return null;

  const safeBeats = Math.max(1, Math.min(32, Math.round(beatsPerLoop) || 4));
  const beatsLeft = isArmed ? Math.max(1, Math.ceil(armRemainingFrac * safeBeats)) : 0;
  const elapsedBeats = safeBeats - beatsLeft;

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
              backgroundColor: metronomeOn ? `${colors.secondary}22` : "rgba(14,59,110,0.20)",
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
        {...(Platform.OS === "web" ? { dataSet: { role: audioOnly ? "audio-stage" : "camera-preview" } } : {})}
        onLayout={(e) => {
          cameraFrameSize.current = {
            w: e.nativeEvent.layout.width,
            h: e.nativeEvent.layout.height,
          };
        }}
        style={[
          styles.cameraFrame,
          {
            marginBottom: frameBottomMargin,
            borderColor: isArmed
              ? colors.armedYellow
              : isRecording
                ? colors.recordRed
                : colors.line,
          },
        ]}
      >
        {audioOnly ? (
          <View testID="audio-only-stage" style={styles.audioStage}>
            <View
              style={[
                styles.audioRingOuter,
                {
                  borderColor: isArmed
                    ? `${colors.armedYellow}66`
                    : isRecording
                      ? `${colors.recordRed}66`
                      : "rgba(255,255,255,0.09)",
                },
              ]}
            >
              <View
                style={[
                  styles.audioRingInner,
                  {
                    borderColor: isArmed
                      ? colors.armedYellow
                      : isRecording
                        ? colors.recordRed
                        : colors.primary,
                    backgroundColor: isRecording
                      ? `${colors.recordRed}1A`
                      : isArmed
                        ? `${colors.armedYellow}1A`
                        : "rgba(255,255,255,0.03)",
                  },
                ]}
              >
                <Ionicons
                  name={isRecording ? "mic" : "mic-outline"}
                  size={28}
                  color={
                    isRecording
                      ? colors.recordRed
                      : isArmed
                        ? colors.armedYellow
                        : colors.primary
                  }
                />
              </View>
            </View>
            <Text style={[styles.audioModeTag, { fontFamily: font.thin, color: colors.foreground, letterSpacing: tracking.wide }]}>
              {isArmed
                ? `next bar in ${beatsLeft}`
                : isRecording
                  ? `recording layer ${loopsLength + 1}`
                  : `audio only · ${workflowMode}`}
            </Text>
            <Text style={[styles.audioSubTag, { fontFamily: font.thin, color: colors.mutedForeground }]}>
              {isArmed
                ? loopsLength === 0
                  ? "count-in active · recording punches in on beat 1"
                  : "groove continues · recording punches in on beat 1"
                : isRecording
                  ? "48 khz high-fidelity mic · camera off"
                  : loopsLength > 0 && bpm
                    ? `${loopsLength} layer${loopsLength === 1 ? "" : "s"} in groove · ${bpm} bpm`
                    : "48 khz mic · zero video overhead"}
            </Text>
            <InputLevelMeter active={Boolean(showCamera)} />
          </View>
        ) : (
          <>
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
          </>
        )}

        {/* Visual Metronome — silent multi-subdivision syncopation pulse (works with monitor off OR on) */}
        {subscribePlayback && getPlaybackPosition && (
          <VisualMetronome
            active={Boolean(metronomeOn && masterDuration && (loopsPlaying || isArmed || isRecording))}
            masterDuration={masterDuration}
            beatsPerLoop={beatsPerLoop}
            bpm={bpm}
            monitorOn={Boolean(monitorOn)}
            isArmed={Boolean(isArmed)}
            isRecording={Boolean(isRecording)}
            subscribePlayback={subscribePlayback}
            getPlaybackPosition={getPlaybackPosition}
          />
        )}

        {/* Next-Bar Scheduled Visual Countdown Bar — works in both video and audio modes */}
        {isArmed && masterDuration && (
          <View testID="next-bar-banner" style={styles.barCountdownWrap} pointerEvents="none">
            <View style={styles.barCountdownHeader}>
              <Text style={[styles.barCountdownLabel, { fontFamily: font.thin, color: colors.armedYellow, letterSpacing: tracking.wide }]}>
                recording scheduled · next bar ({beatsLeft} beat{beatsLeft === 1 ? "" : "s"})
              </Text>
            </View>
            <View style={styles.barBeatsRow}>
              {Array.from({ length: safeBeats }, (_, i) => {
                const filled = i < elapsedBeats;
                const active = i === elapsedBeats;
                return (
                  <View
                    key={i}
                    style={[
                      styles.barBeatCell,
                      {
                        backgroundColor: filled
                          ? colors.armedYellow
                          : active
                            ? `${colors.armedYellow}55`
                            : "rgba(255,255,255,0.12)",
                        borderColor: active ? colors.armedYellow : "transparent",
                      },
                    ]}
                  />
                );
              })}
            </View>
          </View>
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
              backgroundColor: monitorOn ? `${colors.primary}22` : "rgba(14,59,110,0.20)",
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
  cameraFrame: { flex: 1, alignSelf: "stretch", overflow: "hidden", borderRadius: 18, borderWidth: 1, borderColor: "#333842", backgroundColor: "rgba(7,9,13,0.55)" },
  audioStage: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
    gap: 12,
  },
  audioRingOuter: {
    width: 108,
    height: 108,
    borderRadius: 54,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  audioRingInner: {
    width: 74,
    height: 74,
    borderRadius: 37,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  audioModeTag: {
    fontSize: 13,
    textAlign: "center",
  },
  audioSubTag: {
    fontSize: 11,
    textAlign: "center",
    lineHeight: 16,
  },
  barCountdownWrap: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 12,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "rgba(7,9,13,0.88)",
    borderWidth: 1,
    borderColor: "rgba(111,180,206,0.35)",
    gap: 7,
  },
  barCountdownHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  barCountdownLabel: {
    fontSize: 10,
    textAlign: "center",
  },
  barBeatsRow: {
    flexDirection: "row",
    gap: 6,
    height: 6,
  },
  barBeatCell: {
    flex: 1,
    borderRadius: 3,
    borderWidth: 1,
  },
});

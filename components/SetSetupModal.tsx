import React from "react";
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";

import { useColors } from "@/hooks/useColors";
import { BLUE, BLUE_DEEP, METAL, ON_TEXT, ROT } from "@/constants/colors";
import { FaceplateShell, MoonpondCorePlate } from "@/components/BlueGlowFaceplate";
import { font, tracking } from "@/constants/typography";
import type { RecordingWorkflowMode } from "@/lib/loopTypes";
import type { LatencyCheckResult } from "@/utils/latencyCalibration";

interface SetSetupModalProps {
  visible: boolean;
  videoEnabled: boolean;
  onSelectVideo: (videoEnabled: boolean) => void;
  monitorOn: boolean;
  onSelectMonitor: (monitorOn: boolean) => void;
  workflowMode: RecordingWorkflowMode;
  onSelectWorkflow: (mode: RecordingWorkflowMode) => void;
  targetBpm?: number | null;
  onSelectTargetBpm?: (bpm: number | null) => void;
  latencyOffsetMs?: number;
  lastLatencyCheck?: LatencyCheckResult | null;
  isCheckingLatency?: boolean;
  onRunLatencyCheck?: () => Promise<LatencyCheckResult>;
  onStartSet: () => void;
  onCancel: () => void;
}

export default function SetSetupModal({
  visible,
  videoEnabled,
  onSelectVideo,
  monitorOn,
  onSelectMonitor,
  workflowMode,
  onSelectWorkflow,
  targetBpm = null,
  onSelectTargetBpm,
  latencyOffsetMs = 0,
  lastLatencyCheck = null,
  isCheckingLatency = false,
  onRunLatencyCheck,
  onStartSet,
  onCancel,
}: SetSetupModalProps) {
  const colors = useColors();

  const pick = (cb: () => void) => {
    Haptics.selectionAsync().catch(() => {});
    cb();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View style={styles.overlay}>
        <FaceplateShell style={styles.card}>
          {/* Minimal Header */}
          <View style={styles.header}>
            <Text style={styles.headerTitle}>new set</Text>
            <TouchableOpacity
              testID="setup-cancel"
              onPress={onCancel}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Cancel set setup"
            >
              <Ionicons name="close" size={22} color={colors.foreground} />
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            bounces={false}
            showsVerticalScrollIndicator={false}
          >
            {/* 1. Video Yes / No */}
            <View style={styles.group}>
              <Text style={[styles.groupLabel, { fontFamily: font.medium, color: colors.mutedForeground }]}>
                media
              </Text>
              <View style={styles.pillRow}>
                <TouchableOpacity
                  testID="setup-video-no"
                  onPress={() => pick(() => onSelectVideo(false))}
                  style={[
                    styles.choicePill,
                    {
                      borderColor: !videoEnabled ? BLUE : METAL.border,
                      backgroundColor: !videoEnabled ? "rgba(111,180,206,0.18)" : "rgba(14,59,110,0.20)",
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="No video — audio only"
                  accessibilityState={{ selected: !videoEnabled }}
                >
                  <Ionicons
                    name="mic-outline"
                    size={20}
                    color={!videoEnabled ? BLUE : colors.mutedForeground}
                  />
                  <Text
                    style={[
                      styles.pillTitle,
                      { fontFamily: font.medium, color: !videoEnabled ? ON_TEXT : colors.foreground },
                    ]}
                  >
                    audio
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="setup-video-yes"
                  onPress={() => pick(() => onSelectVideo(true))}
                  style={[
                    styles.choicePill,
                    {
                      borderColor: videoEnabled ? BLUE : METAL.border,
                      backgroundColor: videoEnabled ? "rgba(111,180,206,0.18)" : "rgba(14,59,110,0.20)",
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Video on — camera and audio"
                  accessibilityState={{ selected: videoEnabled }}
                >
                  <Ionicons
                    name="videocam-outline"
                    size={20}
                    color={videoEnabled ? BLUE : colors.mutedForeground}
                  />
                  <Text
                    style={[
                      styles.pillTitle,
                      { fontFamily: font.medium, color: videoEnabled ? ON_TEXT : colors.foreground },
                    ]}
                  >
                    video
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* 2. Monitor Out */}
            <View style={styles.group}>
              <Text style={[styles.groupLabel, { fontFamily: font.medium, color: colors.mutedForeground }]}>
                monitor
              </Text>
              <View style={styles.pillRow}>
                <TouchableOpacity
                  testID="setup-monitor-off"
                  onPress={() => pick(() => onSelectMonitor(false))}
                  style={[
                    styles.choicePill,
                    {
                      borderColor: !monitorOn ? ROT[0] : METAL.border,
                      backgroundColor: !monitorOn ? "rgba(12,124,102,0.22)" : "rgba(14,59,110,0.20)",
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Monitor out off"
                  accessibilityState={{ selected: !monitorOn }}
                >
                  <Ionicons
                    name="volume-mute-outline"
                    size={20}
                    color={!monitorOn ? ROT[0] : colors.mutedForeground}
                  />
                  <Text
                    style={[
                      styles.pillTitle,
                      { fontFamily: font.medium, color: !monitorOn ? ON_TEXT : colors.foreground },
                    ]}
                  >
                    off
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="setup-monitor-on"
                  onPress={() => pick(() => onSelectMonitor(true))}
                  style={[
                    styles.choicePill,
                    {
                      borderColor: monitorOn ? ROT[0] : METAL.border,
                      backgroundColor: monitorOn ? "rgba(12,124,102,0.22)" : "rgba(14,59,110,0.20)",
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Monitor out on"
                  accessibilityState={{ selected: monitorOn }}
                >
                  <Ionicons
                    name="headset-outline"
                    size={20}
                    color={monitorOn ? ROT[0] : colors.mutedForeground}
                  />
                  <Text
                    style={[
                      styles.pillTitle,
                      { fontFamily: font.medium, color: monitorOn ? ON_TEXT : colors.foreground },
                    ]}
                  >
                    on
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* 3. Flow */}
            <View style={styles.group}>
              <Text style={[styles.groupLabel, { fontFamily: font.medium, color: colors.mutedForeground }]}>
                flow
              </Text>
              <View style={styles.pillRow}>
                <TouchableOpacity
                  testID="setup-flow-guided"
                  onPress={() => pick(() => onSelectWorkflow("guided"))}
                  style={[
                    styles.choicePill,
                    {
                      borderColor: workflowMode === "guided" ? BLUE : METAL.border,
                      backgroundColor: workflowMode === "guided" ? "rgba(111,180,206,0.18)" : "rgba(14,59,110,0.20)",
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Guided recording — instant playback, quantized next-bar punch-in"
                  accessibilityState={{ selected: workflowMode === "guided" }}
                >
                  <Ionicons
                    name="infinite-outline"
                    size={20}
                    color={workflowMode === "guided" ? BLUE : colors.mutedForeground}
                  />
                  <Text
                    style={[
                      styles.pillTitle,
                      { fontFamily: font.medium, color: workflowMode === "guided" ? ON_TEXT : colors.foreground },
                    ]}
                  >
                    guided
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="setup-flow-freeplay"
                  onPress={() => pick(() => onSelectWorkflow("freeplay"))}
                  style={[
                    styles.choicePill,
                    {
                      borderColor: workflowMode === "freeplay" ? ROT[3] : METAL.border,
                      backgroundColor: workflowMode === "freeplay" ? "rgba(198,186,56,0.16)" : "rgba(14,59,110,0.20)",
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Freeplay — modular individual layer recording with trim and play pause control"
                  accessibilityState={{ selected: workflowMode === "freeplay" }}
                >
                  <Ionicons
                    name="cut-outline"
                    size={20}
                    color={workflowMode === "freeplay" ? ROT[3] : colors.mutedForeground}
                  />
                  <Text
                    style={[
                      styles.pillTitle,
                      { fontFamily: font.medium, color: workflowMode === "freeplay" ? ON_TEXT : colors.foreground },
                    ]}
                  >
                    freeplay
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* 4. Optional BPM Count-in */}
            {workflowMode === "guided" && onSelectTargetBpm && (
              <View style={styles.group}>
                <Text style={[styles.groupLabel, { fontFamily: font.medium, color: colors.mutedForeground }]}>
                  bpm
                </Text>
                <View style={styles.bpmChipRow}>
                  {([null, 90, 110, 120, 140] as const).map((preset) => {
                    const active = (targetBpm ?? null) === preset;
                    const label = preset === null ? "auto" : `${preset}`;
                    return (
                      <TouchableOpacity
                        key={label}
                        testID={preset === null ? "setup-bpm-free" : `setup-bpm-${preset}`}
                        onPress={() => pick(() => onSelectTargetBpm(preset))}
                        style={[
                          styles.bpmChip,
                          {
                            borderColor: active ? BLUE : METAL.border,
                            backgroundColor: active ? "rgba(111,180,206,0.18)" : "rgba(14,59,110,0.20)",
                          },
                        ]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={
                          preset === null
                            ? "Auto transient snap — derive tempo from first loop"
                            : `${preset} BPM with 4-beat count-in`
                        }
                      >
                        <Text
                          style={[
                            styles.bpmChipTxt,
                            {
                              fontFamily: preset === null ? font.medium : font.mono,
                              color: active ? ON_TEXT : colors.mutedForeground,
                            },
                          ]}
                        >
                          {label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            {/* Latency check */}
            {onRunLatencyCheck && (
              <View style={[styles.latencyRow, { borderColor: METAL.border }]}>
                <Text style={[styles.latencyVal, { fontFamily: font.mono, color: BLUE }]}>
                  {`sync · ${latencyOffsetMs.toFixed(0)} ms`}
                </Text>
                <TouchableOpacity
                  testID="setup-latency-check"
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    void onRunLatencyCheck();
                  }}
                  disabled={isCheckingLatency}
                  style={[
                    styles.latencyBtn,
                    {
                      borderColor: isCheckingLatency ? METAL.border : BLUE,
                      backgroundColor: isCheckingLatency ? `${BLUE_DEEP}55` : `${BLUE_DEEP}2A`,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Run input to playback latency check"
                >
                  <Ionicons
                    name={isCheckingLatency ? "pulse-outline" : "analytics-outline"}
                    size={16}
                    color={BLUE}
                  />
                  <Text style={[styles.latencyBtnTxt, { fontFamily: font.medium, color: BLUE }]}>
                    {isCheckingLatency ? "testing…" : "calibrate"}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>

          {/* Start Set CTA */}
          <TouchableOpacity
            testID="setup-start-btn"
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              onStartSet();
            }}
            activeOpacity={0.85}
            style={styles.startBtn}
            accessibilityRole="button"
            accessibilityLabel="Start loop set"
          >
            <LinearGradient
              colors={[BLUE_DEEP, BLUE]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill}
            />
            <Ionicons name="play" size={17} color={ON_TEXT} />
            <Text
              style={[
                styles.startBtnTxt,
                { fontFamily: font.thin, color: ON_TEXT, letterSpacing: tracking.wide },
              ]}
            >
              begin set
            </Text>
          </TouchableOpacity>
        </FaceplateShell>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(7,9,13,0.84)",
    paddingHorizontal: 18,
    paddingVertical: 26,
  },
  card: {
    width: "100%",
    maxWidth: 440,
    maxHeight: "92%",
    padding: 22,
    gap: 14,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(111,180,206,0.25)",
    paddingBottom: 12,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
    flexWrap: "wrap",
  },
  headerTitle: {
    fontFamily: font.medium,
    fontSize: 18,
    letterSpacing: 3,
    color: BLUE,
  },
  scroll: {
    flexShrink: 1,
  },
  scrollContent: {
    gap: 16,
    paddingVertical: 4,
  },
  group: {
    gap: 8,
  },
  groupLabel: {
    fontSize: 13,
    letterSpacing: 1.2,
    textTransform: "lowercase",
  },
  pillRow: {
    flexDirection: "row",
    gap: 10,
  },
  choicePill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  pillTitle: {
    fontSize: 15,
    letterSpacing: 0.4,
    textTransform: "lowercase",
  },
  latencyRow: {
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  latencyVal: {
    fontSize: 14,
  },
  latencyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  latencyBtnTxt: {
    fontSize: 13,
    letterSpacing: 0.8,
    textTransform: "lowercase",
  },
  bpmChipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  bpmChip: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bpmChipTxt: {
    fontSize: 14,
    letterSpacing: 0.4,
    textTransform: "lowercase",
  },
  startBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BLUE,
    overflow: "hidden",
    marginTop: 4,
    shadowColor: BLUE,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 16,
  },
  startBtnTxt: {
    fontSize: 17,
    letterSpacing: 2,
    textTransform: "lowercase",
  },
});

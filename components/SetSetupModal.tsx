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
          {/* Tracked Hardware Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Text style={styles.headerTitle}>LOOPLAYER SET CONSOLE</Text>
              <View style={styles.headerTag}>
                <Text style={styles.headerTagTxt}>PRE-SET ROUTING</Text>
              </View>
            </View>
            <TouchableOpacity
              testID="setup-cancel"
              onPress={onCancel}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Cancel set setup"
            >
              <Ionicons name="close" size={20} color={colors.foreground} />
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            bounces={false}
            showsVerticalScrollIndicator={false}
          >
            {/* Core Plate 1: Media + Monitor Out */}
            <MoonpondCorePlate
              nickname="pick the signal"
              technicalTitle="INPUT & MONITOR STAGE — capture media and monitor routing"
            >
              {/* 1. Video Yes / No */}
              <View style={styles.group}>
                <Text style={[styles.groupLabel, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                  1 · capture media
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
                      size={17}
                      color={!videoEnabled ? BLUE : colors.mutedForeground}
                    />
                    <View style={styles.pillTextWrap}>
                      <Text
                        style={[
                          styles.pillTitle,
                          { fontFamily: font.light, color: !videoEnabled ? ON_TEXT : colors.foreground },
                        ]}
                      >
                        no video
                      </Text>
                      <Text style={[styles.pillSub, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                        48 khz pure audio
                      </Text>
                    </View>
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
                      size={17}
                      color={videoEnabled ? BLUE : colors.mutedForeground}
                    />
                    <View style={styles.pillTextWrap}>
                      <Text
                        style={[
                          styles.pillTitle,
                          { fontFamily: font.light, color: videoEnabled ? ON_TEXT : colors.foreground },
                        ]}
                      >
                        video + audio
                      </Text>
                      <Text style={[styles.pillSub, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                        layered camera stack
                      </Text>
                    </View>
                  </TouchableOpacity>
                </View>
              </View>

              {/* 2. Monitor Out */}
              <View style={[styles.group, { marginTop: 12 }]}>
                <Text style={[styles.groupLabel, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                  2 · monitor out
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
                      size={17}
                      color={!monitorOn ? ROT[0] : colors.mutedForeground}
                    />
                    <View style={styles.pillTextWrap}>
                      <Text
                        style={[
                          styles.pillTitle,
                          { fontFamily: font.light, color: !monitorOn ? ON_TEXT : colors.foreground },
                        ]}
                      >
                        monitor off
                      </Text>
                      <Text style={[styles.pillSub, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                        open room / speaker
                      </Text>
                    </View>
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
                      size={17}
                      color={monitorOn ? ROT[0] : colors.mutedForeground}
                    />
                    <View style={styles.pillTextWrap}>
                      <Text
                        style={[
                          styles.pillTitle,
                          { fontFamily: font.light, color: monitorOn ? ON_TEXT : colors.foreground },
                        ]}
                      >
                        monitor on
                      </Text>
                      <Text style={[styles.pillSub, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                        headphones / amp out
                      </Text>
                    </View>
                  </TouchableOpacity>
                </View>
              </View>

              {onRunLatencyCheck && (
                <View style={[styles.latencyRow, { borderColor: METAL.border }]}>
                  <View style={styles.latencyMeta}>
                    <Text style={[styles.groupLabel, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                      i/o latency offset ·{" "}
                      <Text style={{ fontFamily: font.mono, color: BLUE }}>
                        {`${latencyOffsetMs.toFixed(1)} ms`}
                      </Text>
                    </Text>
                    <Text style={[styles.pillSub, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                      {lastLatencyCheck
                        ? lastLatencyCheck.source === "acoustic"
                          ? `calibrated ±${lastLatencyCheck.jitterMs.toFixed(1)} ms (${lastLatencyCheck.detectedPulses}/${lastLatencyCheck.totalPulses} pulses)`
                          : "hardware estimate · hold mic near speaker to measure"
                        : "hold mic near speaker or earbud to measure exact sync"}
                    </Text>
                  </View>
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
                      size={14}
                      color={BLUE}
                    />
                    <Text style={[styles.latencyBtnTxt, { fontFamily: font.thin, color: BLUE }]}>
                      {isCheckingLatency ? "testing…" : "check latency"}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </MoonpondCorePlate>

            {/* Core Plate 2: Recording Workflow */}
            <MoonpondCorePlate
              nickname="choose the flow"
              technicalTitle="TRANSPORT WORKFLOW — guided quantized groove vs modular freeplay"
            >
              <View style={styles.group}>
                <Text style={[styles.groupLabel, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                  3 · recording flow
                </Text>

                <TouchableOpacity
                  testID="setup-flow-guided"
                  onPress={() => pick(() => onSelectWorkflow("guided"))}
                  style={[
                    styles.flowCard,
                    {
                      borderColor: workflowMode === "guided" ? BLUE : METAL.border,
                      backgroundColor: workflowMode === "guided" ? "rgba(111,180,206,0.18)" : "rgba(14,59,110,0.20)",
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Guided recording — instant playback, quantized next-bar punch-in"
                  accessibilityState={{ selected: workflowMode === "guided" }}
                >
                  <View style={styles.flowHeader}>
                    <Ionicons
                      name="infinite-outline"
                      size={18}
                      color={workflowMode === "guided" ? BLUE : colors.mutedForeground}
                    />
                    <Text
                      style={[
                        styles.flowTitle,
                        { fontFamily: font.light, color: workflowMode === "guided" ? ON_TEXT : colors.foreground },
                      ]}
                    >
                      guided groove
                    </Text>
                    {workflowMode === "guided" && (
                      <View style={[styles.activeDot, { backgroundColor: BLUE }]} />
                    )}
                  </View>
                  <Text style={[styles.flowDesc, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                    instant playback when you stop · new layers schedule cleanly at the next bar without ever stopping the bpm
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="setup-flow-freeplay"
                  onPress={() => pick(() => onSelectWorkflow("freeplay"))}
                  style={[
                    styles.flowCard,
                    {
                      borderColor: workflowMode === "freeplay" ? ROT[3] : METAL.border,
                      backgroundColor: workflowMode === "freeplay" ? "rgba(198,186,56,0.16)" : "rgba(14,59,110,0.20)",
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Freeplay — modular individual layer recording with trim and play pause control"
                  accessibilityState={{ selected: workflowMode === "freeplay" }}
                >
                  <View style={styles.flowHeader}>
                    <Ionicons
                      name="cut-outline"
                      size={18}
                      color={workflowMode === "freeplay" ? ROT[3] : colors.mutedForeground}
                    />
                    <Text
                      style={[
                        styles.flowTitle,
                        { fontFamily: font.light, color: workflowMode === "freeplay" ? ON_TEXT : colors.foreground },
                      ]}
                    >
                      freeplay modular
                    </Text>
                    {workflowMode === "freeplay" && (
                      <View style={[styles.activeDot, { backgroundColor: ROT[3] }]} />
                    )}
                  </View>
                  <Text style={[styles.flowDesc, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                    record each layer individually on demand · trim clips after with play/pause in full modular control
                  </Text>
                </TouchableOpacity>
              </View>

              {workflowMode === "guided" && onSelectTargetBpm && (
                <View style={[styles.group, { marginTop: 12 }]}>
                  <Text style={[styles.groupLabel, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                    4 · first-layer tempo & count-in
                  </Text>
                  <View style={styles.bpmChipRow}>
                    {([null, 90, 110, 120, 140] as const).map((preset) => {
                      const active = (targetBpm ?? null) === preset;
                      const label = preset === null ? "auto snap" : `${preset} bpm`;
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
                                fontFamily: preset === null ? font.thin : font.mono,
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
            </MoonpondCorePlate>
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
    fontFamily: font.thin,
    fontWeight: "100",
    fontSize: 14,
    letterSpacing: 3.5,
    color: BLUE,
    textShadowColor: "rgba(111,180,206,0.7)",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 14,
  },
  headerTag: {
    borderWidth: 1,
    borderColor: METAL.line,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  headerTagTxt: {
    fontFamily: font.thin,
    fontSize: 9,
    letterSpacing: 1.4,
    color: BLUE,
  },
  scroll: {
    flexShrink: 1,
  },
  scrollContent: {
    gap: 12,
    paddingVertical: 2,
  },
  group: {
    gap: 8,
  },
  groupLabel: {
    fontSize: 10,
    letterSpacing: 1.8,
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
    gap: 9,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 10,
  },
  pillTextWrap: {
    flex: 1,
    gap: 2,
  },
  pillTitle: {
    fontSize: 12,
    letterSpacing: 0.4,
    textTransform: "lowercase",
  },
  pillSub: {
    fontSize: 9.5,
    textTransform: "lowercase",
  },
  latencyRow: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  latencyMeta: {
    flex: 1,
    gap: 2,
  },
  latencyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  latencyBtnTxt: {
    fontSize: 10.5,
    letterSpacing: 1.2,
    textTransform: "lowercase",
  },
  flowCard: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    gap: 5,
  },
  flowHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  flowTitle: {
    fontSize: 13,
    letterSpacing: 0.6,
    flex: 1,
    textTransform: "lowercase",
  },
  activeDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    shadowColor: BLUE,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 8,
  },
  flowDesc: {
    fontSize: 11,
    lineHeight: 15.5,
    textTransform: "lowercase",
  },
  bpmChipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
  },
  bpmChip: {
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  bpmChipTxt: {
    fontSize: 10.5,
    letterSpacing: 0.5,
    textTransform: "lowercase",
  },
  startBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BLUE,
    overflow: "hidden",
    marginTop: 2,
    shadowColor: BLUE,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 16,
  },
  startBtnTxt: {
    fontSize: 14,
    letterSpacing: 3,
    textTransform: "lowercase",
  },
});

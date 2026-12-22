import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Modal,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";

import { useColors } from "@/hooks/useColors";
import { BLUE, BLUE_DEEP, METAL, ON_TEXT, ROT } from "@/constants/colors";
import { useLoops, type SavedSession } from "@/context/LoopContext";
import SetSetupModal from "@/components/SetSetupModal";
import { FaceplateShell, MoonpondCorePlate, MoonpondLockup } from "@/components/BlueGlowFaceplate";
import { File } from "expo-file-system";
import { font, tracking } from "@/constants/typography";

type RatioKind = "1:1" | "4:5" | "9:16";

// Clean entrance — no instructional step walls or circular background orbs.

function formatClock(ms: number) {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function formatWhen(ts: number) {
  const d = new Date(ts);
  return `${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })} · ${d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
}

/** One session row — shared by the saved modal and the recent list. */
function SessionRow({
  session,
  isDead = false,
  testID,
  onOpen,
}: {
  session: SavedSession;
  isDead?: boolean;
  testID?: string;
  onOpen: (s: SavedSession) => void;
}) {
  const colors = useColors();
  return (
    <TouchableOpacity
      key={session.id}
      testID={testID}
      onPress={() => onOpen(session)}
      style={[styles.sessionRow, { borderColor: isDead ? `${colors.mutedForeground}44` : colors.border, opacity: isDead ? 0.5 : 1 }]}
      accessibilityRole="button"
      accessibilityLabel={`Open session with ${session.layerCount} layers${isDead ? " — files missing" : ""}`}
    >
      <View style={styles.sessionMeta}>
        <Text style={[styles.sessionTitle, { fontFamily: font.light, color: colors.foreground }]}>
          {session.name ?? `${session.layerCount} layer${session.layerCount !== 1 ? "s" : ""}`}
          {session.masterDuration > 0 ? ` · ${formatClock(session.masterDuration)}` : ""}
        </Text>
        <Text style={[styles.sessionSub, { fontFamily: font.light, color: isDead ? colors.accent : colors.mutedForeground }]}>
          {isDead ? "files missing · " : ""}saved {formatWhen(session.savedAt)}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.mutedForeground} />
    </TouchableOpacity>
  );
}

export default function EntranceScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const isNative = Platform.OS !== "web";
  const {
    loops,
    savedSessions,
    saveCurrentToSessions,
    loadSession,
    clearAll,
    monitorOn,
    setMonitorOn,
    setConfig,
    setSetConfig,
    latencyOffsetMs,
    lastLatencyCheck,
    isCheckingLatency,
    runLatencyCheck,
  } = useLoops();

  const [selectedRatio] = useState<RatioKind>("9:16");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);

  const leaving = useRef(false);
  const contentOpacity = useSharedValue(1);
  const wordmarkOpacity = useSharedValue(0);
  const actionsOpacity = useSharedValue(0);
  const actionsY = useSharedValue(12);

  useEffect(() => {
    if (reducedMotion) {
      wordmarkOpacity.value = 1;
      actionsOpacity.value = 1;
      actionsY.value = 0;
      return;
    }
    wordmarkOpacity.value = withTiming(1, { duration: 450 });
    actionsOpacity.value = withDelay(180, withTiming(1, { duration: 450 }));
    actionsY.value = withDelay(180, withTiming(0, { duration: 450 }));
  }, [
    reducedMotion,
    wordmarkOpacity,
    actionsOpacity,
    actionsY,
  ]);

  const wordmarkStyle = useAnimatedStyle(() => ({
    opacity: wordmarkOpacity.value,
  }));
  const actionsStyle = useAnimatedStyle(() => ({
    opacity: actionsOpacity.value,
    transform: [{ translateY: actionsY.value }],
  }));
  const contentStyle = useAnimatedStyle(() => ({
    opacity: contentOpacity.value,
  }));

  const topPad = Platform.OS === "web" ? 40 : insets.top;
  const bottomPad = Platform.OS === "web" ? 24 : insets.bottom + 24;

  // Re-arm the entrance whenever the user returns to it — the leave fade
  // sets leaving + opacity, and both must reset or the screen becomes an
  // invisible dead end (new loop / saved do nothing).
  useFocusEffect(
    useCallback(() => {
      leaving.current = false;
      contentOpacity.value = 1;
      return () => {};
    }, [contentOpacity])
  );

  const navigateToCamera = () => {
    if (reducedMotion) {
      router.push({ pathname: "/camera", params: { ratio: selectedRatio } });
      return;
    }
    // Fade the whole entrance to the next frame, then hand off to camera.
    contentOpacity.value = withTiming(0, { duration: 380 }, () => {
      router.push({ pathname: "/camera", params: { ratio: selectedRatio } });
    });
  };

  const openSetSetup = () => {
    if (leaving.current) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setSetupOpen(true);
  };

  const confirmAndStartSet = () => {
    if (leaving.current) return;
    setSetupOpen(false);
    leaving.current = true;
    if (__DEV__) console.log("[entrance] begin set pressed — navigating to /camera", setConfig);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    // A fresh project never carries the previous one along: stash it into
    // saved sessions first, then clear and open a blank loop.
    if (loops.length > 0) {
      saveCurrentToSessions();
      clearAll();
    }
    navigateToCamera();
  };

  const openSession = async (session: SavedSession) => {
    if (leaving.current) return;
    setSessionsOpen(false);
    const ok = await loadSession(session);
    if (!ok) {
      Alert.alert(
        "Session Unavailable",
        "The recordings for this session are no longer on this device."
      );
      return;
    }
    leaving.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    navigateToCamera();
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <StatusBar barStyle="light-content" />

      {/* Clean metallic field base — no circular background pattern */}
      <LinearGradient
        colors={[METAL.field, METAL.metal2, METAL.metal3]}
        locations={[0, 0.52, 1]}
        start={{ x: 0.15, y: 0 }}
        end={{ x: 0.85, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={[METAL.cobaltWashTop, METAL.cobaltWashClear]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 0.45 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Settings cog — top right */}
      <TouchableOpacity
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          setSettingsOpen(true);
        }}
        style={[styles.settingsBtn, { top: topPad + 18 }]}
        accessibilityRole="button"
        accessibilityLabel="Open settings"
      >
        <Ionicons name="settings-outline" size={20} color={colors.foreground} />
      </TouchableOpacity>

      {/* Settings modal */}
      <Modal
        visible={settingsOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSettingsOpen(false)}
      >
        <View style={styles.settingsOverlay}>
          <FaceplateShell style={styles.settingsCard}>
            <Text
              style={[
                styles.settingsTitle,
                { fontFamily: font.medium, color: BLUE, letterSpacing: tracking.wide },
              ]}
            >
              settings
            </Text>
            <View style={styles.settingsRow}>
              <Text
                style={[
                  styles.settingsLabel,
                  { fontFamily: font.thin, color: colors.mutedForeground, letterSpacing: 2 },
                ]}
              >
                monitor
              </Text>
              <Switch
                value={monitorOn}
                onValueChange={setMonitorOn}
                trackColor={{ false: BLUE_DEEP, true: colors.primary }}
                thumbColor={ON_TEXT}
              />
            </View>
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setSettingsOpen(false);
              }}
              style={[styles.settingsDone, { borderColor: colors.line, backgroundColor: "rgba(14,59,110,0.25)" }]}
              accessibilityRole="button"
              accessibilityLabel="Close settings"
            >
              <Text
                style={[
                  styles.settingsDoneText,
                  { fontFamily: font.thin, color: colors.primary, letterSpacing: tracking.wide },
                ]}
              >
                done
              </Text>
            </TouchableOpacity>
          </FaceplateShell>
        </View>
      </Modal>

      {/* Pre-set setup modal: Video Yes/No, Monitor Out, Guided vs Freeplay */}
      <SetSetupModal
        visible={setupOpen}
        videoEnabled={setConfig.videoEnabled}
        onSelectVideo={(videoEnabled) => setSetConfig({ videoEnabled })}
        monitorOn={monitorOn}
        onSelectMonitor={setMonitorOn}
        workflowMode={setConfig.workflowMode}
        onSelectWorkflow={(workflowMode) => setSetConfig({ workflowMode })}
        targetBpm={setConfig.targetBpm ?? null}
        onSelectTargetBpm={(targetBpm) => setSetConfig({ targetBpm })}
        latencyOffsetMs={latencyOffsetMs}
        lastLatencyCheck={lastLatencyCheck}
        isCheckingLatency={isCheckingLatency}
        onRunLatencyCheck={runLatencyCheck}
        onStartSet={confirmAndStartSet}
        onCancel={() => setSetupOpen(false)}
      />

      {/* Saved sessions modal */}
      <Modal
        visible={sessionsOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSessionsOpen(false)}
      >
        <View style={styles.settingsOverlay}>
          <FaceplateShell style={styles.settingsCard}>
            <Text
              style={[
                styles.settingsTitle,
                { fontFamily: font.medium, color: BLUE, letterSpacing: tracking.wide },
              ]}
            >
              saved
            </Text>
            {loops.length > 0 && (
              <TouchableOpacity
                onPress={() => {
                  setSessionsOpen(false);
                  if (!leaving.current) {
                    leaving.current = true;
                    navigateToCamera();
                  }
                }}
                style={[styles.sessionRow, { borderColor: colors.primary }]}
                accessibilityRole="button"
                accessibilityLabel="Continue current session"
              >
                <View style={styles.sessionMeta}>
                  <Text style={[styles.sessionTitle, { fontFamily: font.light, color: colors.primary }]}>
                    current session
                  </Text>
                  <Text style={[styles.sessionSub, { fontFamily: font.light, color: colors.mutedForeground }]}>
                    {loops.length} layer{loops.length !== 1 ? "s" : ""} · open now
                  </Text>
                </View>
                <Ionicons name="arrow-forward" size={16} color={colors.primary} />
              </TouchableOpacity>
            )}
            {savedSessions.length === 0 ? (
              <Text style={[styles.sessionsEmpty, { fontFamily: font.light, color: colors.mutedForeground }]}>
                no saved loops
              </Text>
            ) : (
              <ScrollView style={styles.sessionsListScroll} bounces={false}>
                <View style={styles.sessionsList}>
                {savedSessions.map((s) => {
                  // Session integrity badge — grey out dead sessions. (G16 fix.)
                  const isDead = Platform.OS !== "web"
                    ? s.loops.some((l) => {
                        try {
                          const f = new File(l.videoUri);
                          return !f.exists;
                        } catch {
                          return true;
                        }
                      })
                    : s.loops.some((l) => l.videoUri.startsWith("blob:"));
                  return (
                    <SessionRow key={s.id} session={s} isDead={isDead} onOpen={openSession} />
                  );
                })}
                </View>
              </ScrollView>
            )}
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setSessionsOpen(false);
              }}
              style={[styles.settingsDone, { borderColor: colors.border }]}
              accessibilityRole="button"
              accessibilityLabel="Close saved sessions"
            >
              <Text
                style={[
                  styles.settingsDoneText,
                  { fontFamily: font.thin, color: colors.primary, letterSpacing: tracking.wide },
                ]}
              >
                done
              </Text>
            </TouchableOpacity>
          </FaceplateShell>
        </View>
      </Modal>

      <Animated.View
        style={[
          styles.content,
          { paddingTop: topPad + 32, paddingBottom: bottomPad },
          contentStyle,
        ]}
      >
        {/* Wordmark */}
        <Animated.View style={[styles.wordmarkBlock, wordmarkStyle]}>
          <Text
            style={[
              styles.wordmark,
              {
                fontFamily: font.medium,
                color: BLUE,
                letterSpacing: 6,
              },
            ]}
          >
            LOOPLAYER
          </Text>
          <LinearGradient
            colors={[
              "rgba(111,180,206,0)",
              "rgba(111,180,206,0.85)",
              "rgba(111,180,206,0)",
            ]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.wordmarkRule}
          />
        </Animated.View>

        <View style={styles.spacer} />

        {/* Button column — cobalt blue-glow metallic controls */}
        <Animated.View style={[styles.buttonColumn, actionsStyle]}>
          <TouchableOpacity
            onPress={openSetSetup}
            style={styles.mainBtn}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Create a new loop"
          >
            <LinearGradient
              colors={[BLUE_DEEP, BLUE]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill}
            />
            <Ionicons
              name="add-circle-outline"
              size={22}
              color={ON_TEXT}
            />
            <Text
              style={[
                styles.mainBtnText,
                {
                  fontFamily: font.thin,
                  color: ON_TEXT,
                  letterSpacing: tracking.wide,
                },
              ]}
            >
              new loop
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setSessionsOpen(true);
            }}
            style={styles.secBtn}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Open saved sessions"
          >
            {isNative && (
              <BlurView intensity={28} tint="dark" style={StyleSheet.absoluteFill} />
            )}
            <Ionicons
              name="albums-outline"
              size={18}
              color={colors.mutedForeground}
            />
            <Text
              style={[
                styles.secBtnText,
                { fontFamily: font.thin, color: colors.mutedForeground },
              ]}
            >
              saved
            </Text>
          </TouchableOpacity>
        </Animated.View>

        {/* Recent loops — in-progress work surfaces on open, newest first.
            Tapping resumes directly; the saved modal keeps the full list. */}
        {(loops.length > 0 || savedSessions.length > 0) && (
          <Animated.View style={[styles.recentBlock, actionsStyle]}>
            <Text
              style={[
                styles.recentTitle,
                { fontFamily: font.light, color: colors.mutedForeground },
              ]}
            >
              recent loops
            </Text>
            <ScrollView
              style={styles.recentListScroll}
              bounces={false}
              showsVerticalScrollIndicator={savedSessions.length > 2}
            >
              <View style={styles.sessionsList}>
                {loops.length > 0 && (
                  <TouchableOpacity
                    onPress={() => {
                      if (!leaving.current) {
                        leaving.current = true;
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        navigateToCamera();
                      }
                    }}
                    style={[styles.sessionRow, { borderColor: colors.primary }]}
                    accessibilityRole="button"
                    accessibilityLabel="Continue current session"
                  >
                    <View style={styles.sessionMeta}>
                      <Text style={[styles.sessionTitle, { fontFamily: font.light, color: colors.primary }]}>
                        current session
                      </Text>
                      <Text style={[styles.sessionSub, { fontFamily: font.light, color: colors.mutedForeground }]}>
                        {loops.length} layer{loops.length !== 1 ? "s" : ""} · open now
                      </Text>
                    </View>
                    <Ionicons name="arrow-forward" size={16} color={colors.primary} />
                  </TouchableOpacity>
                )}
                {savedSessions.slice(0, 5).map((s) => (
                  <SessionRow
                    key={s.id}
                    session={s}
                    testID={`recent-session-${s.id}`}
                    onOpen={openSession}
                  />
                ))}
              </View>
            </ScrollView>
          </Animated.View>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: "hidden",
  },
  settingsBtn: {
    position: "absolute",
    right: 24,
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: METAL.line,
    backgroundColor: "rgba(14,59,110,0.22)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 30,
  },
  settingsOverlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(7,9,13,0.82)",
    padding: 32,
  },
  settingsCard: {
    width: "100%",
    maxWidth: 420,
    padding: 24,
    gap: 14,
  },
  settingsTitle: {
    fontSize: 16,
    textAlign: "center",
    textTransform: "lowercase",
    textShadowColor: "rgba(111,180,206,0.7)",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 14,
  },
  settingsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  settingsLabel: {
    fontSize: 13,
    textTransform: "lowercase",
  },
  settingsDone: {
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
  },
  settingsDoneText: {
    fontSize: 13,
  },
  sessionsList: {
    gap: 8,
  },
  sessionsListScroll: {
    maxHeight: 320,
  },
  sessionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: METAL.coreBg,
  },
  sessionMeta: {
    flex: 1,
    gap: 2,
    paddingRight: 10,
  },
  sessionTitle: {
    fontSize: 14,
    letterSpacing: 1,
  },
  sessionSub: {
    fontSize: 12,
  },
  sessionsEmpty: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
    paddingVertical: 18,
    paddingHorizontal: 10,
  },
  content: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: 32,
  },

  wordmarkBlock: {
    alignItems: "center",
    gap: 8,
  },
  wordmark: {
    fontSize: 28,
    fontWeight: "500",
    letterSpacing: 6,
    textShadowColor: "rgba(111,180,206,0.7)",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 18,
  },
  wordmarkRule: {
    width: 112,
    height: 1.5,
    borderRadius: 1,
    marginTop: 6,
  },

  spacer: {
    flex: 1,
  },

  buttonColumn: {
    width: "100%",
    gap: 14,
  },
  mainBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingVertical: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BLUE,
    overflow: "hidden",
    shadowColor: BLUE,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 16,
  },
  mainBtnText: {
    fontSize: 18,
    letterSpacing: 2,
    textTransform: "lowercase",
  },
  secBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 15,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: METAL.line,
    backgroundColor: "rgba(14,59,110,0.22)",
    overflow: "hidden",
  },
  secBtnText: {
    fontSize: 16,
    letterSpacing: 1.5,
  },
  recentBlock: {
    width: "100%",
    marginTop: 20,
    gap: 10,
  },
  recentTitle: {
    fontSize: 13,
    letterSpacing: 1.5,
    textAlign: "center",
  },
  recentListScroll: {
    maxHeight: 210,
  },
});

/**
 * SlotsSheet — the five song memory slots (deliberation 15, candidate 1).
 *
 * Isolated-project semantics: saving captures the current composition into
 * a slot; loading halts the clock, tears down the current state machine,
 * and rehydrates the target slot (opfs re-materialization on web).
 */
import React, { useState } from "react";
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColors } from "@/hooks/useColors";
import { font, tracking } from "@/constants/typography";
import { useLoops } from "@/context/LoopContext";

const MAX_SLOTS = 5;

interface SlotsSheetProps {
  visible: boolean;
  onClose: () => void;
}

function fmtTime(ts: number) {
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${d.getMinutes().toString().padStart(2, "0")}`;
}

export default function SlotsSheet({ visible, onClose }: SlotsSheetProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { loops, masterDuration, savedSessions, saveCurrentToSessions, loadSession } = useLoops();
  const [busySlot, setBusySlot] = useState<number | null>(null);

  const slots = Array.from({ length: MAX_SLOTS }, (_, i) => savedSessions[i] ?? null);

  const handleLoad = async (slotIdx: number) => {
    const session = slots[slotIdx];
    if (!session || busySlot !== null) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setBusySlot(slotIdx);
    const ok = await loadSession(session);
    setBusySlot(null);
    if (ok) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onClose();
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  };

  const handleSaveCurrent = () => {
    if (loops.length === 0) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    saveCurrentToSessions();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: "#141a1d", borderTopWidth: 1, borderTopColor: colors.line }]}>
          <View style={styles.handle} />
          <Text
            style={[
              styles.title,
              { fontFamily: font.thin, color: colors.primary, letterSpacing: tracking.wide },
            ]}
          >
            song slots
          </Text>
          <Text style={[styles.sub, { fontFamily: font.thin, color: colors.mutedForeground }]}>
            five memory slots · loading a slot halts the loop and mounts the saved one
          </Text>

          <ScrollView style={styles.list}>
            {slots.map((session, i) => (
              <View
                key={i}
                style={[
                  styles.row,
                  {
                    borderColor: colors.border,
                    backgroundColor: session ? colors.card : "transparent",
                  },
                ]}
              >
                <View style={[styles.num, { backgroundColor: session ? `${colors.primary}26` : colors.card }]}>
                  <Text
                    style={[
                      styles.numTxt,
                      { fontFamily: font.demi, color: session ? colors.primary : colors.mutedForeground },
                    ]}
                  >
                    {i + 1}
                  </Text>
                </View>
                <View style={styles.info}>
                  {session ? (
                    <>
                      <Text style={[styles.infoMain, { fontFamily: font.thin, color: colors.foreground }]}>
                        {session.name ?? `${session.layerCount} layer${session.layerCount === 1 ? "" : "s"}`} · {Math.round((session.masterDuration / 1000) * 10) / 10}s loop
                      </Text>
                      <Text style={[styles.infoSub, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                        saved {fmtTime(session.savedAt)}
                      </Text>
                    </>
                  ) : (
                    <Text style={[styles.infoSub, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                      empty slot
                    </Text>
                  )}
                </View>
                {session && (
                  <TouchableOpacity
                    onPress={() => handleLoad(i)}
                    disabled={busySlot !== null}
                    style={[styles.loadBtn, { backgroundColor: colors.primary }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Load slot ${i + 1}`}
                  >
                    <Text style={[styles.loadTxt, { fontFamily: font.thin, color: colors.primaryForeground }]}>
                      {busySlot === i ? "…" : "load"}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            ))}
          </ScrollView>

          <TouchableOpacity
            onPress={handleSaveCurrent}
            disabled={loops.length === 0}
            style={[
              styles.saveBtn,
              { borderColor: colors.primary, backgroundColor: loops.length > 0 ? `${colors.primary}1F` : "transparent" },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Save current composition to the next slot"
          >
            <Ionicons name="save-outline" size={16} color={colors.primary} />
            <Text style={[styles.saveTxt, { fontFamily: font.thin, color: colors.primary }]}>
              {loops.length > 0 ? "save current composition" : "record a loop first"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={onClose} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel="Close slots">
            <Text style={[styles.closeTxt, { fontFamily: font.thin, color: colors.mutedForeground }]}>close</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    width: "100%",
    height: "100%",
    backgroundColor: "rgba(7,9,13,0.78)",
    justifyContent: "flex-end",
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 20,
    maxHeight: "82%",
    gap: 8,
  },
  handle: {
    width: 36,
    height: 3,
    borderRadius: 2,
    alignSelf: "center",
    backgroundColor: "rgba(111,180,206,0.35)",
  },
  title: { fontSize: 13, textAlign: "center" },
  sub: { fontSize: 11, textAlign: "center", lineHeight: 15 },
  list: { maxHeight: 280, flexGrow: 0 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginBottom: 8,
  },
  num: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  numTxt: { fontSize: 13 },
  info: { flex: 1, gap: 2 },
  infoMain: { fontSize: 13 },
  infoSub: { fontSize: 11 },
  loadBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
  },
  loadTxt: { fontSize: 12, letterSpacing: 1 },
  saveBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 13,
  },
  saveTxt: { fontSize: 13, letterSpacing: 1.5 },
  closeBtn: {
    alignItems: "center",
    paddingVertical: 8,
  },
  closeTxt: { fontSize: 13, letterSpacing: 1 },
});

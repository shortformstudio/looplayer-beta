/**
 * BeatsSheet — the beat-grid picker (deliberation 16, candidate 2).
 *
 * Mathematical re-windowing: the beats-per-loop integer is re-divided
 * inside the same master duration. Audio and loop windows stay untouched —
 * only the grid re-derives (click, beat lines, count-in, bpm readout).
 */
import React from "react";
import { Modal, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useColors } from "@/hooks/useColors";
import { font, tracking } from "@/constants/typography";

const BEATS_OPTIONS = [2, 4, 8, 16] as const;

interface BeatsSheetProps {
  visible: boolean;
  current: number;
  onSelect: (beats: number) => void;
  onClose: () => void;
}

export default function BeatsSheet({ visible, current, onSelect, onClose }: BeatsSheetProps) {
  const colors = useColors();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: colors.background }]}>
          <Text
            style={[styles.title, { fontFamily: font.thin, color: colors.foreground, letterSpacing: tracking.wide }]}
          >
            BEAT GRID
          </Text>
          <Text style={[styles.sub, { fontFamily: font.thin, color: colors.mutedForeground }]}>
            re-divides the grid inside the same loop length · your audio stays untouched
          </Text>

          <View style={styles.row}>
            {BEATS_OPTIONS.map((b) => {
              const selected = b === current;
              return (
                <TouchableOpacity
                  key={b}
                  testID={`beats-${b}`}
                  onPress={() => {
                    onSelect(b);
                    onClose();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${b} beats per loop`}
                  accessibilityState={{ selected }}
                  style={[
                    styles.chip,
                    {
                      borderColor: selected ? colors.primary : colors.border,
                      backgroundColor: selected ? `${colors.primary}22` : "transparent",
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipTxt,
                      { fontFamily: font.mono, color: selected ? colors.primary : colors.mutedForeground },
                    ]}
                  >
                    {b}
                  </Text>
                  <Text style={[styles.chipSub, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                    {b === 4 ? "4/4" : b === 2 ? "2/4" : b === 8 ? "8/4" : "16/4"}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity onPress={onClose} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel="Close beat grid">
            <Text style={[styles.closeTxt, { fontFamily: font.thin, color: colors.mutedForeground }]}>close</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
  sheet: {
    width: "84%",
    maxWidth: 380,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(255,255,255,0.04)",
    padding: 20,
    gap: 12,
  },
  title: { fontSize: 13, textAlign: "center" },
  sub: { fontSize: 11, textAlign: "center", lineHeight: 15 },
  row: { flexDirection: "row", gap: 8, justifyContent: "center" },
  chip: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
    gap: 2,
  },
  chipTxt: { fontSize: 18 },
  chipSub: { fontSize: 8, letterSpacing: 1 },
  closeBtn: { alignItems: "center", paddingVertical: 4 },
  closeTxt: { fontSize: 13, letterSpacing: 1 },
});
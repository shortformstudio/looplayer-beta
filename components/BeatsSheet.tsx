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
        <View style={[styles.sheet, { backgroundColor: "#141a1d", borderColor: colors.line }]}>
          <Text
            style={[styles.title, { fontFamily: font.medium, color: colors.primary }]}
          >
            beats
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
  backdrop: { flex: 1, backgroundColor: "rgba(7,9,13,0.78)", alignItems: "center", justifyContent: "center" },
  sheet: {
    width: "84%",
    maxWidth: 380,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#333842",
    backgroundColor: "#141a1d",
    padding: 20,
    gap: 12,
  },
  title: { fontSize: 18, textAlign: "center" },
  sub: { fontSize: 13, textAlign: "center", lineHeight: 18 },
  row: { flexDirection: "row", gap: 8, justifyContent: "center" },
  chip: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    gap: 3,
  },
  chipTxt: { fontSize: 20 },
  chipSub: { fontSize: 12, letterSpacing: 0.5 },
  closeBtn: { alignItems: "center", paddingVertical: 8 },
  closeTxt: { fontSize: 15, letterSpacing: 0.8 },
});
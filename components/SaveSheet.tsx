import React, { useEffect, useState } from "react";
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useColors } from "@/hooks/useColors";
import { font, tracking } from "@/constants/typography";

interface SaveSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Prefill when re-saving a named project. */
  initialName?: string;
  layerCount: number;
  /** Persist under the given name, stay in the studio. */
  onSave: (name: string) => void;
  /** Persist, then return to the main menu. */
  onSaveAndExit: (name: string) => void;
  /** Persist, then move into the final compilation phase. */
  onFinalize: (name: string) => void;
}

/**
 * SaveSheet — name the project, then choose where it goes: stay and keep
 * layering, back to the menu, or into final compilation.
 */
export default function SaveSheet({
  visible,
  onClose,
  initialName = "",
  layerCount,
  onSave,
  onSaveAndExit,
  onFinalize,
}: SaveSheetProps) {
  const colors = useColors();
  const [name, setName] = useState(initialName);

  useEffect(() => {
    if (visible) setName(initialName);
  }, [visible, initialName]);

  const sanitized = name
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .trim()
    .slice(0, 64);

  const press = (fn: (n: string) => void) => () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    fn(sanitized);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={[styles.card, { backgroundColor: "#141a1d", borderColor: colors.line }]}>
          <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
            <View style={styles.body}>
              <Text
                style={[
                  styles.title,
                  { fontFamily: font.thin, color: colors.foreground, letterSpacing: tracking.wide },
                ]}
              >
                save project
              </Text>
              <Text
                style={[styles.sub, { fontFamily: font.thin, color: colors.mutedForeground }]}
              >
                {layerCount} layer{layerCount !== 1 ? "s" : ""} · name it, then choose where it goes
              </Text>

              <TextInput
                testID="save-name-input"
                value={name}
                onChangeText={(v) => setName(v.slice(0, 64))}
                maxLength={64}
                placeholder="untitled loop"
                placeholderTextColor={colors.mutedForeground}
                autoFocus={false}
                returnKeyType="done"
                onSubmitEditing={press(onSave)}
                style={[
                  styles.input,
                  {
                    fontFamily: font.light,
                    color: colors.foreground,
                    borderColor: colors.line,
                    backgroundColor: "rgba(0,0,0,0.35)",
                  },
                ]}
                accessibilityLabel="Project name"
              />

              <TouchableOpacity
                testID="save-confirm"
                onPress={press(onSave)}
                style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                accessibilityRole="button"
                accessibilityLabel="Save project"
              >
                <Ionicons name="save-outline" size={16} color={colors.primaryForeground} />
                <Text style={[styles.primaryTxt, { fontFamily: font.thin, color: colors.primaryForeground }]}>
                  save
                </Text>
              </TouchableOpacity>

              <View style={styles.column}>
                <TouchableOpacity
                  testID="save-exit"
                  onPress={press(onSaveAndExit)}
                  style={[styles.secBtn, { borderColor: colors.border }]}
                  accessibilityRole="button"
                  accessibilityLabel="Save and go to menu"
                >
                  <Ionicons name="home-outline" size={15} color={colors.mutedForeground} />
                  <Text style={[styles.secTxt, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                    save + menu
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="save-finalize"
                  onPress={press(onFinalize)}
                  style={[styles.secBtn, { borderColor: colors.primary }]}
                  accessibilityRole="button"
                  accessibilityLabel="Save and move to final compilation"
                >
                  <Ionicons name="checkmark-done-outline" size={15} color={colors.primary} />
                  <Text style={[styles.secTxt, { fontFamily: font.thin, color: colors.primary }]}>
                    finalize
                  </Text>
                </TouchableOpacity>
              </View>

          <TouchableOpacity
            onPress={onClose}
            hitSlop={12}
            style={styles.close}
            accessibilityRole="button"
            accessibilityLabel="Close save dialog"
          >
                <Text style={[styles.closeTxt, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                  cancel
                </Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(7,9,13,0.78)",
    padding: 32,
  },
  card: {
    width: "100%",
    maxHeight: "82%",
    borderRadius: 24,
    borderWidth: 1,
    padding: 22,
  },
  body: {
    gap: 12,
  },
  title: { fontSize: 15, textAlign: "center" },
  sub: { fontSize: 12, textAlign: "center" },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 13,
    fontSize: 15,
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    borderRadius: 14,
  },
  primaryTxt: { fontSize: 14, letterSpacing: 2 },
  row: { flexDirection: "row", gap: 10 },
  column: { gap: 10 },
  secBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  secTxt: { fontSize: 13, letterSpacing: 1.5 },
  close: { alignItems: "center", paddingVertical: 10, paddingHorizontal: 24 },
  closeTxt: { fontSize: 12, letterSpacing: 2 },
});

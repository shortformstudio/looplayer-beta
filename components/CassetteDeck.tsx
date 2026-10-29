import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import Animated, { type AnimatedStyle } from "react-native-reanimated";
import { font } from "@/constants/typography";

export type DeckSymbol = "dot" | "triangle" | "square";

interface DeckKeyProps {
  testID?: string;
  label: string;
  symbol: DeckSymbol;
  symbolColor: string;
  /** Lit face — recording red, armed yellow. */
  lit?: boolean;
  litColor?: string;
  onPress: () => void;
  disabled?: boolean;
  accessibilityLabel: string;
  accessibilityHint?: string;
  /** Extra animated style for the key face — applied INSIDE the press
   *  target so motion never moves the touchable's own box. */
  faceStyle?: AnimatedStyle<ViewStyle>;
}

function DeckGlyph({ symbol, color }: { symbol: DeckSymbol; color: string }) {
  if (symbol === "dot") {
    return <View style={[styles.dot, { backgroundColor: color }]} />;
  }
  if (symbol === "square") {
    return <View style={[styles.square, { backgroundColor: color }]} />;
  }
  return <View style={[styles.triangle, { borderLeftColor: color }]} />;
}

/**
 * DeckKey — one chunky cassette-deck key. Beveled plastic face (light top
 * edge, dark bottom edge + drop shadow), symbol over a tiny caps label.
 * Static styling only — press feedback is opacity, so reduced-motion
 * devices get the identical control with zero animation.
 */
export function DeckKey({
  testID,
  label,
  symbol,
  symbolColor,
  lit = false,
  litColor,
  onPress,
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
  faceStyle,
}: DeckKeyProps) {
  return (
    <TouchableOpacity
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.75}
      style={[styles.key, { opacity: disabled ? 0.3 : 1 }]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
    >
      <Animated.View
        style={[
          styles.face,
          faceStyle,
          {
            backgroundColor: lit && litColor ? litColor : DECK_IVORY,
            borderTopColor: "rgba(255,255,255,0.28)",
            borderLeftColor: "rgba(255,255,255,0.14)",
            borderBottomColor: "rgba(0,0,0,0.55)",
            borderRightColor: "rgba(0,0,0,0.4)",
            shadowColor: lit ? symbolColor : "#000",
          },
        ]}
      >
        <DeckGlyph symbol={symbol} color={symbolColor} />
        <Text
          style={[
            styles.caption,
            {
              fontFamily: font.thin,
              color: lit ? DECK_INK : "rgba(26,28,32,0.62)",
            },
          ]}
        >
          {label}
        </Text>
      </Animated.View>
    </TouchableOpacity>
  );
}

/**
 * DeckPlate — the charcoal strip the transport keys sit in, with a top
 * highlight and a screw at each end. Purely presentational.
 */
export function DeckPlate({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.plate}>
      <View style={styles.plateSheen} pointerEvents="none" />
      <View style={styles.screwLeft}>
        <View style={styles.screwSlot} />
      </View>
      <View style={styles.keys}>{children}</View>
      <View style={styles.screwRight}>
        <View style={styles.screwSlot} />
      </View>
    </View>
  );
}

const KEY_W = 64;
const KEY_H = 46;

/** Ivory deck plastic — hardware, not theme. Symbols print dark on it. */
export const DECK_IVORY = "#e8e2d4";
export const DECK_INK = "#1a1c20";

const styles = StyleSheet.create({
  key: {
    width: KEY_W + 8,
    alignItems: "center",
    justifyContent: "center",
  },
  face: {
    width: KEY_W,
    height: KEY_H,
    borderRadius: 8,
    borderTopWidth: 1.5,
    borderLeftWidth: 1,
    borderBottomWidth: 2.5,
    borderRightWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.5,
    shadowRadius: 3,
    elevation: 3,
  },
  dot: {
    width: 17,
    height: 17,
    borderRadius: 9,
  },
  square: {
    width: 15,
    height: 15,
    borderRadius: 2,
  },
  triangle: {
    width: 0,
    height: 0,
    marginLeft: 3,
    borderTopWidth: 9,
    borderTopColor: "transparent",
    borderBottomWidth: 9,
    borderBottomColor: "transparent",
    borderLeftWidth: 15,
  },
  caption: {
    fontSize: 8,
    letterSpacing: 1.5,
  },
  plate: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(18,20,24,0.85)",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.09)",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 4,
    position: "relative",
    overflow: "hidden",
  },
  plateSheen: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  keys: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  screwLeft: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  screwRight: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  screwSlot: {
    width: 5,
    height: 1.5,
    backgroundColor: "rgba(0,0,0,0.6)",
    transform: [{ rotate: "38deg" }],
  },
});

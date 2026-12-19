import React from "react";
import { Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { BLUE, BLUE_DEEP, METAL } from "@/constants/colors";
import { font } from "@/constants/typography";

/**
 * CornerScrew — 12×12 machined metallic screw with 40deg slot.
 * Mirrors `.screw` from skills/moonpond-design-directive/SKILL.md:
 *   radial-gradient(circle at 35% 30%, #f2efe9, #7a7065 60%, #384344)
 *   slot: height 2px, #384344, rotate(40deg)
 */
export function CornerScrew({
  style,
}: {
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View pointerEvents="none" style={[styles.screw, style]}>
      <LinearGradient
        colors={[METAL.bone, METAL.screwMid, METAL.screwShadow]}
        locations={[0, 0.6, 1]}
        start={{ x: 0.25, y: 0.2 }}
        end={{ x: 0.85, y: 0.9 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.screwSlot} />
    </View>
  );
}

/**
 * FourScrews — renders 4 corner screws inset by `inset` (default 10px).
 */
export function FourScrews({
  inset = 10,
  topOnly = false,
}: {
  inset?: number;
  topOnly?: boolean;
}) {
  return (
    <>
      <CornerScrew style={{ top: inset, left: inset }} />
      <CornerScrew style={{ top: inset, right: inset }} />
      {!topOnly && (
        <>
          <CornerScrew style={{ bottom: inset, left: inset }} />
          <CornerScrew style={{ bottom: inset, right: inset }} />
        </>
      )}
    </>
  );
}

/**
 * FaceplateShell — machined dark-metal `.shell` faceplate washed in cobalt blue.
 *   linear-gradient(180deg, #3d4445 0%, #232b2e 9%, #141a1d 32%, #10141a 100%)
 *   + top 40% cobalt wash rgba(14,59,110,0.28) -> transparent
 *   + 1px border #333842 + bone top bevel rgba(242,239,233,0.14)
 *   + 4 corner screws.
 */
export function FaceplateShell({
  children,
  style,
  screwInset = 10,
  topScrewsOnly = false,
  testID,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  screwInset?: number;
  topScrewsOnly?: boolean;
  testID?: string;
}) {
  return (
    <View testID={testID} style={[styles.shell, style]}>
      <LinearGradient
        colors={[METAL.metal0, METAL.metal1, METAL.metal2, METAL.metal3]}
        locations={[0, 0.09, 0.32, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={[METAL.cobaltWashTop, METAL.cobaltWashClear]}
        locations={[0, 0.4]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
      />
      <View pointerEvents="none" style={styles.boneHighlight} />
      <FourScrews inset={screwInset} topOnly={topScrewsOnly} />
      {children}
    </View>
  );
}

/**
 * MoonpondCorePlate — recessed `.core` hardware plate with colloquial 2–3 word
 * lowercase glowing `#6fb4ce` nickname + `.mplogo` lockup directly underneath.
 */
export function MoonpondCorePlate({
  nickname,
  technicalTitle,
  children,
  style,
}: {
  nickname: string;
  technicalTitle?: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      {...(Platform.OS === "web" && technicalTitle ? ({ title: technicalTitle } as any) : {})}
      style={[styles.core, style]}
    >
      <View style={styles.coreTop}>
        <Text style={styles.coreNickname}>{nickname}</Text>
        <View style={styles.mpLogo}>
          <View style={styles.mpDot} />
          <Text style={styles.mpText}>moonpond</Text>
        </View>
      </View>
      {children}
    </View>
  );
}

/**
 * MoonpondLockup — standalone `.mplogo` brand lockup (7px glowing `#6fb4ce` dot + `moonpond`).
 */
export function MoonpondLockup({ centered = false }: { centered?: boolean }) {
  return (
    <View style={[styles.mpLogo, centered && { justifyContent: "center" }]}>
      <View style={styles.mpDot} />
      <Text style={styles.mpText}>moonpond</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: METAL.border,
    backgroundColor: METAL.metal3,
    overflow: "hidden",
    position: "relative",
    shadowColor: METAL.field,
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.7,
    shadowRadius: 34,
    elevation: 14,
  },
  boneHighlight: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: METAL.boneHighlight,
  },
  screw: {
    position: "absolute",
    width: 12,
    height: 12,
    borderRadius: 6,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: METAL.screwShadow,
    zIndex: 12,
  },
  screwSlot: {
    position: "absolute",
    left: 1,
    right: 1,
    top: 5,
    height: 2,
    backgroundColor: METAL.screwShadow,
    transform: [{ rotate: "40deg" }],
  },
  core: {
    borderWidth: 1,
    borderColor: METAL.coreBorder,
    borderRadius: 14,
    padding: 14,
    backgroundColor: METAL.coreBg,
  },
  coreTop: {
    alignItems: "flex-start",
  },
  coreNickname: {
    fontFamily: font.thin,
    fontWeight: "100",
    fontSize: 19,
    letterSpacing: 5.2,
    color: BLUE,
    textTransform: "lowercase",
    textShadowColor: "rgba(111,180,206,0.85)",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 16,
  },
  mpLogo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 6,
    marginBottom: 12,
  },
  mpDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: BLUE,
    shadowColor: BLUE,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.95,
    shadowRadius: 8,
  },
  mpText: {
    fontFamily: font.thin,
    fontWeight: "100",
    fontSize: 11,
    letterSpacing: 4.4,
    color: BLUE,
    textTransform: "lowercase",
    textShadowColor: BLUE_DEEP,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 10,
  },
});

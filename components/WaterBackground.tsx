import { View, StyleSheet } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { BLUE_DEEP, METAL } from "@/constants/colors";

interface WaterBackgroundProps {
  intensity?: number;
}

/** Clean flat metallic studio background — no circular overlays or animated patterns. */
export default function WaterBackground(_props: WaterBackgroundProps) {
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: METAL.field }]} pointerEvents="none">
      <LinearGradient
        colors={[METAL.field, METAL.metal3, BLUE_DEEP]}
        locations={[0, 0.72, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={[StyleSheet.absoluteFill, { opacity: 0.35 }]}
      />
    </View>
  );
}

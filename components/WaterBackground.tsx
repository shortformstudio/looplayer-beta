import React, { useEffect, useRef } from "react";
import { Animated, StyleSheet, useWindowDimensions } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { BLUE_DEEP, METAL } from "@/constants/colors";

// Cobalt-metal gradient layers keyed strictly to the Moonpond Blue-Glow Metallic palette
const GRADIENT_LAYERS: [string, string, ...string[]][] = [
  [METAL.field, METAL.metal3, METAL.metal2, BLUE_DEEP],
  [METAL.metal3, METAL.field, BLUE_DEEP, METAL.panel],
  [METAL.panel, METAL.metal2, METAL.field, METAL.metal1],
  [METAL.field, BLUE_DEEP, METAL.metal3, METAL.field],
];

interface WaterBackgroundProps {
  intensity?: number;
}

export default function WaterBackground({ intensity = 1 }: WaterBackgroundProps) {
  const { width: screenW, height: screenH } = useWindowDimensions();
  const anims = useRef(GRADIENT_LAYERS.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    const loops = anims.map((a, i) => {
      const period = 24000 + i * 8000;
      return Animated.loop(
        Animated.sequence([
          Animated.timing(a, {
            toValue: 1,
            duration: period / 2,
            useNativeDriver: true,
          }),
          Animated.timing(a, {
            toValue: 0,
            duration: period / 2,
            useNativeDriver: true,
          }),
        ]),
      );
    });

    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [anims]);

  return (
    <>
      {GRADIENT_LAYERS.map((gradientColors, i) => (
        <Animated.View
          key={i}
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              opacity: anims[i].interpolate({
                inputRange: [0, 0.5, 1],
                outputRange: [0.06, 0.28 * intensity, 0.06],
              }),
              width: screenW,
              height: screenH,
            },
          ]}
        >
          <LinearGradient
            colors={gradientColors}
            start={{ x: 0.2, y: 0 }}
            end={{ x: 0.8, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      ))}
    </>
  );
}

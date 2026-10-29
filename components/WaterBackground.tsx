import React, { useEffect, useRef } from "react";
import { Animated, StyleSheet, useWindowDimensions } from "react-native";
import { LinearGradient } from "expo-linear-gradient";

// Moss-water gradient families, keyed to the Valkyrie void (#060d06) —
// the same painted-water-under-glass treatment from the Lumina directive,
// re-homed onto looplayer's green-black stream bed.
const GRADIENT_LAYERS: [string, string, ...string[]][] = [
  ["#060D06", "#0A1A14", "#061212", "#0D1A1A"],
  ["#0A1410", "#080E0C", "#0B1814", "#060D06"],
  ["#061212", "#0D1A1A", "#0A1A14", "#080E0C"],
  ["#0B1814", "#060D06", "#080E0C", "#0A1410"],
];

interface WaterBackgroundProps {
  intensity?: number;
}

/**
 * "Painted Water Under Glass" — multiple gradient layers with slowly
 * oscillating opacity create a breathing, living water-bed effect without
 * shaders. Each layer cycles independently at a different period so the
 * eye never catches a static frame.
 */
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
  }, []);

  return (
    <>
      {GRADIENT_LAYERS.map((gradientColors, i) => (
        <Animated.View
          key={i}
          style={[
            StyleSheet.absoluteFill,
            {
              opacity: anims[i].interpolate({
                inputRange: [0, 0.5, 1],
                outputRange: [0.08, 0.35 * intensity, 0.08],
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

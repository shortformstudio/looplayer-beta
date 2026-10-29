import { useCallback, useRef, useState } from "react";
import { Platform } from "react-native";
import { CameraView, useCameraPermissions, useMicrophonePermissions } from "expo-camera";
import { useSharedValue, useAnimatedStyle, withSequence, withTiming } from "react-native-reanimated";
import * as Haptics from "expo-haptics";

type RatioKind = "1:1" | "4:5" | "9:16";

const RATIO_MAP: Record<RatioKind, "1:1" | "4:3" | "16:9"> = {
  "1:1": "1:1",
  "4:5": "4:3",
  "9:16": "16:9",
};

export function useCameraStage({ paramRatio }: { paramRatio?: RatioKind }) {
  const cameraRef = useRef<CameraView>(null);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [micPermission, requestMicPermission] = useMicrophonePermissions();
  const [facing, setFacing] = useState<"front" | "back">("back");
  const cameraReady = useRef(false);
  const cameraFrameSize = useRef({ w: 0, h: 0 });

  const focusOpacity = useSharedValue(0);
  const focusScale = useSharedValue(1.5);
  const [focusPoint, setFocusPoint] = useState<{ x: number; y: number } | null>(null);
  const focusAnimStyle = useAnimatedStyle(() => ({
    opacity: focusOpacity.value,
    transform: [{ scale: focusScale.value }],
  }));

  const triggerFocusIndicator = useCallback((x: number, y: number) => {
    setFocusPoint({ x, y });
    focusOpacity.value = 1;
    focusScale.value = 1.5;
    focusOpacity.value = withSequence(
      withTiming(1, { duration: 80 }),
      withTiming(0, { duration: 600 }),
    );
    focusScale.value = withTiming(0.6, { duration: 600 });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, [focusOpacity, focusScale]);

  const cameraRatio = paramRatio ? RATIO_MAP[paramRatio] : undefined;

  return {
    cameraRef,
    cameraPermission,
    requestCameraPermission,
    micPermission,
    requestMicPermission,
    facing,
    setFacing,
    cameraReady,
    cameraFrameSize,
    focusOpacity,
    focusScale,
    focusPoint,
    focusAnimStyle,
    triggerFocusIndicator,
    cameraRatio,
  };
}

import { useCallback } from "react";
import { Alert, Platform } from "react-native";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import type { Phase, PendingLoop } from "@/lib/loopTypes";

export function useExitGuard({
  phase,
  pendingLoop,
  disarmRecording,
  discardPending,
  confirmBracket,
  restorePlaybackAudioMode,
  stopRecording,
  stopFlag,
}: {
  phase: Phase;
  pendingLoop: PendingLoop | null;
  disarmRecording: () => void;
  discardPending: () => void;
  confirmBracket: (ms?: number, volume?: number) => void;
  restorePlaybackAudioMode: () => Promise<void>;
  stopRecording: () => void;
  stopFlag: React.MutableRefObject<boolean>;
}) {
  const handleExit = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (phase === "recording") {
      Alert.alert("Recording in progress", "Stop the recording before leaving.", [
        { text: "Stay", style: "cancel" },
        {
          text: "Stop & Leave",
          style: "destructive",
          onPress: () => {
            stopFlag.current = true;
            stopRecording();
            setTimeout(() => router.back(), 200);
          },
        },
      ]);
      return;
    }
    if (phase === "armed") {
      disarmRecording();
      router.back();
      return;
    }
    if (pendingLoop) {
      Alert.alert("Unsaved take", "You have an unconfirmed take.", [
        { text: "Stay", style: "cancel" },
        {
          text: "Discard & Leave",
          style: "destructive",
          onPress: () => {
            discardPending();
            router.back();
          },
        },
        {
          text: "Keep & Leave",
          onPress: () => {
            confirmBracket();
            router.back();
          },
        },
      ]);
      return;
    }
    if (router.canGoBack()) {
      restorePlaybackAudioMode();
      router.back();
    } else {
      restorePlaybackAudioMode();
      router.replace("/");
    }
  }, [
    phase,
    pendingLoop,
    disarmRecording,
    discardPending,
    confirmBracket,
    restorePlaybackAudioMode,
    stopRecording,
    stopFlag,
  ]);

  return handleExit;
}

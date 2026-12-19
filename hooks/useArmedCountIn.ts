import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import * as Haptics from "expo-haptics";
import { prewarmAudioInput } from "@/utils/audio-recording";

/** Fire the armed trigger this far before the boundary — with the warm
 *  audio input stream ready, capture begins reliably before Beat 1 and
 *  overdubWindowOffsetMs trims the exact pre-roll to sample-accurate phase 0. */
const ARM_TRIGGER_LEAD_MS = 240;

export function useArmedCountIn({
  isArmed,
  isRecording,
  masterDuration,
  beatsPerLoop,
  getPlaybackPosition,
  subscribePlayback,
  beginRecording,
  cameraReady,
  audioOnly = false,
  reducedMotion,
  extendDisarmTimer,
}: {
  isArmed: boolean;
  isRecording: boolean;
  masterDuration: number | null;
  beatsPerLoop: number;
  getPlaybackPosition: () => number | null;
  subscribePlayback: (cb: (pos: number) => void) => () => void;
  beginRecording: () => Promise<void>;
  cameraReady: React.MutableRefObject<boolean>;
  /** When true, no camera stream is required to trigger the downbeat capture. */
  audioOnly?: boolean;
  reducedMotion: boolean;
  /** Reset the disarm timer so it doesn't fire during the active count-in. */
  extendDisarmTimer: () => void;
}) {
  const [armRemainingFrac, setArmRemainingFrac] = useState(0);
  const armTriggeredRef = useRef(false);
  const beatIdxRef = useRef(-1);
  const [beatFlashKey, setBeatFlashKey] = useState(0);

  const handleArmTrigger = useCallback(async () => {
    if (!isArmed) return;
    // Camera warm-up gate (G23): in video mode, if the camera isn't ready yet,
    // skip this loop boundary — the armed state persists and the next boundary triggers.
    // In audio-only mode, no camera is in the path so recording fires immediately.
    if (!audioOnly && !cameraReady.current) {
      armTriggeredRef.current = false;
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await beginRecording();
  }, [isArmed, beginRecording, cameraReady, audioOnly]);

  // The armed count-in, rendered as light: the remaining segment of the
  // master loop glows and closes in toward the boundary — when it closes,
  // the recording begins.
  useEffect(() => {
    if (!isArmed || !masterDuration) {
      setArmRemainingFrac(0);
      return;
    }
    armTriggeredRef.current = false;
    if (Platform.OS === "web") {
      void prewarmAudioInput();
    }
    // Extend the disarm timer so it doesn't fire mid-count-in.
    // The timer covers the remaining portion of the current loop plus a buffer.
    extendDisarmTimer();
    const startPos = getPlaybackPosition() ?? 0;
    setArmRemainingFrac(Math.max(0, Math.min(1, 1 - startPos / masterDuration)));
    return subscribePlayback((pos) => {
      const remainingMs = masterDuration - pos;
      setArmRemainingFrac(Math.max(0, Math.min(1, remainingMs / masterDuration)));
      if (!armTriggeredRef.current && remainingMs <= ARM_TRIGGER_LEAD_MS) {
        armTriggeredRef.current = true;
        handleArmTrigger();
      }
    });
  }, [isArmed, masterDuration, subscribePlayback, getPlaybackPosition, handleArmTrigger]);

  // Downbeat pulse while recording — keeps the performer anchored to the
  // grid with a light haptic and a gold flash on the record button.
  useEffect(() => {
    if (!isRecording) {
      beatIdxRef.current = -1;
      return;
    }
    if (!masterDuration) return;
    return subscribePlayback((pos) => {
      const beatMs = masterDuration / beatsPerLoop;
      const idx = Math.floor(pos / beatMs);
      if (idx === beatIdxRef.current) return;
      beatIdxRef.current = idx;
      if (idx % beatsPerLoop === 0) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        if (!reducedMotion) setBeatFlashKey((k) => k + 1);
      }
    });
  }, [isRecording, masterDuration, beatsPerLoop, subscribePlayback, reducedMotion]);

  return {
    armRemainingFrac,
    beatFlashKey,
    handleArmTrigger,
  };
}

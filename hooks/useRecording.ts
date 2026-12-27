import { useCallback, useRef } from "react";
import { Alert, Platform } from "react-native";
import type { CameraView } from "expo-camera";
import type { MutableRefObject } from "react";
import { AudioModule, type AudioMode, type AudioRecorder } from "expo-audio";
import { createVideoPlayer } from "expo-video";
import { pollUntil } from "@/utils/poll";
import { WebRecorder, measureMediaDuration } from "@/utils/web-recording";
import { AudioOnlyRecorder } from "@/utils/audio-recording";
import { buildNativeRecordingOptions } from "@/lib/captureProfile";
import { nowMs } from "@/context/LoopClockProvider";
import { alignOverdubBufferToMaster, analyzeAudio } from "@/utils/audio-analysis";

/**
 * Probe a recorded file's true media duration via a throwaway player.
 * Mirrors the web measureMediaDuration fix: the stopwatch includes
 * recorder spin-up the file does not carry, and anchoring to elapsed
 * leaves the endpoint hanging past the audio tail (silence each loop).
 * Bails fast so stop → playback stays snappy; null means use elapsed.
 */
async function probeNativeMediaDuration(uri: string): Promise<number | null> {
  try {
    const p = createVideoPlayer({ uri });
    try {
      // duration (seconds) lands once the header parses; bail fast so
      // stop → playback stays snappy.
      let probed: number | null = null;
      await pollUntil(() => {
        const d = (p as unknown as { duration?: number }).duration;
        if (typeof d === "number" && d > 0 && Number.isFinite(d)) {
          probed = Math.round(d * 1000);
          return true;
        }
        return false;
      }, 2000, 20);
      return probed;
    } finally {
      try {
        p.pause();
        p.release();
      } catch {}
    }
  } catch {}
  return null;
}

export function useRecording({
  startRecording,
  stampCaptureStart,
  stopAndMeasure,
  abortRecording,
  onRecordingCompleteWithRaw,
  disarmRecording,
  cameraRef,
  cameraReady,
  audioRecordMode,
  queueAudioMode,
  monitorRoute,
  audioOnly = false,
  masterDuration = null,
  workflowMode = "guided",
  getRecordingBoundaryOffset,
}: {
  startRecording: () => void;
  /** Called from the recorder's real start event to anchor the take. */
  stampCaptureStart: (atMs: number) => void;
  stopAndMeasure: () => number;
  abortRecording: () => void;
  onRecordingCompleteWithRaw: (
    uri: string,
    durationMs: number,
    rawUri: string,
    rawDuration: number,
    analysis?: any,
    boundaryOffsetOverride?: number
  ) => void;
  disarmRecording: () => void;
  cameraRef: MutableRefObject<CameraView | null>;
  cameraReady: MutableRefObject<boolean>;
  audioRecordMode: MutableRefObject<boolean>;
  queueAudioMode: (mode: Partial<AudioMode>) => Promise<void>;
  monitorRoute: string;
  /** Audio-only capture: skip the camera entirely and take the mic at the
   *  capture profile's high fidelity (48 kHz, speech DSP off). The take
   *  becomes a pure audio container — no video artifact to post-edit around. */
  audioOnly?: boolean;
  masterDuration?: number | null;
  workflowMode?: "guided" | "freeplay";
  getRecordingBoundaryOffset?: () => number | null;
}) {
  const recordingActive = useRef(false);
  const stopFlag = useRef(false);
  const webRecorderRef = useRef<WebRecorder | null>(null);
  const audioRecorderRef = useRef<AudioOnlyRecorder | null>(null);
  const nativeAudioRecorderRef = useRef<{
    recorder: AudioRecorder;
    stopResolve: (() => void) | null;
    maxTimer: ReturnType<typeof setTimeout> | null;
  } | null>(null);

  const beginRecording = useCallback(async () => {
    if (recordingActive.current) return;
    recordingActive.current = true;
    stopFlag.current = false;

    if (Platform.OS === "web") {
      // ── Audio-only capture: no camera in the path at all ──────────────
      if (audioOnly) {
        try {
          startRecording();
          const recorder = new AudioOnlyRecorder();
          recorder.onCaptureStart = stampCaptureStart;
          audioRecorderRef.current = recorder;
          const result = await recorder.start({ maxDuration: 300 });
          audioRecorderRef.current = null;
          const elapsed = stopAndMeasure();
          recordingActive.current = false;
          if (result?.uri && elapsed > 0) {
            // Parallelize analysis and media probe (same lag fix as video).
            const [analysis, measuredDur] = await Promise.all([
              analyzeAudio(result.uri).catch(() => undefined),
              measureMediaDuration(result.uri).catch(() => null),
            ]);
            const rawDuration =
              (analysis?.decodedDurationMs && analysis.decodedDurationMs > 0
                ? analysis.decodedDurationMs
                : null) ??
              (measuredDur && measuredDur > 0 ? measuredDur : elapsed);
            const offset = getRecordingBoundaryOffset?.() ?? null;
            const bufDurMs = analysis?.audioBuffer ? analysis.audioBuffer.duration * 1000 : 0;
            if (
              workflowMode !== "freeplay" &&
              masterDuration &&
              masterDuration > 0 &&
              offset !== null &&
              analysis?.audioBuffer &&
              (rawDuration < offset + masterDuration + 20 || bufDurMs < offset + masterDuration + 20)
            ) {
              const aligned = await alignOverdubBufferToMaster(
                analysis.audioBuffer,
                masterDuration,
                offset
              );
              if (aligned) {
                onRecordingCompleteWithRaw(
                  aligned.uri,
                  elapsed,
                  aligned.uri,
                  aligned.durationMs,
                  {
                    ...analysis,
                    waveformData: aligned.waveformData,
                    decodedDurationMs: aligned.durationMs,
                  },
                  0
                );
              } else {
                onRecordingCompleteWithRaw(result.uri, elapsed, result.uri, rawDuration, analysis);
              }
            } else {
              onRecordingCompleteWithRaw(result.uri, elapsed, result.uri, rawDuration, analysis);
            }
          } else {
            disarmRecording();
            Alert.alert("Recording Error", "The recording was too short to use.");
          }
          stopFlag.current = false;
        } catch (e: unknown) {
          abortRecording();
          recordingActive.current = false;
          audioRecorderRef.current?.dispose();
          audioRecorderRef.current = null;
          if (!stopFlag.current) {
            const message = e instanceof Error ? e.message : "Recording failed unexpectedly.";
            console.warn("[record] audio recorder failed mid-take:", message);
            Alert.alert("Recording Error", message);
          }
          stopFlag.current = false;
        }
        return;
      }

      try {
        // Camera warm-up gate (G23): retry with a short poll instead of throwing.
        // Generous window — on a cold mount the stream can take seconds.
        if (!cameraReady.current) {
          for (let i = 0; i < 20; i++) {
            await new Promise((r) => setTimeout(r, 250));
            if (cameraReady.current) break;
          }
          if (!cameraReady.current) {
            throw new Error("Camera stream not ready. Wait a moment and try again.");
          }
        }
        // Find the camera video element — try the data-role selector first,
        // then fall back to any video element in the camera frame area.
        let videoEl = document.querySelector<HTMLVideoElement>(
          '[data-role="camera-preview"] video'
        );
        if (!videoEl || !videoEl.srcObject) {
          videoEl = document.querySelector<HTMLVideoElement>(
            '[data-role="camera-preview"] video, .cameraStage video, .cameraFrame video'
          );
        }
        if (!videoEl || !videoEl.srcObject) {
          // Last resort: find any active video element with a camera stream
          const allVideos = document.querySelectorAll<HTMLVideoElement>('video');
          for (const v of allVideos) {
            if (v.srcObject && (v.srcObject as MediaStream).getVideoTracks?.().length > 0) {
              videoEl = v;
              break;
            }
          }
        }
        // Wait for srcObject to be attached (camera may have just mounted)
        if (videoEl && !videoEl.srcObject) {
          for (let w = 0; w < 20; w++) {
            await new Promise((r) => setTimeout(r, 150));
            if (videoEl.srcObject) break;
          }
        }
        if (!videoEl || !videoEl.srcObject) {
          throw new Error("Camera stream not ready. Refresh the page and re-grant camera permissions.");
        }
        // Dispatch START_RECORDING only after the camera is confirmed ready.
        startRecording();
        const recorder = new WebRecorder();
        recorder.onCaptureStart = stampCaptureStart;
        webRecorderRef.current = recorder;
        const result = await recorder.start(videoEl, { maxDuration: 300 });
        webRecorderRef.current = null;
        const elapsed = stopAndMeasure();
        recordingActive.current = false;
        if (result?.uri && elapsed > 0) {
          // Parallelize analysis and media probe to eliminate post-recording lag
          const [analysis, measuredDur] = await Promise.all([
            analyzeAudio(result.uri).catch(() => undefined),
            measureMediaDuration(result.uri).catch(() => null),
          ]);
          // Anchor strictly to decoded PCM duration (or media probe) to eliminate WebM metadata & stopwatch skew
          const rawDuration =
            (analysis?.decodedDurationMs && analysis.decodedDurationMs > 0
              ? analysis.decodedDurationMs
              : null) ??
            (measuredDur && measuredDur > 0 ? measuredDur : elapsed);
          const offset = getRecordingBoundaryOffset?.() ?? null;
          const bufDurMs = analysis?.audioBuffer ? analysis.audioBuffer.duration * 1000 : 0;
          if (
            workflowMode !== "freeplay" &&
            masterDuration &&
            masterDuration > 0 &&
            offset !== null &&
            analysis?.audioBuffer &&
            (rawDuration < offset + masterDuration + 20 || bufDurMs < offset + masterDuration + 20)
          ) {
            const aligned = await alignOverdubBufferToMaster(
              analysis.audioBuffer,
              masterDuration,
              offset
            );
            if (aligned) {
              // Keep videoUri = result.uri (so VideoStack plays the camera video) while
              // fullRecordingUri = aligned.uri (so webMixEngine & WAV export play the phase-locked audio!)
              onRecordingCompleteWithRaw(
                result.uri,
                elapsed,
                aligned.uri,
                aligned.durationMs,
                {
                  ...analysis,
                  waveformData: aligned.waveformData,
                  decodedDurationMs: aligned.durationMs,
                },
                0
              );
            } else {
              onRecordingCompleteWithRaw(result.uri, elapsed, result.uri, rawDuration, analysis);
            }
          } else {
            onRecordingCompleteWithRaw(result.uri, elapsed, result.uri, rawDuration, analysis);
          }
        } else {
          disarmRecording();
          Alert.alert("Recording Error", "The recording was too short to use.");
        }
        stopFlag.current = false;
      } catch (e: unknown) {
        abortRecording();
        recordingActive.current = false;
        webRecorderRef.current?.dispose();
        webRecorderRef.current = null;
        if (!stopFlag.current) {
          const message = e instanceof Error ? e.message : "Recording failed unexpectedly.";
          console.warn("[record] recorder failed mid-take:", message);
          Alert.alert("Recording Error", message);
        }
        stopFlag.current = false;
      }
      return;
    }

    try {
      // One category switch per overdub session: enter play-and-record mode
      // and stay there until the project resets.
      if (!audioRecordMode.current) {
        await queueAudioMode({
          allowsRecording: true,
          playsInSilentMode: true,
          shouldPlayInBackground: false,
          interruptionMode: "doNotMix",
          shouldRouteThroughEarpiece: monitorRoute === "earpiece",
        });
        audioRecordMode.current = true;
      }
      // Dispatch START_RECORDING only after the audio session is configured.
      startRecording();

      if (audioOnly) {
        const opts = buildNativeRecordingOptions();
        const recorder = new AudioModule.AudioRecorder(opts as any);
        await (recorder as any).prepareToRecordAsync(opts);
        let stopResolve: (() => void) | null = null;
        const waitForStop = new Promise<void>((res) => {
          stopResolve = res;
        });
        const maxTimer = setTimeout(() => {
          stopResolve?.();
        }, 300_000);
        nativeAudioRecorderRef.current = { recorder, stopResolve, maxTimer };
        recorder.record();
        stampCaptureStart(nowMs());
        await waitForStop;
        clearTimeout(maxTimer);
        nativeAudioRecorderRef.current = null;
        await recorder.stop();
        const uri = recorder.uri;
        const elapsed = stopAndMeasure();
        recordingActive.current = false;
        if (uri && elapsed > 0) {
          const [analysis, measuredDur] = await Promise.all([
            analyzeAudio(uri).catch(() => undefined),
            probeNativeMediaDuration(uri).catch(() => null),
          ]);
          const rawDuration = measuredDur && measuredDur > 0 ? measuredDur : elapsed;
          onRecordingCompleteWithRaw(uri, elapsed, uri, rawDuration, analysis);
        } else {
          disarmRecording();
          Alert.alert("Recording Error", "The recording was too short to use.");
        }
        stopFlag.current = false;
        return;
      }

      const result = await cameraRef.current?.recordAsync({
        maxDuration: 300,
        codec: Platform.OS === "ios" ? "hvc1" : undefined,
      });
      const elapsed = stopAndMeasure();
      recordingActive.current = false;
      if (result?.uri && elapsed > 0) {
        // Parallelize analysis and media probe to eliminate post-recording lag
        const [analysis, measuredDur] = await Promise.all([
          analyzeAudio(result.uri).catch(() => undefined),
          probeNativeMediaDuration(result.uri).catch(() => null),
        ]);
        // Anchor strictly to measured media duration to eliminate stopwatch skew
        const rawDuration = measuredDur && measuredDur > 0 ? measuredDur : elapsed;
        onRecordingCompleteWithRaw(result.uri, elapsed, result.uri, rawDuration, analysis);
      } else {
        disarmRecording();
        Alert.alert("Recording Error", "The recording was too short to use.");
      }
    } catch (e) {
      if (nativeAudioRecorderRef.current) {
        clearTimeout(nativeAudioRecorderRef.current.maxTimer ?? undefined);
        try {
          await nativeAudioRecorderRef.current.recorder.stop();
        } catch {}
        nativeAudioRecorderRef.current = null;
      }
      abortRecording();
      recordingActive.current = false;
      if (!stopFlag.current) {
        const message = e instanceof Error ? e.message : "Recording failed unexpectedly.";
        console.warn("[record] recordAsync failed mid-take:", message);
        Alert.alert("Recording Error", message);
      }
      stopFlag.current = false;
    }
  }, [startRecording, stampCaptureStart, stopAndMeasure, abortRecording, onRecordingCompleteWithRaw, disarmRecording, queueAudioMode, monitorRoute, cameraRef, cameraReady, audioRecordMode, audioOnly, masterDuration, workflowMode, getRecordingBoundaryOffset]);

  const stopRecording = useCallback(() => {
    if (Platform.OS === "web") {
      // Route to whichever web recorder is live: audio-only takes skip the
      // camera recorder entirely.
      if (audioOnly) {
        audioRecorderRef.current?.stop();
      } else {
        webRecorderRef.current?.stop();
      }
    } else if (audioOnly) {
      if (nativeAudioRecorderRef.current) {
        if (nativeAudioRecorderRef.current.maxTimer) {
          clearTimeout(nativeAudioRecorderRef.current.maxTimer);
        }
        nativeAudioRecorderRef.current.stopResolve?.();
      }
    } else {
      try {
        cameraRef.current?.stopRecording();
      } catch {
        /* recording already finished */
      }
    }
  }, [cameraRef, audioOnly]);

  return {
    recordingActive,
    stopFlag,
    webRecorderRef,
    audioRecorderRef,
    nativeAudioRecorderRef,
    beginRecording,
    stopRecording,
  };
}

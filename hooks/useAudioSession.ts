import { useCallback, useEffect, useRef, useState } from "react";
import { setAudioModeAsync, type AudioMode } from "expo-audio";
import type { MonitorRoute } from "@/components/MonitorSheet";
import { useLoopPersistence } from "@/context/LoopPersistenceProvider";

export function useAudioSession({
  monitorOn,
  restorePlaybackAudioMode,
  phase,
}: {
  monitorOn: boolean;
  restorePlaybackAudioMode: () => void;
  phase: string;
}) {
  /** True once the audio session is in play-and-record mode (overdub). */
  const audioRecordMode = useRef(false);

  /** Serializes all audio-mode changes — concurrent setAudioModeAsync calls
   *  crash on iOS. Every caller goes through this chain. */
  const audioModeChain = useRef<Promise<void>>(Promise.resolve());

  const queueAudioMode = useCallback((mode: Partial<AudioMode>) => {
    const next = audioModeChain.current
      .catch(() => {})
      .then(() => setAudioModeAsync(mode).catch(() => {}));
    audioModeChain.current = next;
    return next;
  }, []);

  const [monitorVolume, setMonitorVolume] = useState(0.85);
  const [monitorRoute, setMonitorRoute] = useState<MonitorRoute>("auto");
  const { saveMonitorRoute, saveMonitorVolume, loadMonitorPrefs } = useLoopPersistence();

  const applyAudioMode = useCallback(() => {
    queueAudioMode({
      allowsRecording: audioRecordMode.current,
      playsInSilentMode: true,
      shouldPlayInBackground: false,
      interruptionMode: monitorOn ? "doNotMix" : "duckOthers",
      shouldRouteThroughEarpiece: monitorRoute === "earpiece",
    });
  }, [monitorOn, monitorRoute, queueAudioMode]);

  const applyAudioModeRef = useRef<() => void>(() => {});
  applyAudioModeRef.current = applyAudioMode;

  const audioModeSkippedFirst = useRef(false);
  useEffect(() => {
    if (!audioModeSkippedFirst.current) {
      audioModeSkippedFirst.current = true;
      return;
    }
    if (phase === "recording") return;
    // Continuous overdub session: the OS category enters play-and-record
    // once and stays there across takes. Resetting the latch on every stop
    // flips the category underneath freshly-kicked players (silence or
    // glitched layers on device), so reset only on idle (project cleared)
    // and re-apply params otherwise — same values mean no OS flip.
    if (audioRecordMode.current && phase === "idle") {
      audioRecordMode.current = false;
    }
    applyAudioMode();
  }, [applyAudioMode, phase]);

  useEffect(() => {
    return () => {
      restorePlaybackAudioMode();
    };
  }, [restorePlaybackAudioMode]);

  // Persisted monitor preferences — keys live in the persistence
  // provider; this hook keeps the live state.
  useEffect(() => {
    loadMonitorPrefs()
      .then(({ route: rawRoute, volume: v }) => {
        if (rawRoute) {
          const valid: MonitorRoute[] = ["auto", "headphones", "bluetooth", "speaker", "earpiece"];
          if (valid.includes(rawRoute as MonitorRoute)) {
            setMonitorRoute(rawRoute as MonitorRoute);
          }
        }
        if (v !== null) setMonitorVolume(v);
      })
      .catch(() => {});
  }, [loadMonitorPrefs]);

  const setMonitorRoutePersist = (route: MonitorRoute) => {
    setMonitorRoute(route);
    saveMonitorRoute(route);
  };

  const setMonitorVolumePersist = (v: number) => {
    setMonitorVolume(v);
    saveMonitorVolume(v);
  };

  return {
    audioRecordMode,
    queueAudioMode,
    applyAudioModeRef,
    monitorVolume,
    monitorRoute,
    setMonitorRoutePersist,
    setMonitorVolumePersist,
  };
}

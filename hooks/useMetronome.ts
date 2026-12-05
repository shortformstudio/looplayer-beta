import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import {
  startClickTrack,
  stopClickTrack,
  fireNativeClick,
  stopNativeClick,
  beatRemainingMs,
} from "@/utils/clickTrack";
import type { ClickTimeline } from "@/utils/clickTrack";
import { beatMs as beatUnit } from "@/lib/loopModel";

/**
 * Metronome (deliberation 14, candidate 1) — audible click during the
 * armed count-in and while recording, locked to the human beat grid.
 * Web: lookahead-scheduled oscillators on the shared graph (monitor-only
 * routing). Native: pre-generated wav fired from the monotonic clock.
 *
 * Monitor-only routing: the click lives on the monitor bus and never
 * plays out of the phone speaker. Both paths are gated on the monitor
 * toggle; native additionally requires a non-speaker route
 * (headphones / bluetooth / earpiece) before a single click fires.
 */
export function useMetronome({
  active,
  masterDuration,
  beatsPerLoop,
  getPlaybackPosition,
  subscribePlayback,
  getTimeline,
  epochVersion,
  monitorOn,
  monitorRoute,
}: {
  active: boolean;
  masterDuration: number | null;
  beatsPerLoop: number;
  getPlaybackPosition: () => number | null;
  subscribePlayback: (cb: (pos: number) => void) => () => void;
  /** Shared master timeline — the click grid is projected from it. */
  getTimeline: () => ClickTimeline | null;
  /** Bumped whenever the epoch re-anchors; the grid re-projects. */
  epochVersion: number;
  monitorOn: boolean;
  monitorRoute: string;
}) {
  const lastBeatRef = useRef(-1);

  useEffect(() => {
    if (!active || !masterDuration || !monitorOn) {
      stopClickTrack();
      stopNativeClick();
      lastBeatRef.current = -1;
      return;
    }
    if (Platform.OS === "web") {
      const sample = getTimeline();
      startClickTrack(
        {
          masterDuration,
          beatsPerLoop,
          epochMs: sample?.epochMs ?? Date.now(),
        },
        getTimeline
      );
      return () => stopClickTrack();
    }
    // Native: the click shares the OS output route with the layers, so
    // hold it unless monitoring runs to headphones / bluetooth / earpiece.
    // On speaker or auto the click stays silent — never out of the phone.
    const routeOk =
      monitorRoute === "headphones" ||
      monitorRoute === "bluetooth" ||
      monitorRoute === "earpiece";
    if (!routeOk) {
      stopNativeClick();
      lastBeatRef.current = -1;
      return;
    }
    // Native: schedule one click per beat from the clock ticks.
    const unsub = subscribePlayback((pos) => {
      const beatMs = beatUnit(masterDuration, beatsPerLoop);
      const idx = Math.floor(pos / beatMs);
      if (idx === lastBeatRef.current) return;
      lastBeatRef.current = idx;
      fireNativeClick(beatRemainingMs(pos, masterDuration, beatsPerLoop));
    });
    return () => {
      unsub();
      stopNativeClick();
    };
  }, [
    active,
    masterDuration,
    beatsPerLoop,
    getPlaybackPosition,
    subscribePlayback,
    getTimeline,
    epochVersion,
    monitorOn,
    monitorRoute,
  ]);
}

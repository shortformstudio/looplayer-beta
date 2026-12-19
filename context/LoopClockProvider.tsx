import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  clockNowMs,
  startNativeTimeline,
  stopNativeTimeline,
  subscribeLoopBoundaries,
  syncNativeTimeline,
} from "@/lib/nativeClock";

/**
 * Monotonic milliseconds — the native audio hardware clock when the
 * LooplayerEngine module is present (mach host time on iOS, CLOCK_MONOTONIC
 * on Android), performance.now() otherwise. The master clock must be immune
 * to NTP wall-clock jumps and to JS timer jitter alike: all phase math lives
 * in this domain (Ableton Link precedent — a stable monotonic host clock
 * projects the musical timeline).
 */
export function nowMs(): number {
  return clockNowMs();
}

/** Loop-boundary warning lead — matches VideoStack's SEEK_LEAD_MS so the
 *  native warning and the seek window point at the same instant. */
const BOUNDARY_WARNING_LEAD_MS = 150;

/** One shared read of the master timeline — the scheduling primitive every
 *  audio path projects from (see lib/clockMatrix.ts). */
export interface ClockTimeline {
  epochMs: number;
  nowMs: number;
  masterDurationMs: number;
}

interface LoopClockContextType {
  startClock: () => void;
  stopClock: () => void;
  getPlaybackPosition: () => number | null;
  subscribePlayback: (cb: (positionMs: number) => void) => () => void;
  getEpoch: () => number;
  setEpoch: (v: number) => void;
  getPausedOffset: () => number;
  setPausedOffset: (v: number) => void;
  isClockRunning: () => boolean;
  setMasterDuration: (md: number | null) => void;
  /** Gentle PLL-style drift correction — fold a fraction of the measured
   *  phase error between the audio clock and the master into the epoch. */
  nudgePhase: (correctionMs: number, weight?: number) => void;
  /** Sample the timeline once. null when the master length is unset. */
  getTimeline: () => ClockTimeline | null;
  /** Bumped whenever the epoch is re-anchored or the master length changes,
   *  so lookahead schedulers (the click grid) can re-project instead of
   *  drifting on a stale anchor. */
  epochVersion: number;
}

const LoopClockContext = createContext<LoopClockContextType | null>(null);

export function LoopClockProvider({ children }: { children: React.ReactNode }) {
  const clockEpoch = useRef<number>(0);
  const clockPausedOffset = useRef<number>(0);
  const clockTickTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const clockSubscribers = useRef<Set<(positionMs: number) => void>>(new Set());
  const masterDurationRef = useRef<number | null>(null);
  const [epochVersion, setEpochVersion] = useState(0);

  const tick = useCallback(() => {
    const md = masterDurationRef.current;
    if (!md || md <= 0) return;
    const position = ((nowMs() - clockEpoch.current) % md + md) % md;
    clockSubscribers.current.forEach((cb) => cb(position));
  }, []);

  const startClock = useCallback(() => {
    if (clockTickTimer.current) clearInterval(clockTickTimer.current);
    // UI notifier only — the audio paths read the clock on demand, and on
    // device the boundary schedule itself is armed on the host clock.
    clockTickTimer.current = setInterval(tick, 100);
    const md = masterDurationRef.current;
    if (md && md > 0) {
      startNativeTimeline(md, clockEpoch.current, BOUNDARY_WARNING_LEAD_MS);
    }
    setEpochVersion((v) => v + 1);
  }, [tick]);

  const stopClock = useCallback(() => {
    if (clockTickTimer.current) {
      clearInterval(clockTickTimer.current);
      clockTickTimer.current = null;
    }
    stopNativeTimeline();
  }, []);

  const getPlaybackPosition = useCallback((): number | null => {
    const md = masterDurationRef.current;
    if (!md || md <= 0) return null;
    // Paused: hold the frozen position — the epoch keeps drifting with
    // the monotonic clock while the tick loop is off, so pin to the paused
    // offset.
    if (clockTickTimer.current === null) return clockPausedOffset.current;
    return ((nowMs() - clockEpoch.current) % md + md) % md;
  }, []);

  const nudgePhase = useCallback((correctionMs: number, weight = 0.2) => {
    if (!Number.isFinite(correctionMs)) return;
    const capped = Math.max(-6, Math.min(6, correctionMs));
    // position = now − epoch; a master that runs ahead of the audio must
    // slow down → increase the epoch by the weighted error.
    clockEpoch.current += capped * weight;
    const md = masterDurationRef.current;
    if (md && md > 0) syncNativeTimeline(md, clockEpoch.current);
  }, []);

  const subscribePlayback = useCallback((cb: (positionMs: number) => void) => {
    clockSubscribers.current.add(cb);
    return () => {
      clockSubscribers.current.delete(cb);
    };
  }, []);

  const getEpoch = useCallback(() => clockEpoch.current, []);
  const setEpoch = useCallback((v: number) => {
    clockEpoch.current = v;
    const md = masterDurationRef.current;
    if (md && md > 0) syncNativeTimeline(md, v);
    setEpochVersion((n) => n + 1);
  }, []);
  const getPausedOffset = useCallback(() => clockPausedOffset.current, []);
  const setPausedOffset = useCallback((v: number) => { clockPausedOffset.current = v; }, []);
  const isClockRunning = useCallback(() => clockTickTimer.current !== null, []);
  const setMasterDuration = useCallback((md: number | null) => {
    masterDurationRef.current = md;
    if (md && md > 0) {
      syncNativeTimeline(md, clockEpoch.current);
    } else {
      stopNativeTimeline();
    }
    setEpochVersion((n) => n + 1);
  }, []);

  /** One shared timeline sample — the only thing scheduling code reads. */
  const getTimeline = useCallback((): ClockTimeline | null => {
    const md = masterDurationRef.current;
    if (!md || md <= 0) return null;
    return { epochMs: clockEpoch.current, nowMs: nowMs(), masterDurationMs: md };
  }, []);

  // Unmount guard — a leaked 100ms tick keeps six subscribers churning
  // past the provider's life, and a live native timeline keeps firing into
  // a dead tree.
  useEffect(() => {
    return () => {
      if (clockTickTimer.current) {
        clearInterval(clockTickTimer.current);
        clockTickTimer.current = null;
      }
      stopNativeTimeline();
    };
  }, []);

  // Native boundary warnings — armed on the host clock, delivered with a
  // measured lateness. They push an extra position update into the render
  // stream just before each boundary; phase C hands them to VideoStack as
  // the seek trigger instead of its own setTimeout chain.
  useEffect(() => {
    return subscribeLoopBoundaries(() => {
      if (clockTickTimer.current === null) return;
      tick();
    });
  }, [tick]);

  const value: LoopClockContextType = useMemo(
    () => ({
      startClock,
      stopClock,
      getPlaybackPosition,
      subscribePlayback,
      getEpoch,
      setEpoch,
      getPausedOffset,
      setPausedOffset,
      isClockRunning,
      setMasterDuration,
      nudgePhase,
      getTimeline,
      epochVersion,
    }),
    [
      startClock,
      stopClock,
      getPlaybackPosition,
      subscribePlayback,
      getEpoch,
      setEpoch,
      getPausedOffset,
      setPausedOffset,
      isClockRunning,
      setMasterDuration,
      nudgePhase,
      getTimeline,
      epochVersion,
    ]
  );

  return (
    <LoopClockContext.Provider value={value}>
      {children}
    </LoopClockContext.Provider>
  );
}

export function useLoopClock() {
  const ctx = useContext(LoopClockContext);
  if (!ctx) throw new Error("useLoopClock must be used within LoopClockProvider");
  return ctx;
}

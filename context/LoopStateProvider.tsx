import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { Platform } from "react-native";
import { setAudioModeAsync } from "expo-audio";
import * as Haptics from "expo-haptics";
import { File } from "expo-file-system";
import { syntheticWaveform, type AudioAnalysis } from "@/utils/audio-analysis";
import { clampBracketStart, defaultBracketMs, nudgeBracket } from "@/lib/loopModel";
import {
  reduceLoopIntent,
  logMachineEvent,
  type MachineState,
  type MachineEffect,
  type LoopIntent,
  type Transport,
  MAX_LOOPS,
} from "@/lib/loopMachine";
import type { Loop, Phase, PendingLoop, TrackPatch, SavedSession } from "@/lib/loopTypes";
import { useLoopClock, nowMs } from "./LoopClockProvider";
import { capturePhaseZeroOffsetMs } from "@/lib/clockMatrix";
import { useLoopPersistence } from "./LoopPersistenceProvider";
import { deleteMedia, loadMedia } from "@/utils/webMediaStore";

interface LoopStateContextType {
  loops: Loop[];
  phase: Phase;
  pendingLoop: PendingLoop | null;
  recordingDuration: number;
  isGlobalPlaying: boolean;
  masterDuration: number | null;
  isMasterLocked: boolean;
  lockMasterDuration: () => void;
  editingLoop: Loop | null;
  soloedId: string | null;
  monitorOn: boolean;
  setMonitorOn: (v: boolean) => void;
  metronomeOn: boolean;
  setMetronomeOn: (v: boolean) => void;
  maxLoops: number;
  beatsPerLoop: number;
  lockBeatsPerLoop: (b: number) => void;
  setBeatsPerLoop: (b: number) => void;
  armRecording: () => boolean;
  disarmRecording: () => void;
  extendDisarmTimer: () => void;
  startRecording: () => void;
  stampCaptureStart: (atMs: number) => void;
  stopAndMeasure: () => number;
  abortRecording: () => void;
  onRecordingCompleteWithRaw: (
    uri: string,
    durationMs: number,
    rawUri: string,
    rawDuration: number,
    analysis?: Partial<AudioAnalysis>
  ) => void;
  confirmLoop: (startTrim: number, endTrim: number) => void;
  confirmBracket: (bracketStartMs?: number, volume?: number) => void;
  resizeBracket: (id: string, startTrim: number, endTrim: number) => void;
  discardPending: () => void;
  pendingBracketMs: number;
  nudgePendingBracket: (dir: -1 | 1) => void;
  setPendingBracket: (ms: number) => void;
  removeLoop: (id: string) => void;
  moveLoop: (id: string, direction: -1 | 1) => void;
  duplicateLoop: (id: string) => void;
  toggleGlobalPlayback: () => void;
  clearAll: () => void;
  startEditLoop: (id: string) => void;
  confirmEditBracket: (id: string, bracketStartMs: number) => void;
  cancelEditLoop: () => void;
  finalizeProject: () => void;
  updateLoopTrack: (id: string, patch: TrackPatch) => void;
  setSoloedId: (id: string | null) => void;
  getPlaybackPosition: () => number | null;
  subscribePlayback: (cb: (positionMs: number) => void) => () => void;
  getTimeline: () => import("./LoopClockProvider").ClockTimeline | null;
  epochVersion: number;
  savedSessions: SavedSession[];
  saveCurrentToSessions: (name?: string) => void;
  loadSession: (session: SavedSession) => Promise<boolean>;
  enterRecoveryTrim: () => void;
  lastRejected: string | null;
  clearRejected: () => void;
  restorePlaybackAudioMode: () => Promise<void>;
}

const LoopStateContext = createContext<LoopStateContextType | null>(null);

const VALID_BEATS = [2, 4, 8, 16];
const BEATS_DEFAULT = 4;

function revokeBlobURI(uri: string | undefined): void {
  if (!uri || !uri.startsWith("blob:")) return;
  try { URL.revokeObjectURL(uri); } catch { /* ignore revoke errors */ }
}

/**
 * OPFS hygiene — revoking frees the blob URL, this frees the disk.
 * deleteMedia is a safe no-op off-web; storagePath only exists on web.
 */
function deleteStoredTake(loop: Loop): void {
  if (loop.storagePath) {
    void deleteMedia(loop.storagePath).catch(() => {});
  }
}

function hydrateLoop(raw: Partial<Loop>, index: number): Loop {
  return {
    volume: 1.0,
    muted: false,
    videoOpacity: 0.85,
    duration: 0,
    startTrim: 0,
    endTrim: 0,
    waveformData: [],
    fullRecordingUri: "",
    fullRecordingDuration: 0,
    bracketStartMs: 0,
    ...raw,
    layerIndex: index,
    id: raw.id!,
    videoUri: raw.videoUri!,
  };
}

function isHydratableLoop(raw: Partial<Loop>): boolean {
  return typeof raw.id === "string" && typeof raw.videoUri === "string" && raw.videoUri.length > 0;
}

function filterLiveLoops(loops: Loop[]): Loop[] {
  if (Platform.OS === "web") {
    return loops.filter((l) => !l.videoUri.startsWith("blob:"));
  }
  return loops.filter((l) => {
    try {
      return new File(l.videoUri).exists;
    } catch {
      return false;
    }
  });
}

/**
 * Re-materialize one stored take: storagePath → fresh blob URLs.
 * Null when the take has no live media (blob originals die with the
 * page, so an unreadable storagePath means the take is gone).
 */
async function materializeStoredTake(
  videoUri: string | undefined,
  storagePath: string | undefined
): Promise<{ videoUri: string; fullRecordingUri: string } | null> {
  if (storagePath) {
    const blob = await loadMedia(storagePath);
    if (blob) {
      const uri = URL.createObjectURL(blob);
      return { videoUri: uri, fullRecordingUri: uri };
    }
    return null;
  }
  if (videoUri && !videoUri.startsWith("blob:")) {
    return { videoUri, fullRecordingUri: videoUri };
  }
  return null;
}

/** Session rehydration (deliberation 11/15): web takes with a storagePath
 *  re-materialize fresh blob URLs from OPFS before becoming live loops. */
async function rehydrateSessionLoops(loops: Loop[]): Promise<Loop[]> {
  if (Platform.OS !== "web") return filterLiveLoops(loops);
  const out: Loop[] = [];
  for (const l of loops) {
    if (l.storagePath) {
      const m = await materializeStoredTake(l.videoUri, l.storagePath);
      // Unreadable takes drop — their blob originals died with the page.
      if (m) out.push({ ...l, ...m });
      continue;
    }
    if (!l.videoUri.startsWith("blob:")) out.push(l);
  }
  return out;
}

export function LoopStateProvider({ children }: { children: React.ReactNode }) {
  const clock = useLoopClock();
  const persist = useLoopPersistence();

  const [loops, setLoops] = useState<Loop[]>([]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [pendingLoop, setPendingLoop] = useState<PendingLoop | null>(null);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [isGlobalPlaying, setIsGlobalPlaying] = useState(true);
  const [masterDuration, setMasterDuration] = useState<number | null>(null);
  const [isMasterLocked, setIsMasterLocked] = useState(false);
  const isMasterLockedRef = useRef(false);
  const [editingLoop, setEditingLoop] = useState<Loop | null>(null);
  const [soloedId, setSoloedId] = useState<string | null>(null);
  const [monitorOn, setMonitorOnState] = useState(false);
  const [metronomeOn, setMetronomeOnState] = useState(true);
  const [beatsPerLoop, setBeatsPerLoopState] = useState<number>(BEATS_DEFAULT);
  const [pendingBracketMs, setPendingBracketMs] = useState(0);
  const pendingBracketMsRef = useRef(pendingBracketMs);
  pendingBracketMsRef.current = pendingBracketMs;
  const [savedSessions, setSavedSessions] = useState<SavedSession[]>([]);
  const [lastRejected, setLastRejected] = useState<string | null>(null);
  const clearRejected = useCallback(() => setLastRejected(null), []);

  const loopsRef = useRef<Loop[]>([]);
  loopsRef.current = loops;
  const pendingLoopRef = useRef<PendingLoop | null>(null);
  pendingLoopRef.current = pendingLoop;
  const beatsRef = useRef(beatsPerLoop);
  beatsRef.current = beatsPerLoop;
  const sessionIdRef = useRef<string | null>(null);
  const phaseRef = useRef<Phase>(phase);
  phaseRef.current = phase;
  const masterDurationRef = useRef<number | null>(null);
  const editingLoopRef = useRef<Loop | null>(null);
  editingLoopRef.current = editingLoop;
  const disarmTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const confirmBracketRef = useRef<(bracketStartMs?: number, volume?: number) => void>(() => {});
  const disarmRecordingRef = useRef<() => void>(() => {});
  const recordingStartTime = useRef<number>(0);
  /** Boundary offset stamped at START_RECORDING — the take's phase-zero
   *  expressed as milliseconds into the recording (deliberation 02). */
  const recordingBoundaryOffset = useRef<number | null>(null);
  /** Monotonic instant the encoder truly began capturing. The dispatch tap
   *  is only provisional: the recorder's own `start` event re-stamps here. */
  const captureStartTime = useRef<number>(0);
  const recordingTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const lockBeatsPerLoop = useCallback((b: number) => {
    if (masterDurationRef.current !== null) return;
    if (!VALID_BEATS.includes(b)) return;
    setBeatsPerLoopState(b);
    persist.saveBeats(b);
  }, [persist]);

  const startPlayback = useCallback((fromPositionMs = 0) => {
    const md = masterDurationRef.current;
    if (!md || md <= 0) return;
    clock.setEpoch(nowMs() - fromPositionMs);
    clock.setPausedOffset(0);
    clock.startClock();
    setIsGlobalPlaying(true);
  }, [clock]);

  const stopPlayback = useCallback(() => {
    clock.setPausedOffset(clock.getPlaybackPosition() ?? 0);
    clock.stopClock();
    setIsGlobalPlaying(false);
  }, [clock]);

  const restorePlaybackAudioMode = useCallback(async () => {
    if (Platform.OS === "web") return;
    try {
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
        shouldPlayInBackground: false,
        interruptionMode: "doNotMix",
        shouldRouteThroughEarpiece: false,
      });
    } catch (err) {
      console.warn("[audio] restore playback mode failed:", err);
    }
  }, []);

  const setMonitorOn = useCallback((v: boolean) => {
    setMonitorOnState(v);
    persist.saveMonitor(v);
  }, [persist]);

  const setMetronomeOn = useCallback((v: boolean) => {
    setMetronomeOnState(v);
    persist.saveMetronome(v);
  }, [persist]);

  /**
   * Mathematical re-windowing (deliberation 16, candidate 2): change the
   * beats-per-loop integer after the master is set. Audio and windows stay
   * untouched — only the grid division (click, beat lines, count-in, bpm
   * readout) re-derives from the same master duration.
   */
  const setBeatsPerLoop = useCallback(
    (b: number) => {
      if (!VALID_BEATS.includes(b)) return;
      setBeatsPerLoopState(b);
      persist.saveBeats(b);
    },
    [persist]
  );

  const executeEffect = useCallback(
    (effect: MachineEffect) => {
      switch (effect.type) {
        case "START_CLOCK":
          startPlayback(effect.fromPositionMs);
          break;
        case "STOP_CLOCK":
          stopPlayback();
          break;
        case "SAVE_LOOPS":
          persist.saveLoops(effect.loops);
          break;
        case "SAVE_LOOPS_DEBOUNCED":
          persist.persistLoops(effect.loops);
          break;
        case "SAVE_MASTER":
          persist.saveMasterDuration(effect.duration);
          break;
        case "CLEAR_MASTER":
          persist.clearMasterAndBeats();
          break;
        case "REVOKE_BLOB":
          revokeBlobURI(effect.uri);
          break;
        case "SET_DISARM_TIMER":
          if (disarmTimeoutRef.current) clearTimeout(disarmTimeoutRef.current);
          disarmTimeoutRef.current = setTimeout(() => {
            if (phaseRef.current === "armed") {
              dispatchRef.current({ type: "DISARM" });
            }
          }, effect.ms);
          break;
        case "CLEAR_DISARM_TIMER":
          if (disarmTimeoutRef.current) {
            clearTimeout(disarmTimeoutRef.current);
            disarmTimeoutRef.current = null;
          }
          break;
        case "HAPTIC_WARNING":
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
          break;
        case "SHOW_TOAST":
          setLastRejected(effect.message);
          break;
      }
    },
    [persist, startPlayback, stopPlayback]
  );

  const buildMachineState = useCallback((): MachineState => ({
    phase: phaseRef.current,
    transport: clock.isClockRunning() ? "running" : "paused",
    loops: loopsRef.current,
    pendingLoop: pendingLoopRef.current,
    masterDuration: masterDurationRef.current,
    isMasterLocked: isMasterLockedRef.current,
    editingLoop: editingLoopRef.current,
    recordingDuration: 0,
  }), [clock]);

  const dispatchRef = useRef<(intent: LoopIntent) => boolean>(() => false);

  const dispatch = useCallback(
    (intent: LoopIntent): boolean => {
      const prev = buildMachineState();
      const result = reduceLoopIntent(
        intent,
        prev,
        beatsRef.current,
        clock.isClockRunning(),
        clock.getPausedOffset()
      );
      if (result.rejected) {
        setLastRejected(result.rejected);
        logMachineEvent(intent.type, prev.phase, prev.phase, result.rejected);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        return false;
      }
      logMachineEvent(intent.type, prev.phase, result.state.phase);

      setPhase(result.state.phase);
      phaseRef.current = result.state.phase;

      setLoops(result.state.loops);
      loopsRef.current = result.state.loops;

      setPendingLoop(result.state.pendingLoop);
      pendingLoopRef.current = result.state.pendingLoop;

      setMasterDuration(result.state.masterDuration);
      setIsMasterLocked(result.state.isMasterLocked);
      isMasterLockedRef.current = result.state.isMasterLocked;
      // Live retime continuity: when the master length changes mid-playback
      // (root envelope drag), re-anchor the epoch so the playhead keeps its
      // RELATIVE position instead of jumping to a new phase of the loop.
      const prevMd = masterDurationRef.current;
      const nextMd = result.state.masterDuration;
      if (prevMd && nextMd && prevMd !== nextMd) {
        const pos = clock.getPlaybackPosition();
        if (pos !== null) {
          const frac = prevMd > 0 ? pos / prevMd : 0;
          clock.setEpoch(nowMs() - frac * nextMd);
          clock.setPausedOffset(frac * nextMd);
        }
      }
      masterDurationRef.current = result.state.masterDuration;
      clock.setMasterDuration(result.state.masterDuration);

      setEditingLoop(result.state.editingLoop);
      setRecordingDuration(result.state.recordingDuration);
      setIsGlobalPlaying(result.state.transport === "running");

      result.effects.forEach(executeEffect);
      return true;
    },
    [buildMachineState, executeEffect, clock]
  );
  dispatchRef.current = dispatch;

  useEffect(() => {
    if (Platform.OS === "web") {
      // Instrument memory (deliberation 17): ask the browser not to evict
      // OPFS/localStorage under disk pressure.
      try {
        navigator.storage?.persist?.().then((ok) => {
          if (__DEV__) console.log("[storage] persist granted:", ok);
        });
      } catch {
        /* persist request unsupported */
      }
    }
    persist.loadAll()
      .then(async ({ rawLoops, rawMaster, rawMonitor, rawMetronome, rawBeats, rawSessions, rawSessionId, rawPending }) => {
        let hydratedLoops = false;
        let droppedAllLoops = false;
        if (rawLoops) {
          let saved: Loop[] = [];
          try {
            let candidates = (JSON.parse(rawLoops) as Partial<Loop>[])
              .filter(isHydratableLoop);
            if (Platform.OS === "web") {
              // Schema v2 re-materialization (deliberation 11): blob URLs die
              // with the page — loops that carry an OPFS storagePath get a
              // fresh URL from disk; legacy blob-only loops drop.
              const rematerialized: Partial<Loop>[] = [];
              for (const l of candidates) {
                const path = (l as Partial<Loop> & { storagePath?: string }).storagePath;
                if (path) {
                  const m = await materializeStoredTake(l.videoUri, path);
                  if (m) rematerialized.push({ ...l, ...m });
                  continue;
                }
                if (!l.videoUri?.startsWith("blob:")) rematerialized.push(l);
              }
              candidates = rematerialized;
            } else {
              const kept: Partial<Loop>[] = [];
              for (const l of candidates) {
                let exists = false;
                try {
                  exists = new File(l.videoUri!).exists;
                } catch {
                  exists = false;
                }
                if (exists) kept.push(l);
                else console.log("[context] dropping loop with missing file:", l.videoUri);
              }
              candidates = kept;
            }
            saved = candidates.map((l, i) => hydrateLoop(l, i));
          } catch {
            saved = [];
          }
          setLoops(saved);
          if (saved.length > 0) {
            hydratedLoops = true;
            setPhase("playing");
          } else {
            droppedAllLoops = true;
          }
        }
        if (rawMaster && !droppedAllLoops) {
          const master = parseFloat(rawMaster);
          if (Number.isFinite(master) && master > 0) {
            setMasterDuration(master);
            masterDurationRef.current = master;
            clock.setMasterDuration(master);
          }
        }
        if (hydratedLoops && masterDurationRef.current === null) {
          setPhase("recovering");
        }
        if (droppedAllLoops) {
          persist.clearMasterAndBeats();
        }
        if (rawMonitor) {
          setMonitorOnState(rawMonitor === "true");
        }
        if (rawMetronome) {
          setMetronomeOnState(rawMetronome === "true");
        }
        if (rawBeats) {
          const beats = parseInt(rawBeats, 10);
          if (VALID_BEATS.includes(beats)) {
            setBeatsPerLoopState(beats);
          }
        }
        if (rawSessions) {
          try {
            const parsed = JSON.parse(rawSessions);
            if (Array.isArray(parsed)) {
              setSavedSessions(parsed as SavedSession[]);
            }
          } catch {
            /* corrupt sessions list — start empty */
          }
        }
        if (rawSessionId) {
          sessionIdRef.current = rawSessionId;
        }
        if (rawPending && !hydratedLoops) {
          try {
            const pending = JSON.parse(rawPending) as PendingLoop;
            if (pending.uri && pending.duration > 0) {
              if (Platform.OS !== "web" || !pending.uri.startsWith("blob:")) {
                setPendingLoop(pending);
                setPendingBracketMs(pending.duration > 0 ? Math.max(0, pending.duration - (masterDurationRef.current ?? 0)) : 0);
                setPhase(masterDurationRef.current === null ? "trimming" : "browsing");
              }
            }
          } catch {
            /* corrupt pending — ignore */
          }
        }
        if (hydratedLoops && masterDurationRef.current) {
          startPlayback(0);
        }
      })
      .catch(() => {});

    return () => {
      if (recordingTimer.current) {
        clearInterval(recordingTimer.current);
        recordingTimer.current = null;
      }
      if (disarmTimeoutRef.current) {
        clearTimeout(disarmTimeoutRef.current);
        disarmTimeoutRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    persist.savePendingLoop(pendingLoop);
  }, [pendingLoop, persist]);

  const saveCurrentToSessions = useCallback((name?: string) => {
    const cur = loopsRef.current;
    if (cur.length === 0) return;
    let sid = sessionIdRef.current;
    if (!sid) {
      sid = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      sessionIdRef.current = sid;
      persist.saveSessionId(sid);
    }
    const sessionId: string = sid;
    const md = masterDurationRef.current ?? 0;
    const beats = beatsRef.current;
    setSavedSessions((prev) => {
      // Song slots (deliberation 15): five named memory slots, newest first.
      // An explicit name wins; otherwise the slot keeps its existing name.
      const prevEntry = prev.find((s) => s.id === sessionId);
      const entryName = name !== undefined && name.length > 0 ? name : prevEntry?.name;
      const entry: SavedSession = {
        id: sessionId,
        savedAt: Date.now(),
        layerCount: cur.length,
        masterDuration: md,
        loops: cur,
        beatsPerLoop: beats,
        ...(entryName ? { name: entryName } : {}),
      };
      const next = [entry, ...prev.filter((s) => s.id !== sessionId)].slice(0, 5);
      persist.saveSessions(next);
      return next;
    });
  }, [persist]);

  /**
   * Load a song slot — isolated-project semantics (deliberation 15,
   * candidate 1): the clock halts, armed state clears, current loops tear
   * down, and the target slot rehydrates. On web, takes with a storagePath
   * re-materialize fresh blob URLs from OPFS first (schema v2).
   */
  const loadSession = useCallback(
    async (session: SavedSession): Promise<boolean> => {
      if (loopsRef.current.length > 0) {
        saveCurrentToSessions();
      }
      // Engine halt — silence before the new slot mounts.
      stopPlayback();
      if (disarmTimeoutRef.current) {
        clearTimeout(disarmTimeoutRef.current);
        disarmTimeoutRef.current = null;
      }
      for (const l of loopsRef.current) {
        revokeBlobURI(l.videoUri);
        revokeBlobURI(l.fullRecordingUri);
        deleteStoredTake(l);
      }
      if (pendingLoopRef.current) {
        revokeBlobURI(pendingLoopRef.current.uri);
        if (pendingLoopRef.current.fullRecordingUri && pendingLoopRef.current.fullRecordingUri !== pendingLoopRef.current.uri) {
          revokeBlobURI(pendingLoopRef.current.fullRecordingUri);
        }
      }
      const live = await rehydrateSessionLoops(session.loops);
      if (live.length === 0) return false;
      const normalized = live.map((l, i) => ({ ...l, layerIndex: i }));
      loopsRef.current = normalized;
      setLoops(normalized);
      const md = session.masterDuration > 0 ? session.masterDuration : null;
      masterDurationRef.current = md;
      setMasterDuration(md);
      setIsMasterLocked(md !== null);
      isMasterLockedRef.current = md !== null;
      clock.setMasterDuration(md);
      const beats = VALID_BEATS.includes(session.beatsPerLoop)
        ? session.beatsPerLoop
        : BEATS_DEFAULT;
      setBeatsPerLoopState(beats);
      setPendingLoop(null);
      setPendingBracketMs(0);
      setEditingLoop(null);
      setSoloedId(null);
      setPhase("playing");
      sessionIdRef.current = session.id;
      persist.saveSessionId(session.id);
      persist.saveBeats(beats);
      persist.saveLoops(normalized);
      if (md) {
        persist.saveMasterDuration(md);
        startPlayback(0);
      } else {
        stopPlayback();
      }
      return true;
    },
    [saveCurrentToSessions, persist, clock, startPlayback, stopPlayback]
  );

  const armRecording = useCallback((): boolean => {
    return dispatch({ type: "ARM" });
  }, [dispatch]);

  const disarmRecording = useCallback(() => {
    dispatch({ type: "DISARM" });
  }, [dispatch]);
  disarmRecordingRef.current = disarmRecording;

  /** Extend the disarm timer so it doesn't fire mid-count-in. */
  const extendDisarmTimer = useCallback(() => {
    const dur = masterDurationRef.current;
    if (!dur || phaseRef.current !== "armed") return;
    const remaining = dur - ((clock.getPlaybackPosition() ?? 0));
    const ms = Math.max(remaining + 2000, 10000);
    if (disarmTimeoutRef.current) clearTimeout(disarmTimeoutRef.current);
    disarmTimeoutRef.current = setTimeout(() => {
      if (phaseRef.current === "armed") {
        dispatchRef.current({ type: "DISARM" });
      }
    }, ms);
  }, [clock]);

  /** Compute the take's phase-zero offset from a specific instant.
   *  Exposed in one place so dispatch-time and capture-time use identical
   *  math (lib/clockMatrix). */
  const boundaryOffsetAt = useCallback((atMs: number): number | null => {
    const timeline = clock.getTimeline();
    if (!timeline || !(timeline.masterDurationMs > 0)) return null;
    return Math.round(
      capturePhaseZeroOffsetMs(
        {
          epochMs: timeline.epochMs,
          masterDurationMs: timeline.masterDurationMs,
        },
        atMs
      )
    );
  }, [clock]);

  const startRecording = useCallback(() => {
    if (recordingTimer.current) {
      clearInterval(recordingTimer.current);
      recordingTimer.current = null;
    }
    const ok = dispatch({ type: "START_RECORDING" });
    if (!ok) return;
    const dispatchMs = nowMs();
    recordingStartTime.current = dispatchMs;
    captureStartTime.current = dispatchMs;
    // Provisional stamp at the dispatch tap — replaced by the authoritative
    // stamp when the encoder reports its real start (stampCaptureStart).
    recordingBoundaryOffset.current = boundaryOffsetAt(dispatchMs);
    recordingTimer.current = setInterval(() => {
      setRecordingDuration(nowMs() - recordingStartTime.current);
    }, 500);
  }, [dispatch, boundaryOffsetAt]);

  /**
   * Authoritative capture-start stamp, called from the recorder's
   * MediaRecorder `start` event.
   *
   * The gap between the record tap and the encoder's first sample is the
   * variable that made successive layers land at different offsets —
   * getUserMedia plus encoder spin-up ranges from tens to hundreds of
   * milliseconds per take. Re-anchoring the take's phase-zero to the real
   * capture instant is what makes every loop playback exactly where it was
   * performed.
   */
  const stampCaptureStart = useCallback((atMs: number) => {
    if (recordingStartTime.current === 0) return;
    captureStartTime.current = atMs;
    // The stopwatch measures media, so it starts at the capture instant.
    recordingStartTime.current = atMs;
    recordingBoundaryOffset.current = boundaryOffsetAt(atMs);
    if (__DEV__) {
      console.log("[record] capture anchored at", Math.round(atMs));
    }
  }, [boundaryOffsetAt]);

  const stopAndMeasure = useCallback((): number => {
    if (recordingStartTime.current === 0) return 0;
    const elapsed = nowMs() - recordingStartTime.current;
    if (recordingTimer.current) {
      clearInterval(recordingTimer.current);
      recordingTimer.current = null;
    }
    dispatch({ type: "STOP_RECORDING", durationMs: elapsed });
    return elapsed;
  }, [dispatch]);

  /** Abort a failed take — clear timers and park the transport instead of
   *  stranding it in recording with no recorder behind it. */
  const abortRecording = useCallback(() => {
    if (recordingTimer.current) {
      clearInterval(recordingTimer.current);
      recordingTimer.current = null;
    }
    recordingStartTime.current = 0;
    captureStartTime.current = 0;
    recordingBoundaryOffset.current = null;
    dispatch({ type: "RECORDING_FAILED" });
  }, [dispatch]);

  const onRecordingCompleteWithRaw = useCallback(
    (
      uri: string,
      durationMs: number,
      rawUri: string,
      rawDuration: number,
      analysis?: Partial<AudioAnalysis>
    ) => {
      const waveformData = analysis?.waveformData ?? syntheticWaveform(uri + durationMs);
      const boundaryOffsetMs = recordingBoundaryOffset.current ?? undefined;
      recordingBoundaryOffset.current = null;
      if (__DEV__) {
        console.log(
          "[record] boundary offset:", boundaryOffsetMs,
          "· elapsed:", Math.round(durationMs),
          "· media:", Math.round(rawDuration)
        );
      }
      dispatch({
        type: "RECORDING_COMPLETE",
        uri,
        durationMs,
        rawUri,
        rawDuration,
        waveformData,
        detectedBpm: analysis?.bpm ?? null,
        boundaryOffsetMs,
      });
      setPendingBracketMs(defaultBracketMs(durationMs, masterDurationRef.current ?? 0));
    },
    [dispatch]
  );

  const confirmLoop = useCallback(
    (startTrim: number, endTrim: number) => {
      dispatch({ type: "CONFIRM_TRIM", startTrim, endTrim });
    },
    [dispatch]
  );

  const lockMasterDuration = useCallback(() => {
    dispatch({ type: "LOCK_MASTER" });
  }, [dispatch]);

  const confirmBracket = useCallback(
    (bracketStartMs?: number, layerVolume = 1) => {
      const pos = bracketStartMs ?? pendingBracketMsRef.current;
      dispatch({ type: "CONFIRM_BRACKET", bracketStartMs: pos, volume: layerVolume });
    },
    [dispatch]
  );
  confirmBracketRef.current = confirmBracket;

  const resizeBracket = useCallback(
    (id: string, startTrim: number, endTrim: number) => {
      dispatch({ type: "RESIZE_BRACKET", id, startTrim, endTrim });
    },
    [dispatch]
  );

  const nudgePendingBracket = useCallback(
    (dir: -1 | 1) => {
      const md = masterDurationRef.current;
      const pending = pendingLoopRef.current;
      if (!md || !pending) return;
      setPendingBracketMs((cur) =>
        nudgeBracket(cur, dir, {
          duration: pending.duration,
          masterDuration: md,
          beatsPerLoop,
        })
      );
    },
    [beatsPerLoop]
  );

  const setPendingBracket = useCallback((ms: number) => {
    const md = masterDurationRef.current;
    const pending = pendingLoopRef.current;
    if (!md || !pending || !Number.isFinite(ms)) return;
    setPendingBracketMs(clampBracketStart(pending.duration, md, ms));
  }, []);

  const discardPending = useCallback(() => {
    dispatch({ type: "DISCARD_PENDING" });
    setPendingBracketMs(0);
  }, [dispatch]);

  const removeLoop = useCallback(
    (id: string) => {
      const doomed = loopsRef.current.find((l) => l.id === id);
      if (doomed) deleteStoredTake(doomed);
      dispatch({ type: "REMOVE_LOOP", id });
      if (soloedId === id) setSoloedId(null);
    },
    [dispatch, soloedId]
  );

  const moveLoop = useCallback(
    (id: string, direction: -1 | 1) => {
      dispatch({ type: "MOVE_LOOP", id, direction });
    },
    [dispatch]
  );

  const duplicateLoop = useCallback(
    (id: string) => {
      dispatch({ type: "DUPLICATE_LOOP", id });
    },
    [dispatch]
  );

  const toggleGlobalPlayback = useCallback(() => {    dispatch({ type: "TOGGLE_PLAYBACK" });
  }, [dispatch]);

  const updateLoopTrack = useCallback(
    (id: string, patch: TrackPatch) => {
      const updated = loopsRef.current.map((l) =>
        l.id === id ? { ...l, ...patch } : l
      );
      setLoops(updated);
      persist.persistLoops(updated);
    },
    [persist]
  );

  const startEditLoop = useCallback(
    (id: string) => {
      dispatch({ type: "EDIT_LOOP", id });
    },
    [dispatch]
  );

  const confirmEditBracket = useCallback(
    (id: string, bracketStartMs: number) => {
      dispatch({ type: "CONFIRM_EDIT", id, bracketStartMs });
    },
    [dispatch]
  );

  const cancelEditLoop = useCallback(() => {
    dispatch({ type: "CANCEL_EDIT" });
  }, [dispatch]);

  const enterRecoveryTrim = useCallback(() => {
    dispatch({ type: "RECOVER" });
  }, [dispatch]);

  const finalizeProject = useCallback(() => {
    if (recordingTimer.current) {
      clearInterval(recordingTimer.current);
      recordingTimer.current = null;
    }
    if (disarmTimeoutRef.current) {
      clearTimeout(disarmTimeoutRef.current);
      disarmTimeoutRef.current = null;
    }
    dispatch({ type: "FINALIZE" });
  }, [dispatch]);

  const clearAll = useCallback(() => {
    if (recordingTimer.current) {
      clearInterval(recordingTimer.current);
      recordingTimer.current = null;
    }
    loopsRef.current.forEach(deleteStoredTake);
    dispatch({ type: "CLEAR_ALL" });
    sessionIdRef.current = null;
    persist.clearSessionId();
    persist.savePendingLoop(null);
  }, [dispatch, persist]);

  useEffect(() => () => { persist.flushPersist(); clock.stopClock(); }, [persist, clock]);

  // debug exposure for playwright observation schema — __looplayer on window
  useEffect(() => {
    if (typeof window !== "undefined") {
      (window as any).__looplayer = {
        phase,
        loops: loops.length,
        loopsDetail: loops.map((l) => ({ id: l.id, duration: l.duration, waveform: l.waveformData?.length ?? 0, volume: l.volume, startTrim: l.startTrim, endTrim: l.endTrim, uri: l.videoUri })),
        masterDuration,
        beatsPerLoop,
        transport: clock.isClockRunning() ? "running" : "paused",
        isGlobalPlaying,
        pendingLoop: !!pendingLoop,
        pendingDetail: pendingLoop ? { duration: pendingLoop.duration, waveform: pendingLoop.waveformData?.length ?? 0, uri: pendingLoop.uri } : null,
        editingLoop: !!editingLoop,
        lastRejected,
      };
    }
  }, [phase, loops, masterDuration, beatsPerLoop, clock, isGlobalPlaying, pendingLoop, editingLoop, lastRejected]);

  const value = React.useMemo(
    () => ({
      loops,
      phase,
      pendingLoop,
      recordingDuration,
      isGlobalPlaying,
      masterDuration,
      isMasterLocked,
      lockMasterDuration,
      editingLoop,
      soloedId,
      monitorOn,
      setMonitorOn,
      metronomeOn,
      setMetronomeOn,
      maxLoops: MAX_LOOPS,
      beatsPerLoop,
      lockBeatsPerLoop,
      setBeatsPerLoop,
      armRecording,
      disarmRecording,
      extendDisarmTimer,
      startRecording,
      stampCaptureStart,
      stopAndMeasure,
      abortRecording,
      onRecordingCompleteWithRaw,
      confirmLoop,
      confirmBracket,
      resizeBracket,
      discardPending,
      pendingBracketMs,
      nudgePendingBracket,
      setPendingBracket,
      removeLoop,
      toggleGlobalPlayback,
      clearAll,
      startEditLoop,
      confirmEditBracket,
      cancelEditLoop,
      finalizeProject,
      updateLoopTrack,
      moveLoop,
      duplicateLoop,
      setSoloedId,
      getPlaybackPosition: clock.getPlaybackPosition,
      subscribePlayback: clock.subscribePlayback,
      getTimeline: clock.getTimeline,
      epochVersion: clock.epochVersion,
      savedSessions,
      saveCurrentToSessions,
      loadSession,
      enterRecoveryTrim,
      lastRejected,
      clearRejected,
      restorePlaybackAudioMode,
    }),
    [
      loops,
      phase,
      pendingLoop,
      recordingDuration,
      isGlobalPlaying,
      masterDuration,
      isMasterLocked,
      lockMasterDuration,
      editingLoop,
      soloedId,
      monitorOn,
      setMonitorOn,
      metronomeOn,
      setMetronomeOn,
      beatsPerLoop,
      lockBeatsPerLoop,
      setBeatsPerLoop,
      armRecording,
      disarmRecording,
      startRecording,
      stampCaptureStart,
      stopAndMeasure,
      abortRecording,
      onRecordingCompleteWithRaw,
      confirmLoop,
      confirmBracket,
      resizeBracket,
      discardPending,
      pendingBracketMs,
      nudgePendingBracket,
      setPendingBracket,
      removeLoop,
      toggleGlobalPlayback,
      clearAll,
      startEditLoop,
      confirmEditBracket,
      cancelEditLoop,
      finalizeProject,
      updateLoopTrack,
      moveLoop,
      duplicateLoop,
      setSoloedId,
      clock,
      savedSessions,
      saveCurrentToSessions,
      loadSession,
      enterRecoveryTrim,
      lastRejected,
      clearRejected,
      restorePlaybackAudioMode,
    ]
  );

  return (
    <LoopStateContext.Provider value={value}>
      {children}
    </LoopStateContext.Provider>
  );
}

export function useLoopState() {
  const ctx = useContext(LoopStateContext);
  if (!ctx) throw new Error("useLoopState must be used within LoopStateProvider");
  return ctx;
}

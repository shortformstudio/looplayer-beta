import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useMemo, useRef } from "react";
import { Platform } from "react-native";
import type { Loop, PendingLoop, SavedSession, SetConfig } from "@/lib/loopTypes";
import { saveMedia, opfsUsage } from "@/utils/webMediaStore";

const STORAGE_KEY = "looplayer_loops_v3";
const STORAGE_KEY_MASTER = "looplayer_master_duration";
const STORAGE_KEY_MONITOR = "looplayer_monitor_on";
const STORAGE_KEY_METRONOME = "looplayer_metronome_on";
const STORAGE_KEY_BEATS = "looplayer_beats_per_loop";
const STORAGE_KEY_SESSIONS = "looplayer_saved_sessions";
const STORAGE_KEY_SESSION_ID = "looplayer_session_id";
const STORAGE_KEY_PENDING = "looplayer_pending_loop";
const STORAGE_KEY_MONITOR_ROUTE = "looplayer_monitor_route";
const STORAGE_KEY_MONITOR_VOLUME = "looplayer_monitor_volume";
const STORAGE_KEY_SET_CONFIG = "looplayer_set_config";
const STORAGE_KEY_LATENCY_MS = "looplayer_latency_ms";

interface RawPersistedData {
  rawLoops: string | null;
  rawMaster: string | null;
  rawMonitor: string | null;
  rawMetronome: string | null;
  rawBeats: string | null;
  rawSessions: string | null;
  rawSessionId: string | null;
  rawPending: string | null;
  rawSetConfig: string | null;
  rawLatencyMs: string | null;
}

interface LoopPersistenceContextType {
  loadAll: () => Promise<RawPersistedData>;
  saveLoops: (loops: Loop[]) => void;
  saveMasterDuration: (dur: number) => void;
  saveMonitor: (v: boolean) => void;
  saveMetronome: (v: boolean) => void;
  saveBeats: (b: number) => void;
  savePendingLoop: (pending: PendingLoop | null) => void;
  saveSessions: (sessions: SavedSession[]) => void;
  saveSessionId: (id: string) => void;
  clearSessionId: () => void;
  clearMasterAndBeats: () => void;
  saveMonitorRoute: (route: string) => void;
  saveMonitorVolume: (v: number) => void;
  loadMonitorPrefs: () => Promise<{ route: string | null; volume: number | null }>;
  saveSetConfig: (cfg: SetConfig) => void;
  saveLatencyOffsetMs: (ms: number) => void;
  flushPersist: () => void;
  persistLoops: (loops: Loop[]) => void;
}

const LoopPersistenceContext = createContext<LoopPersistenceContextType | null>(null);

export function LoopPersistenceProvider({ children }: { children: React.ReactNode }) {
  const persistTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loopsRef = useRef<Loop[]>([]);

  const loadAll = useCallback(async (): Promise<RawPersistedData> => {
    const [rawLoops, rawMaster, rawMonitor, rawMetronome, rawBeats, rawSessions, rawSessionId, rawPending, rawSetConfig, rawLatencyMs] =
      await Promise.all([
        AsyncStorage.getItem(STORAGE_KEY),
        AsyncStorage.getItem(STORAGE_KEY_MASTER),
        AsyncStorage.getItem(STORAGE_KEY_MONITOR),
        AsyncStorage.getItem(STORAGE_KEY_METRONOME),
        AsyncStorage.getItem(STORAGE_KEY_BEATS),
        AsyncStorage.getItem(STORAGE_KEY_SESSIONS),
        AsyncStorage.getItem(STORAGE_KEY_SESSION_ID),
        AsyncStorage.getItem(STORAGE_KEY_PENDING),
        AsyncStorage.getItem(STORAGE_KEY_SET_CONFIG),
        AsyncStorage.getItem(STORAGE_KEY_LATENCY_MS),
      ]);
    return { rawLoops, rawMaster, rawMonitor, rawMetronome, rawBeats, rawSessions, rawSessionId, rawPending, rawSetConfig, rawLatencyMs };
  }, []);

  const saveLoops = useCallback((loops: Loop[]) => {
    void (async () => {
      const stamped = await persistWebMedia(loops);
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(stamped)).catch(() => {});
    })();
  }, []);

  const saveMasterDuration = useCallback((dur: number) => {
    AsyncStorage.setItem(STORAGE_KEY_MASTER, String(dur)).catch(() => {});
  }, []);

  const saveMonitor = useCallback((v: boolean) => {
    AsyncStorage.setItem(STORAGE_KEY_MONITOR, String(v)).catch(() => {});
  }, []);

  const saveMetronome = useCallback((v: boolean) => {
    AsyncStorage.setItem(STORAGE_KEY_METRONOME, String(v)).catch(() => {});
  }, []);

  const saveBeats = useCallback((b: number) => {
    AsyncStorage.setItem(STORAGE_KEY_BEATS, String(b)).catch(() => {});
  }, []);

  const savePendingLoop = useCallback((pending: PendingLoop | null) => {
    if (pending) {
      AsyncStorage.setItem(STORAGE_KEY_PENDING, JSON.stringify(pending)).catch(() => {});
    } else {
      AsyncStorage.removeItem(STORAGE_KEY_PENDING).catch(() => {});
    }
  }, []);

  const saveSessions = useCallback((sessions: SavedSession[]) => {
    AsyncStorage.setItem(STORAGE_KEY_SESSIONS, JSON.stringify(sessions)).catch(() => {});
  }, []);

  const saveSessionId = useCallback((id: string) => {
    AsyncStorage.setItem(STORAGE_KEY_SESSION_ID, id).catch(() => {});
  }, []);

  const clearSessionId = useCallback(() => {
    AsyncStorage.removeItem(STORAGE_KEY_SESSION_ID).catch(() => {});
  }, []);

  const clearMasterAndBeats = useCallback(() => {
    AsyncStorage.removeItem(STORAGE_KEY_MASTER).catch(() => {});
    AsyncStorage.removeItem(STORAGE_KEY_BEATS).catch(() => {});
  }, []);

  // Monitor prefs live here with every other looplayer_* key — the audio
  // hook keeps the live state, this provider owns the storage surface.
  const saveMonitorRoute = useCallback((route: string) => {
    AsyncStorage.setItem(STORAGE_KEY_MONITOR_ROUTE, route).catch(() => {});
  }, []);

  const saveMonitorVolume = useCallback((v: number) => {
    AsyncStorage.setItem(STORAGE_KEY_MONITOR_VOLUME, String(v)).catch(() => {});
  }, []);

  const loadMonitorPrefs = useCallback(async () => {
    try {
      const [rawRoute, rawVol] = await Promise.all([
        AsyncStorage.getItem(STORAGE_KEY_MONITOR_ROUTE),
        AsyncStorage.getItem(STORAGE_KEY_MONITOR_VOLUME),
      ]);
      const volume = rawVol ? parseFloat(rawVol) : NaN;
      return {
        route: rawRoute,
        volume: Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : null,
      };
    } catch {
      return { route: null, volume: null };
    }
  }, []);

  const saveSetConfig = useCallback((cfg: SetConfig) => {
    AsyncStorage.setItem(STORAGE_KEY_SET_CONFIG, JSON.stringify(cfg)).catch(() => {});
  }, []);

  const saveLatencyOffsetMs = useCallback((ms: number) => {
    AsyncStorage.setItem(STORAGE_KEY_LATENCY_MS, String(ms)).catch(() => {});
  }, []);

  const persistLoops = useCallback(
    (updated: Loop[]) => {
      loopsRef.current = updated;
      if (persistTimer.current) clearTimeout(persistTimer.current);
      persistTimer.current = setTimeout(() => {
        persistTimer.current = null;
        void (async () => {
          const stamped = await persistWebMedia(loopsRef.current);
          saveLoops(stamped);
        })();
      }, 180);
    },
    [saveLoops]
  );

  const flushPersist = useCallback(() => {
    if (persistTimer.current) {
      clearTimeout(persistTimer.current);
      persistTimer.current = null;
      saveLoops(loopsRef.current);
    }
  }, [saveLoops]);

  const value: LoopPersistenceContextType = useMemo(
    () => ({
      loadAll,
      saveLoops,
      saveMasterDuration,
      saveMonitor,
      saveMetronome,
      saveBeats,
      savePendingLoop,
      saveSessions,
      saveSessionId,
      clearSessionId,
      clearMasterAndBeats,
      saveMonitorRoute,
      saveMonitorVolume,
      loadMonitorPrefs,
      saveSetConfig,
      saveLatencyOffsetMs,
      flushPersist,
      persistLoops,
    }),
    [
      loadAll,
      saveLoops,
      saveMasterDuration,
      saveMonitor,
      saveMetronome,
      saveBeats,
      savePendingLoop,
      saveSessions,
      saveSessionId,
      clearSessionId,
      clearMasterAndBeats,
      saveMonitorRoute,
      saveMonitorVolume,
      loadMonitorPrefs,
      saveSetConfig,
      saveLatencyOffsetMs,
      flushPersist,
      persistLoops,
    ]
  );

  return (
    <LoopPersistenceContext.Provider value={value}>
      {children}
    </LoopPersistenceContext.Provider>
  );
}

export function useLoopPersistence() {
  const ctx = useContext(LoopPersistenceContext);
  if (!ctx) throw new Error("useLoopPersistence must be used within LoopPersistenceProvider");
  return ctx;
}

/**
 * Schema v2 web persistence (deliberation 11): copy each take's blob into
 * OPFS once (idempotent per loop — storagePath presence marks it saved) and
 * stamp the relative path onto the loop record. Degrades silently to the
 * raw list when OPFS is unavailable.
 */
async function persistWebMedia(loops: Loop[]): Promise<Loop[]> {
  if (Platform.OS !== "web") return loops;
  let changed = false;
  const out: Loop[] = [];
  for (const loop of loops) {
    if (loop.storagePath || !loop.videoUri.startsWith("blob:")) {
      out.push(loop);
      continue;
    }
    const relPath = `takes/${loop.id}.webm`;
    try {
      const blob = await fetch(loop.videoUri).then((r) => r.blob());
      const saved = await saveMedia(relPath, blob);
      if (saved) {
        changed = true;
        out.push({ ...loop, storagePath: relPath });
        if (__DEV__) {
          opfsUsage().then((u) => {
            if (u) {
              console.log(
                `[opfs] saved ${loop.id} · usage ${(u.usage / 1e6).toFixed(1)}mb of ${(u.quota / 1e6).toFixed(1)}mb`
              );
              // 500mb budget guard (audit 4.5) — warn loudly; removal
              // paths (remove/clear/session-load) reclaim below it.
              if (u.usage > 500 * 1e6) {
                console.warn(
                  `[opfs] takes/ over the 500mb budget (${(u.usage / 1e6).toFixed(0)}mb) — remove layers to reclaim disk.`
                );
              }
            }
          });
        }
        continue;
      }
    } catch {
      /* fetch/copy failed — keep the raw loop */
    }
    out.push(loop);
  }
  return changed ? out : loops;
}

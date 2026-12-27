import React, { createContext, useContext } from "react";
import { LoopClockProvider } from "./LoopClockProvider";
import { LoopPersistenceProvider } from "./LoopPersistenceProvider";
import { LoopStateProvider, useLoopState } from "./LoopStateProvider";

export type { Loop, Phase, PendingLoop, TrackPatch, SavedSession, SetConfig, RecordingWorkflowMode } from "@/lib/loopTypes";

interface LoopContextType {
  loops: import("@/lib/loopTypes").Loop[];
  phase: import("@/lib/loopTypes").Phase;
  pendingLoop: import("@/lib/loopTypes").PendingLoop | null;
  recordingDuration: number;
  isGlobalPlaying: boolean;
  masterDuration: number | null;
  isMasterLocked: boolean;
  lockMasterDuration: () => void;
  editingLoop: import("@/lib/loopTypes").Loop | null;
  soloedId: string | null;
  monitorOn: boolean;
  setMonitorOn: (v: boolean) => void;
  metronomeOn: boolean;
  setMetronomeOn: (v: boolean) => void;
  setConfig: import("@/lib/loopTypes").SetConfig;
  setSetConfig: (patch: Partial<import("@/lib/loopTypes").SetConfig>) => void;
  latencyOffsetMs: number;
  setLatencyOffsetMs: (ms: number) => void;
  lastLatencyCheck: import("@/utils/latencyCalibration").LatencyCheckResult | null;
  isCheckingLatency: boolean;
  runLatencyCheck: () => Promise<import("@/utils/latencyCalibration").LatencyCheckResult>;
  getRecordingBoundaryOffset: () => number | null;
  canUndo: boolean;
  undoLabel: string | null;
  undoLastAction: () => void;
  maxLoops: number;
  beatsPerLoop: number;
  lockBeatsPerLoop: (b: number) => void;
  setBeatsPerLoop: (b: number) => void;
  armRecording: (seedMasterDurationMs?: number) => boolean;
  disarmRecording: () => void;
  extendDisarmTimer: () => void;
  startRecording: (freeplay?: boolean) => void;
  /** Re-anchor a live take to the recorder's true capture instant. */
  stampCaptureStart: (atMs: number) => void;
  stopAndMeasure: () => number;
  abortRecording: () => void;
  onRecordingCompleteWithRaw: (
    uri: string,
    durationMs: number,
    rawUri: string,
    rawDuration: number,
    analysis?: Partial<import("@/utils/audio-analysis").AudioAnalysis>,
    boundaryOffsetOverride?: number,
    storagePath?: string
  ) => void;
  confirmLoop: (startTrim: number, endTrim: number) => void;
  confirmBracket: (bracketStartMs?: number, volume?: number) => void;
  resizeBracket: (id: string, startTrim: number, endTrim: number) => void;
  discardPending: () => void;
  pendingBracketMs: number;
  nudgePendingBracket: (dir: -1 | 1) => void;
  setPendingBracket: (ms: number) => void;
  removeLoop: (id: string) => void;
  rerecordLayer: (id: string) => boolean;
  rerecordSlotIndex: number | null;
  moveLoop: (id: string, direction: -1 | 1) => void;
  duplicateLoop: (id: string) => void;
  toggleGlobalPlayback: () => void;
  clearAll: () => void;
  startEditLoop: (id: string) => void;
  confirmEditBracket: (id: string, bracketStartMs: number) => void;
  cancelEditLoop: () => void;
  finalizeProject: () => void;
  updateLoopTrack: (id: string, patch: import("@/lib/loopTypes").TrackPatch) => void;
  setSoloedId: (id: string | null) => void;
  getPlaybackPosition: () => number | null;
  subscribePlayback: (cb: (positionMs: number) => void) => () => void;
  /** One shared sample of the master timeline (epoch + now + length). */
  getTimeline: () => import("./LoopClockProvider").ClockTimeline | null;
  /** Bumped on every epoch re-anchor / master change — lookahead schedulers
   *  re-project on it. */
  epochVersion: number;
  savedSessions: import("@/lib/loopTypes").SavedSession[];
  saveCurrentToSessions: (name?: string) => void;
  loadSession: (session: import("@/lib/loopTypes").SavedSession) => Promise<boolean>;
  enterRecoveryTrim: () => void;
  lastRejected: string | null;
  clearRejected: () => void;
  restorePlaybackAudioMode: () => Promise<void>;
}

const LoopContext = createContext<LoopContextType | null>(null);

export function LoopProvider({ children }: { children: React.ReactNode }) {
  return (
    <LoopClockProvider>
      <LoopPersistenceProvider>
        <LoopStateProvider>
          <LoopBridge>{children}</LoopBridge>
        </LoopStateProvider>
      </LoopPersistenceProvider>
    </LoopClockProvider>
  );
}

function LoopBridge({ children }: { children: React.ReactNode }) {
  const state = useLoopState();
  return (
    <LoopContext.Provider value={state}>
      {children}
    </LoopContext.Provider>
  );
}

export function useLoops() {
  const ctx = useContext(LoopContext);
  if (!ctx) throw new Error("useLoops must be used within LoopProvider");
  return ctx;
}

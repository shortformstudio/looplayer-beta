/**
 * Shared types for the loop system.
 * Extracted from LoopContext.tsx to break the circular dependency
 * between LoopContext ↔ loopMachine.
 */

/** Per-layer track fx (deliberation 13) — playback-path only, web graph. */
export interface LayerFx {
  preset: "dry" | "space" | "echo" | "space+echo";
  /** lowpass cutoff when space is in the chain, Hz */
  filterHz?: number;
  /** echo time, ms */
  delayMs?: number;
  /** echo feedback 0..0.9 */
  feedback?: number;
  /** wet amount 0..1 */
  mix?: number;
}

export interface Loop {
  id: string;
  videoUri: string;
  duration: number;
  startTrim: number;
  endTrim: number;
  waveformData: number[];
  layerIndex: number;
  volume: number;
  muted: boolean;
  videoOpacity: number;
  /** URI of the full raw recording this loop was cut from */
  fullRecordingUri: string;
  /** Duration of the full raw recording */
  fullRecordingDuration: number;
  /** The movable timeframe bracket start position (ms into full recording) */
  bracketStartMs: number;
  /** Web schema v2: relative OPFS path of the persisted take (deliberation 11) */
  storagePath?: string;
  /** Per-layer track fx (deliberation 13) — web graph only, native dry */
  fx?: LayerFx;
}

export type Phase =
  | "idle"
  | "armed"
  | "recording"
  | "trimming"
  | "browsing"
  | "playing"
  | "finalized"
  | "recovering";

export interface PendingLoop {
  uri: string;
  duration: number;
  waveformData: number[];
  fullRecordingUri?: string;
  fullRecordingDuration?: number;
  /** Tempo detected from the recording (web); null when unknown */
  detectedBpm?: number | null;
}

export interface TrackPatch {
  volume?: number;
  muted?: boolean;
  videoOpacity?: number;
  startTrim?: number;
  endTrim?: number;
  bracketStartMs?: number;
  fx?: LayerFx;
}

export interface SavedSession {
  id: string;
  savedAt: number;
  layerCount: number;
  masterDuration: number;
  loops: Loop[];
  beatsPerLoop: number;
  /** User-given project name (save sheet); display falls back to layer count. */
  name?: string;
}

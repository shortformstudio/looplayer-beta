/**
 * Composition manifest — the deterministic contract between looplayer's
 * state machine and the native render engine (deliberation 08, stage 1).
 *
 * The manifest is the exact argument set the engine consumes: layer order,
 * sample-accurate trim windows (deliberation 04 post-trim math), per-layer
 * volume (post-mute) and opacity. One shape, three renderers:
 *   • ios     — full 5-track AVFoundation composite
 *   • android — full audio mixdown + root-video passthrough (bounded v1)
 *   • web     — OfflineAudioContext sample-accurate composite (existing)
 */

import type { LayerFx, Loop } from "@/lib/loopTypes";
import { sanitizeLoopRepeat, type ExportLoopRepeat } from "@/utils/spaceImpulse";

export interface CompositionLayerSpec {
  layerIndex: number;
  /** File name in the exports directory (native staging). */
  file: string;
  /** Source URI the engine loads. */
  sourceUri: string;
  /** Trim window into the full recording, ms — the loop's phrase. */
  startTrimMs: number;
  endTrimMs: number;
  /** Effective volume 0..1, mute folded in. */
  volume: number;
  /** Layer opacity 0..1 for video compositing. */
  opacity: number;
  /** Optional per-layer FX chain metadata (Deliberation 19 parity contract). */
  fx?: LayerFx;
}

export interface CompositionManifest {
  app: "Looplayer";
  kind: "composition";
  version: 2;
  exportedAt: string;
  masterDurationMs: number;
  /** Number of seamless loop repetitions rendered into the output (1, 4, or 8; defaults to 1). */
  loopRepeat?: ExportLoopRepeat;
  /** Total output duration in ms (`masterDurationMs * loopRepeat`). */
  totalDurationMs?: number;
  layers: CompositionLayerSpec[];
}

export const COMPOSITION_VERSION = 2;

/** Default COVER-fit opacity ramp (root back, newest front). */
export function defaultLayerOpacity(layerIndex: number, count: number): number {
  return layerIndex === count - 1
    ? 1
    : 0.28 + (layerIndex / Math.max(1, count - 1)) * 0.48;
}

/** Build the manifest from committed loops, root first. */
export function buildCompositionManifest(
  loops: Loop[],
  masterDuration: number,
  fileNameFor: (loop: Loop) => string = (l) => `Layer ${l.layerIndex + 1}`,
  loopRepeat: ExportLoopRepeat = 1
): CompositionManifest {
  const ordered = [...loops].sort((a, b) => a.layerIndex - b.layerIndex);
  const repeat = sanitizeLoopRepeat(loopRepeat);
  return {
    app: "Looplayer",
    kind: "composition",
    version: COMPOSITION_VERSION,
    exportedAt: new Date().toISOString(),
    masterDurationMs: masterDuration,
    loopRepeat: repeat,
    totalDurationMs: masterDuration * repeat,
    layers: ordered.map((l, i) => ({
      layerIndex: l.layerIndex,
      file: fileNameFor(l),
      sourceUri: l.fullRecordingUri || l.videoUri,
      startTrimMs: l.startTrim,
      endTrimMs: l.endTrim,
      volume: Math.max(0, Math.min(1, l.muted ? 0 : l.volume ?? 1)),
      opacity: Math.max(0, Math.min(1, l.videoOpacity ?? defaultLayerOpacity(i, ordered.length))),
      ...(l.fx && l.fx.preset !== "dry" ? { fx: l.fx } : {}),
    })),
  };
}

const isFiniteNumber = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);

/** Structural guard + range checks — the engine trusts nothing else. */
export function validateCompositionManifest(value: unknown): value is CompositionManifest {
  if (typeof value !== "object" || value === null) return false;
  const m = value as Record<string, unknown>;
  if (m.app !== "Looplayer" || m.kind !== "composition") return false;
  if (m.version !== COMPOSITION_VERSION) return false;
  if (!isFiniteNumber(m.masterDurationMs) || m.masterDurationMs <= 0) return false;
  if (
    m.loopRepeat !== undefined &&
    m.loopRepeat !== 1 &&
    m.loopRepeat !== 4 &&
    m.loopRepeat !== 8
  ) {
    return false;
  }
  if (!Array.isArray(m.layers) || m.layers.length === 0 || m.layers.length > 5) return false;
  return m.layers.every((raw) => {
    if (typeof raw !== "object" || raw === null) return false;
    const l = raw as Record<string, unknown>;
    return (
      isFiniteNumber(l.layerIndex) &&
      typeof l.file === "string" &&
      typeof l.sourceUri === "string" &&
      l.sourceUri.length > 0 &&
      isFiniteNumber(l.startTrimMs) &&
      l.startTrimMs >= 0 &&
      isFiniteNumber(l.endTrimMs) &&
      l.endTrimMs > (l.startTrimMs as number) &&
      isFiniteNumber(l.volume) &&
      (l.volume as number) >= 0 &&
      (l.volume as number) <= 1 &&
      isFiniteNumber(l.opacity) &&
      (l.opacity as number) >= 0 &&
      (l.opacity as number) <= 1
    );
  });
}

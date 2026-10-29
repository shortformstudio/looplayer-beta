import { Platform } from "react-native";
import type { Loop } from "@/lib/loopTypes";
import {
  ensureGraph,
  ensureMixLayer,
  removeMixLayer,
  setLayerFx,
  setMixGain,
  setMixMaster,
  setMixVoice,
} from "@/utils/webAudioGraph";

/**
 * Web single-clock buffer mix (audio-first layering).
 *
 * Every committed loop decodes once to an AudioBuffer; one
 * AudioBufferSourceNode per layer, all started on the SAME AudioContext,
 * looped on their phrase windows. Relative phase is locked forever by
 * construction — there is no per-layer media clock left to drift.
 * The monotonic master clock only supplies start offsets and gains;
 * the video elements become muted picture heads.
 *
 * Native never touches this module (no Web Audio on device) — the
 * all-layer rate-trim correction in VideoStack covers that side.
 */

interface Voice {
  src: AudioBufferSourceNode;
  loopLen: number;
}

interface MixSnapshot {
  playing: boolean;
  masterDuration: number | null;
  spec: string;
}

const buffers = new Map<string, AudioBuffer>();
const voices = new Map<string, Voice>();
let lastSnapshot: MixSnapshot | null = null;
let syncToken = 0;

function specOf(
  loops: Loop[],
  masterDuration: number | null,
  volumes: Map<string, number>
): string {
  return loops
    .map(
      (l) =>
        `${l.id}:${l.startTrim}-${l.endTrim}:${l.videoUri}:${volumes.get(l.id) ?? 1}`
    )
    .join("|");
}

async function decodeTake(
  ctx: AudioContext,
  uri: string
): Promise<AudioBuffer | null> {
  const hit = buffers.get(uri);
  if (hit) return hit;
  try {
    const data = await (await fetch(uri)).arrayBuffer();
    const decoded = await ctx.decodeAudioData(data);
    buffers.set(uri, decoded);
    return decoded;
  } catch {
    return null;
  }
}

/** Drop decoded takes no loop references anymore — bounds mix memory. */
function pruneBuffers(liveUris: Set<string>): void {
  for (const uri of Array.from(buffers.keys())) {
    if (!liveUris.has(uri)) buffers.delete(uri);
  }
}

function stopVoice(id: string): void {
  const v = voices.get(id);
  if (!v) return;
  voices.delete(id);
  try {
    v.src.onended = null;
    v.src.stop();
    v.src.disconnect();
  } catch {
    /* already stopped */
  }
  setMixVoice(id, null);
}

export interface WebMixRequest {
  loops: Loop[];
  masterDuration: number | null;
  playing: boolean;
  /** Per-layer effective volume (mute/solo already applied). */
  volumes: Map<string, number>;
  masterVolume: number;
  getPosition: () => number | null;
}

/**
 * Reconcile the live mix with the requested state. Structural changes
 * (add/remove/trim/master) restart affected voices; pure gain changes
 * ride the existing voices. Decode runs in the background — a voice
 * starts the moment its take lands.
 */
export function syncWebMix(req: WebMixRequest): void {
  if (Platform.OS !== "web") return;
  const ctx = ensureGraph();
  if (!ctx || !req.masterDuration || req.masterDuration <= 0) {
    if (!req.masterDuration) stopWebMix();
    return;
  }
  const token = ++syncToken;
  const md = req.masterDuration;
  const liveIds = new Set(req.loops.map((l) => l.id));

  // Retire voices for removed loops (and their graph entries).
  for (const id of Array.from(voices.keys())) {
    if (!liveIds.has(id)) {
      stopVoice(id);
      removeMixLayer(id);
    }
  }
  pruneBuffers(new Set(req.loops.map((l) => l.fullRecordingUri || l.videoUri)));
  setMixMaster(req.masterVolume);

  const spec = specOf(req.loops, md, req.volumes);
  const structural =
    !lastSnapshot ||
    lastSnapshot.playing !== req.playing ||
    lastSnapshot.masterDuration !== md ||
    lastSnapshot.spec !== spec;
  // Gains always ride live (smooth, no restarts).
  for (const loop of req.loops) {
    ensureMixLayer(loop.id);
    setLayerFx(loop.id, loop.fx ?? null);
    setMixGain(loop.id, req.volumes.get(loop.id) ?? 1);
  }
  lastSnapshot = { playing: req.playing, masterDuration: md, spec };

  if (!req.playing) {
    // Pause: silence voices, keep buffers/gains/fx for the resume.
    for (const id of Array.from(voices.keys())) stopVoice(id);
    return;
  }

  // (Re)start voices that are missing or structurally stale.
  void (async () => {
    if (token !== syncToken) return;
    for (const loop of req.loops) {
      if (token !== syncToken) return;
      const loopLen = loop.endTrim - loop.startTrim;
      if (loopLen <= 0) continue;
      const current = voices.get(loop.id);
      if (current && current.loopLen === loopLen && structural === false) continue;
      if (current) stopVoice(loop.id);
      const uri = loop.fullRecordingUri || loop.videoUri;
      // Decode the FULL take, loop the phrase window inside it.
      const buffer = await decodeTake(ctx, uri);
      if (token !== syncToken) return;
      if (!buffer) {
        console.warn(`[web-mix] decode failed, layer silent: ${loop.id}`);
        continue;
      }
      try {
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        const rate = 1;
        src.playbackRate.value = rate;
        // Phrase window in buffer seconds — the take starts at 0.
        const startSec = Math.max(0, loop.startTrim / 1000);
        const endSec = Math.min(buffer.duration, loop.endTrim / 1000);
        if (endSec <= startSec) continue;
        src.loopStart = startSec;
        src.loopEnd = endSec;
        // Join the running master cycle at the current phase.
        const pos = req.getPosition() ?? 0;
        const offset = startSec + (((pos % loopLen) + loopLen) % loopLen) / 1000;
        setMixVoice(loop.id, src);
        src.start(ctx.currentTime + 0.03, Math.min(offset, buffer.duration - 0.05));
        voices.set(loop.id, { src, loopLen });
      } catch {
        /* voice failed — layer stays silent until next structural sync */
      }
    }
  })();
}

/** Silence every voice. Buffers, gains, and fx survive for the resume. */
export function stopWebMix(): void {
  for (const id of Array.from(voices.keys())) stopVoice(id);
  lastSnapshot = null;
}

/** True while the engine holds a live voice for the loop. */
export function hasMixVoice(id: string): boolean {
  return voices.has(id);
}

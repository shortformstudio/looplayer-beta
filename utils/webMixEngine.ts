import { Platform } from "react-native";
import type { Loop } from "@/lib/loopTypes";
import { normalizePhase, phaseAt, planVoiceStart } from "@/lib/clockMatrix";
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
 * looped on their phrase windows. Relative phase is locked by construction:
 * there is no per-layer media clock left to drift.
 *
 * The scheduling contract (clockMatrix): decode first, then schedule. A
 * voice's start time and its buffer offset are resolved from ONE timeline
 * sample and ONE shared lead, so the milliseconds a decode took never leak
 * into the phase. The previous build scheduled each voice with
 * `ctx.currentTime + 30ms` at a phase sampled before that voice's own
 * asynchronous work — every layer carried a different, invisible offset.
 *
 * Native never touches this module (no Web Audio on device) — the
 * all-layer rate-trim correction in VideoStack covers that side.
 */

/** Scheduling lead — short enough to join on the next audio quantum (~18ms)
 *  when buffers are pre-primed by analyzeAudio, eliminating post-stop gaps. */
const VOICE_LEAD_SEC = 0.018;

interface Voice {
  src: AudioBufferSourceNode;
  uri: string;
  loopLen: number;
  spec: string;
  /** Master epoch mod loopLen that this voice is currently locked to */
  epochModMs: number;
  /** Physical AudioContext clock + buffer loop geometry for live in-place retiming */
  startedAtAudioSec: number;
  startOffsetSec: number;
  loopStartSec: number;
  loopEndSec: number;
}

/** One shared read of the master timeline. */
export interface TimelineSample {
  /** monotonic ms at which the loop head last passed */
  epochMs: number;
  /** the instant this sample was taken */
  nowMs: number;
  masterDurationMs: number;
}

const buffers = new Map<string, AudioBuffer>();
const voices = new Map<string, Voice>();
let syncToken = 0;

function layerSpecOf(l: Loop): string {
  return `${Math.round(l.startTrim * 10)}-${Math.round(l.endTrim * 10)}:${l.fullRecordingUri || l.videoUri}`;
}

/**
 * Pre-populate the decoded AudioBuffer cache right when recording finishes
 * (`analyzeAudio`), so `syncWebMix` starts new overdub layers with 0ms decode stall.
 */
export function primeMixBuffer(uri: string, buffer: AudioBuffer): void {
  if (!uri || !buffer) return;
  buffers.set(uri, buffer);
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
  /** Read the master timeline once. The engine projects every voice from
   *  the same sample, so a per-layer read is never needed. */
  getTimeline: () => TimelineSample | null;
}

/**
 * Reconcile the live mix with the requested state. Structural changes
 * (add/remove/trim/master) restart affected voices; pure gain changes
 * ride the existing voices.
 *
 * Ordering guarantees that make the timing correct:
 *   1. everything that must start is decoded first;
 *   2. one timeline sample is taken after decode;
 *   3. every starting voice gets the same start instant and the same phase
 *      projection, and starts inside one synchronous block.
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

  // Gains & FX always ride live (smooth, zero voice restarts).
  for (const loop of req.loops) {
    ensureMixLayer(loop.id);
    setLayerFx(loop.id, loop.fx ?? null);
    setMixGain(loop.id, req.volumes.get(loop.id) ?? 1);
  }

  if (!req.playing) {
    // Pause: silence voices, keep buffers/gains/fx for the resume.
    for (const id of Array.from(voices.keys())) stopVoice(id);
    return;
  }

  const timelineNow = req.getTimeline();
  const currentEpochMod = timelineNow ? normalizePhase(timelineNow.epochMs, md) : 0;

  const startVoiceNow = (
    loop: Loop,
    buffer: AudioBuffer,
    timeline: TimelineSample | null,
    audioNowSec: number,
    phaseMs: number
  ) => {
    const loopLen = loop.endTrim - loop.startTrim;
    if (loopLen <= 0 || buffer.duration <= 0) return;
    // Clamp strictly inside [0, buffer.duration] so a tiny rounding/codec delta
    // can NEVER make `endSec <= startSec` and silently drop Layer 2..5.
    const startSec = Math.max(0, Math.min(loop.startTrim / 1000, Math.max(0, buffer.duration - 0.05)));
    const endSec = Math.min(buffer.duration, Math.max(startSec + 0.05, loop.endTrim / 1000));
    if (endSec <= startSec) return;
    const effLoopLenMs = (endSec - startSec) * 1000;

    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }

    const plan = planVoiceStart(audioNowSec, {
      phaseMs,
      leadSec: VOICE_LEAD_SEC,
      startTrimMs: startSec * 1000,
      loopLenMs: effLoopLenMs,
    });
    const offsetSec = Math.max(
      startSec,
      Math.min(plan.offsetSec, Math.max(startSec, endSec - 0.01))
    );

    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.playbackRate.value = 1;
      src.loopStart = startSec;
      src.loopEnd = endSec;
      setMixVoice(loop.id, src);
      src.start(plan.startAtSec, offsetSec);
      voices.set(loop.id, {
        src,
        uri: loop.fullRecordingUri || loop.videoUri,
        loopLen,
        spec: layerSpecOf(loop),
        epochModMs: timeline ? normalizePhase(timeline.epochMs, md) : 0,
        startedAtAudioSec: plan.startAtSec,
        startOffsetSec: offsetSec,
        loopStartSec: startSec,
        loopEndSec: endSec,
      });
    } catch {
      /* voice failed — layer stays silent until next structural sync */
    }
  };

  // Split the stack into voices that keep running untouched (or update loop
  // bounds LIVE in-place without restarting!) and voices that must start.
  const toStartSync: Array<{ loop: Loop; buffer: AudioBuffer }> = [];
  const toStartAsync: Loop[] = [];

  for (const loop of req.loops) {
    const loopLen = loop.endTrim - loop.startTrim;
    if (loopLen <= 0) continue;
    const uri = loop.fullRecordingUri || loop.videoUri;
    const lSpec = layerSpecOf(loop);
    const current = voices.get(loop.id);
    if (current) {
      let epochDiff = Math.abs(current.epochModMs - currentEpochMod) % md;
      if (epochDiff > md / 2) epochDiff = md - epochDiff;
      if (current.loopLen === loopLen && current.spec === lSpec && epochDiff <= 6) {
        continue;
      }
      // Live in-place trim adaptation: if the same AudioBuffer is already
      // playing and its physical playhead is still inside the new [start, end]
      // selection, update `loopStart`/`loopEnd` directly on the live node —
      // zero restart, zero silence while dragging handles!
      const cachedBuf = buffers.get(uri);
      if (current.uri === uri && cachedBuf) {
        const newStartSec = Math.max(0, loop.startTrim / 1000);
        const newEndSec = Math.min(cachedBuf.duration, loop.endTrim / 1000);
        const audioNow = ctx.currentTime;
        const oldLen = Math.max(0.001, current.loopEndSec - current.loopStartSec);
        const elapsed = Math.max(0, audioNow - current.startedAtAudioSec);
        const rel =
          (((current.startOffsetSec - current.loopStartSec + elapsed) % oldLen) + oldLen) %
          oldLen;
        const physSec = current.loopStartSec + rel;
        if (newEndSec > newStartSec && physSec >= newStartSec && physSec < newEndSec - 0.025) {
          try {
            current.src.loopStart = newStartSec;
            current.src.loopEnd = newEndSec;
            current.startedAtAudioSec = audioNow;
            current.startOffsetSec = physSec;
            current.loopStartSec = newStartSec;
            current.loopEndSec = newEndSec;
            current.loopLen = loopLen;
            current.spec = lSpec;
            current.epochModMs = currentEpochMod;
            continue;
          } catch {
            /* fall through to clean restart */
          }
        }
      }
      stopVoice(loop.id);
    }
    const hit = buffers.get(uri);
    if (hit) {
      toStartSync.push({ loop, buffer: hit });
    } else {
      toStartAsync.push(loop);
    }
  }

  // Synchronous path for pre-primed / cached takes — starts on the very next
  // audio quantum (~18ms) with zero async decode delay or drag-storm cancel.
  if (toStartSync.length > 0 && toStartAsync.length === 0) {
    const timeline = req.getTimeline();
    const audioNowSec = ctx.currentTime;
    const phaseMs = timeline
      ? phaseAt(
          {
            epochMs: timeline.epochMs,
            masterDurationMs: timeline.masterDurationMs || md,
          },
          timeline.nowMs
        )
      : 0;
    for (const { loop, buffer } of toStartSync) {
      startVoiceNow(loop, buffer, timeline, audioNowSec, phaseMs);
    }
    return;
  }

  const allToStart = [...toStartSync.map((x) => x.loop), ...toStartAsync];
  if (allToStart.length === 0) return;

  void (async () => {
    // 1. decode phase — no clock is read while this runs.
    const decoded: Array<{ loop: Loop; buffer: AudioBuffer }> = [];
    for (const loop of allToStart) {
      if (token !== syncToken) return;
      const uri = loop.fullRecordingUri || loop.videoUri;
      // Decode the FULL take, loop the phrase window inside it.
      const buffer = await decodeTake(ctx, uri);
      if (token !== syncToken) return;
      if (!buffer) {
        console.warn(`[web-mix] decode failed, layer silent: ${loop.id}`);
        continue;
      }
      decoded.push({ loop, buffer });
    }
    if (decoded.length === 0 || token !== syncToken) return;

    // 2. one timeline sample, taken after every decode has landed.
    const timeline = req.getTimeline();
    const audioNowSec = ctx.currentTime;

    // 3. one start instant for the whole set.
    const phaseMs = timeline
      ? phaseAt(
          {
            epochMs: timeline.epochMs,
            masterDurationMs: timeline.masterDurationMs || md,
          },
          timeline.nowMs
        )
      : 0;

    for (const { loop, buffer } of decoded) {
      startVoiceNow(loop, buffer, timeline, audioNowSec, phaseMs);
    }
  })();
}

/** Silence every voice. Buffers, gains, and fx survive for the resume. */
export function stopWebMix(): void {
  for (const id of Array.from(voices.keys())) stopVoice(id);
}

/** True while the engine holds a live voice for the loop. */
export function hasMixVoice(id: string): boolean {
  return voices.has(id);
}

/**
 * Read-only view for the deterministic clock-matrix spec: the exact phase
 * each voice would be placed at for a given timeline sample. Mirrors the
 * scheduling path above so the test measures the shipped math.
 */
export function planMixStarts(
  loops: Loop[],
  masterDurationMs: number,
  timeline: TimelineSample,
  audioNowSec: number,
  leadSec = VOICE_LEAD_SEC
): Array<{ id: string; startAtSec: number; offsetSec: number; startPhaseMs: number }> {
  const phaseMs = phaseAt(
    { epochMs: timeline.epochMs, masterDurationMs: masterDurationMs },
    timeline.nowMs
  );
  return loops.map((loop) => {
    const loopLen = loop.endTrim - loop.startTrim;
    const plan = planVoiceStart(audioNowSec, {
      phaseMs,
      leadSec,
      startTrimMs: loop.startTrim,
      loopLenMs: loopLen,
    });
    return { id: loop.id, ...plan };
  });
}

/** The master phase a running mix is at, from its own timeline sample. */
export function mixPhaseMs(
  masterDurationMs: number,
  timeline: TimelineSample
): number {
  return normalizePhase(
    timeline.nowMs - timeline.epochMs,
    masterDurationMs
  );
}

/** Read-only diagnostic snapshot of active mix voices (used by E2E verification). */
export function getMixSnapshot(): {
  voiceIds: string[];
  voiceCount: number;
  bufferCount: number;
  contextState: string;
} {
  const ctx = ensureGraph();
  return {
    voiceIds: Array.from(voices.keys()),
    voiceCount: voices.size,
    bufferCount: buffers.size,
    contextState: ctx?.state ?? "none",
  };
}

if (typeof window !== "undefined") {
  (window as unknown as { __looplayerMix?: unknown }).__looplayerMix = {
    getSnapshot: getMixSnapshot,
  };
  if ((globalThis as { __DEV__?: boolean }).__DEV__) {
    (window as unknown as { __looplayerClock?: unknown }).__looplayerClock = {
      planMixStarts,
      mixPhaseMs,
      voiceLeadSec: VOICE_LEAD_SEC,
    };
  }
}

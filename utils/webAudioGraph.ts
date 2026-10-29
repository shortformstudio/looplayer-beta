/**
 * Web audio graph — hybrid routing (deliberation 03) + per-layer track fx
 * (deliberation 13, candidate 2).
 *
 * The monotonic master clock stays the single source of truth on every
 * platform; on web the five layer <video> elements are additionally routed
 * through an AudioContext via createMediaElementSource, giving composite
 * mixing and a place to mask loop-seam resyncs with a short gain dip.
 *
 * Track fx (deliberation 13): per-layer chains built from standard web
 * audio nodes — biquad lowpass, delay with feedback, and a procedurally
 * generated convolver (space). Native stays dry (divergence logged in 06);
 * fx is a web-first instrument dimension until a native engine justifies
 * itself. Falsifying trigger: 5 active convolvers forcing the browser's
 * latency hint to buffer 150ms → retreat to master-bus-only fx.
 *
 * Native divergence accepted (deliberation 06): ios/android play
 * independent expo-video players with hard boundary cuts — no seam masking
 * across the bridge. Falsifying trigger: speaker-damaging pops on ios would
 * force a native volume-fader module. Until then native is the scratchpad,
 * web is the polished performance surface.
 *
 * Monitoring decision (deliberation 09): the microphone stays OUT of this
 * graph — zero-latency direct monitoring on native (os-level pass-through),
 * and on web the mic probe feeds its analyser only, never the destination.
 * Falsifying trigger: performers reporting the dry monitor as unusable
 * forces a dedicated low-latency worklet effects bus.
 *
 * All functions are safe no-ops off-web. Attaching mutes the element's
 * direct output (the graph becomes its only route), so an element can only
 * be attached once per life — re-attaching a fresh element is fine, but
 * detaching is permanent for that element (it cannot be re-routed).
 */

import type { LayerFx } from "@/lib/loopTypes";

interface FxNodes {
  filter: BiquadFilterNode | null;
  delay: DelayNode | null;
  delayGain: GainNode | null;
  feedback: GainNode | null;
  convolver: ConvolverNode | null;
  wet: GainNode | null;
}

interface GraphLayer {
  /** Element source (element path) or null (buffer-mix path). */
  srcNode: MediaElementAudioSourceNode | null;
  /** Live buffer-mix voice, if the engine placed one. */
  voice: AudioBufferSourceNode | null;
  gain: GainNode;
  fx: LayerFx | null;
  fxNodes: FxNodes;
}

interface GraphState {
  ctx: AudioContext | null;
  master: GainNode | null;
  impulse: AudioBuffer | null;
  layers: Map<string, GraphLayer>;
}

const state: GraphState = { ctx: null, master: null, impulse: null, layers: new Map() };

export function isWebAudioAvailable(): boolean {
  if (typeof window === "undefined") return false;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return !!Ctor;
}

/** Create (lazily) and resume the shared graph context. Call from a user
 *  gesture path whenever possible — autoplay policy requires it. */
export function ensureGraph(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!state.ctx) {
    try {
      state.ctx = new Ctor();
      state.master = state.ctx.createGain();
      state.master.gain.value = 1;
      state.master.connect(state.ctx.destination);
      state.impulse = buildSpaceImpulse(state.ctx, 2.2);
      if (__DEV__) {
        console.log(
          "[web-audio] graph active · baseLatency:",
          state.ctx.baseLatency,
          "· outputLatency:",
          state.ctx.outputLatency
        );
      }
    } catch {
      return null;
    }
  }
  if (state.ctx.state === "suspended") {
    state.ctx.resume().catch(() => {});
  }
  return state.ctx;
}

/** Procedural space — exponential-decay stereo noise, no IR files. */
function buildSpaceImpulse(ctx: AudioContext, seconds: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.max(1, Math.floor(seconds * sr));
  const buffer = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.4);
    }
  }
  return buffer;
}

/** Route a layer's video element into the graph. Idempotent per element. */
export function attachLayer(id: string, el: HTMLMediaElement): boolean {
  const ctx = ensureGraph();
  if (!ctx || !state.master) return false;
  if (state.layers.has(id)) return true;
  try {
    const srcNode = ctx.createMediaElementSource(el);
    const gain = ctx.createGain();
    gain.gain.value = 1;
    srcNode.connect(gain);
    gain.connect(state.master);
    state.layers.set(id, {
      srcNode,
      voice: null,
      gain,
      fx: null,
      fxNodes: { filter: null, delay: null, delayGain: null, feedback: null, convolver: null, wet: null },
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Buffer-mix layer entry (web audio-first engine): gain + fx without an
 * element source. The engine plugs AudioBufferSourceNode voices into it.
 */
export function ensureMixLayer(id: string): boolean {
  const ctx = ensureGraph();
  if (!ctx || !state.master) return false;
  if (state.layers.has(id)) return true;
  try {
    const gain = ctx.createGain();
    gain.gain.value = 1;
    gain.connect(state.master);
    state.layers.set(id, {
      srcNode: null,
      voice: null,
      gain,
      fx: null,
      fxNodes: { filter: null, delay: null, delayGain: null, feedback: null, convolver: null, wet: null },
    });
    return true;
  } catch {
    return false;
  }
}

/** Plug (or unplug, with null) a buffer-mix voice into the layer gain. */
export function setMixVoice(id: string, src: AudioBufferSourceNode | null): void {
  const layer = state.layers.get(id);
  if (!layer) return;
  if (layer.voice) {
    try {
      layer.voice.disconnect();
    } catch {
      /* already gone */
    }
    layer.voice = null;
  }
  if (src) {
    try {
      src.connect(layer.gain);
      layer.voice = src;
    } catch {
      /* voice unusable */
    }
  }
}

/** Smooth per-layer gain — mute/solo/volume ride without restarts. */
export function setMixGain(id: string, v: number): void {
  const ctx = state.ctx;
  const layer = state.layers.get(id);
  if (!ctx || !layer) return;
  try {
    layer.gain.gain.setTargetAtTime(Math.max(0, Math.min(1, v)), ctx.currentTime, 0.015);
  } catch {
    /* graph gone */
  }
}

/** Smooth master gain — the monitor volume. */
export function setMixMaster(v: number): void {
  const ctx = state.ctx;
  if (!ctx || !state.master) return;
  try {
    state.master.gain.setTargetAtTime(Math.max(0, Math.min(1, v)), ctx.currentTime, 0.015);
  } catch {
    /* graph gone */
  }
}

/** Remove a buffer-mix entry (voice stopped by the engine first). */
export function removeMixLayer(id: string): void {
  const layer = state.layers.get(id);
  if (!layer || layer.srcNode) return;
  setMixVoice(id, null);
  detachLayer(id);
}

export function detachLayer(id: string): void {
  const layer = state.layers.get(id);
  if (!layer) return;
  clearFxNodes(layer);
  try {
    layer.gain.disconnect();
    layer.srcNode?.disconnect();
  } catch {
    /* already disconnected */
  }
  state.layers.delete(id);
}

/**
 * Per-layer track fx — standard nodes only (deliberation 13). Rebuilds the
 * chain when the preset changes; params update in place on tweaks. The dry
 * volume gain always sits between source and master.
 */
export function setLayerFx(id: string, fx: LayerFx | null | undefined): void {
  const ctx = state.ctx;
  const layer = state.layers.get(id);
  if (!ctx || !state.master || !layer) return;
  const want = fx && fx.preset !== "dry" ? fx : null;
  if (want === layer.fx) return;
  layer.fx = want;
  clearFxNodes(layer);
  if (!want) return;

  const nodes: FxNodes = { filter: null, delay: null, delayGain: null, feedback: null, convolver: null, wet: null };
  const wantSpace = want.preset === "space" || want.preset === "space+echo";
  const wantEcho = want.preset === "echo" || want.preset === "space+echo";
  const mix = want.mix ?? 0.45;
  const t = ctx.currentTime;

  // Insert the filter between the volume gain and master.
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = want.filterHz ?? 3200;
  filter.Q.value = 0.6;
  layer.gain.disconnect();
  layer.gain.connect(filter);
  filter.connect(state.master);
  nodes.filter = filter;

  if (wantEcho) {
    const delay = ctx.createDelay(2.0);
    delay.delayTime.value = (want.delayMs ?? 260) / 1000;
    const delayGain = ctx.createGain();
    delayGain.gain.setValueAtTime(0, t);
    delayGain.gain.linearRampToValueAtTime(mix, t + 0.05);
    const feedback = ctx.createGain();
    feedback.gain.value = want.feedback ?? 0.42;
    filter.connect(delay);
    delay.connect(delayGain);
    delayGain.connect(state.master);
    delay.connect(feedback);
    feedback.connect(delay);
    nodes.delay = delay;
    nodes.delayGain = delayGain;
    nodes.feedback = feedback;
  }

  if (wantSpace && state.impulse) {
    const convolver = ctx.createConvolver();
    convolver.buffer = state.impulse;
    const wet = ctx.createGain();
    wet.gain.setValueAtTime(0, t);
    wet.gain.linearRampToValueAtTime(mix, t + 0.05);
    filter.connect(convolver);
    convolver.connect(wet);
    wet.connect(state.master);
    nodes.convolver = convolver;
    nodes.wet = wet;
  }

  layer.fxNodes = nodes;
}

function clearFxNodes(layer: GraphLayer): void {
  const { fxNodes, gain, srcNode } = layer;
  for (const node of [fxNodes.filter, fxNodes.delay, fxNodes.delayGain, fxNodes.feedback, fxNodes.convolver, fxNodes.wet]) {
    try {
      node?.disconnect();
    } catch {
      /* already disconnected */
    }
  }
  // Restore the dry route: source → gain → master.
  try {
    gain.disconnect();
    gain.connect(state.master!);
    if (!srcNode || !gain) return;
  } catch {
    /* master gone */
  }
}

/**
 * Mask a loop-seam resync: a short gain dip (≈12ms) around the boundary
 * seek hides the re-attack click. Scheduled on the audio clock so it lands
 * sample-accurately regardless of main-thread jitter.
 */
export function dipLayer(id: string, durationMs = 12, depth = 0.35): void {
  const ctx = state.ctx;
  const layer = state.layers.get(id);
  if (!ctx || !layer) return;
  try {
    const t = ctx.currentTime;
    const g = layer.gain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(1, t);
    g.linearRampToValueAtTime(depth, t + durationMs / 2000);
    g.linearRampToValueAtTime(1, t + durationMs / 1000);
  } catch {
    /* scheduling failed — the hard resync still happens */
  }
}

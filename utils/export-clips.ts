/**
 * Clip export — materializes the finalized loop windows as video files.
 *
 * Two products:
 *   • Composite (web)  — every layer rendered together in layer order (root
 *     at the back) into ONE video: one pass of the master loop, drawn per
 *     frame onto a canvas (COVER-fit, per-layer opacity), with each layer's
 *     audio routed through the Web Audio API at its layer volume. This is
 *     "the exported video with all layers".
 *   • Per-layer clips  — each layer's phrase as its own file.
 *
 * Web:   captureStream + MediaRecorder. Videos play muted to satisfy browser
 *        autoplay policy, then unmute once rolling (the captured track then
 *        carries audio). Composite audio runs through AudioContext media
 *        sources, which tap the media directly and are immune to element
 *        muting.
 * Native: expo-camera writes cache files; true trimming needs a native
 *        AVFoundation/MediaCodec module (not available in this managed
 *        build), so per-layer export copies the full take into the app's
 *        documents directory, flagged `untrimmed: true`. Composite export is
 *        offered by the web build only.
 */
import { Platform } from "react-native";
import type { Loop } from "@/context/LoopContext";
import { getPreferredVideoMimeType, getSupportedMimeType } from "@/utils/web-recording";
import { encodeAudioBufferWav } from "@/utils/wav";
import { buildCompositionManifest, defaultLayerOpacity } from "@/lib/compositionManifest";
import {
  buildSeededSpaceImpulse,
  computeCompositionTailMs,
  connectOfflineLayerGraph,
  foldTailIntoLoop,
  LOOPLAYER_SPACE_SECONDS,
  sanitizeLoopRepeat,
  softLimitChannelInPlace,
  tileLoopChannel,
  type ExportLoopRepeat,
} from "@/utils/spaceImpulse";

export interface ExportedClip {
  layerIndex: number;
  fileName: string;
  mimeType: string;
  /** Same-origin object URL (web) or file:// URI (native). Revoked by the caller when done. */
  uri: string;
  /** The phrase rendered into the file, ms into the source recording */
  windowMs: [number, number];
  /** True when the file is the full take, not the trimmed phrase (native only) */
  untrimmed: boolean;
}

export interface CompositeClip {
  fileName: string;
  mimeType: string;
  uri: string;
  windowMs: [number, number];
  layerCount: number;
  loopRepeat?: ExportLoopRepeat;
}

function extensionForMime(mime: string): string {
  if (mime.includes("mp4")) return "mp4";
  if (mime.includes("quicktime")) return "mov";
  return "webm";
}

/* ─────────────────────────── web: shared helpers ─────────────────────── */

function captureStreamOf(video: HTMLVideoElement): MediaStream | undefined {
  const capture = (video as HTMLVideoElement & {
    captureStream?: (frameRate?: number) => MediaStream;
  }).captureStream;
  return capture?.call(video);
}

function waitFor(video: HTMLVideoElement, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const onEvent = () => {
      video.removeEventListener(event, onEvent);
      video.removeEventListener("error", onError);
      resolve();
    };
    const onError = () => {
      video.removeEventListener(event, onEvent);
      video.removeEventListener("error", onError);
      reject(new Error(`Video failed during ${event}: ${video.error?.message ?? "unknown"}`));
    };
    video.addEventListener(event, onEvent, { once: true });
    video.addEventListener("error", onError);
  });
}

/** Seek a hidden video to a time and resolve once the frame is decodable. */
async function seekTo(video: HTMLVideoElement, ms: number): Promise<void> {
  if (Math.abs(video.currentTime * 1000 - ms) > 60 || video.readyState < 2) {
    video.currentTime = Math.max(0, ms / 1000);
    await waitFor(video, "seeked");
  }
}

/**
 * Start an unmuted-capable playback under autoplay policy:
 * begin muted (always allowed), then unmute once rolling.
 */
async function playAudibly(video: HTMLVideoElement): Promise<void> {
  video.muted = true;
  await video.play();
  video.muted = false;
}

/** Best-effort teardown for throwaway preview/export elements. */
function releaseVideoElement(v: HTMLVideoElement): void {
  try {
    v.pause();
    v.removeAttribute("src");
    v.load();
    v.remove();
  } catch {
    /* teardown best-effort */
  }
}

/** Chunk collector + stop/error promise shared by the composite paths. */
function collectRecording(recorder: MediaRecorder, mimeType: string): Promise<Blob> {
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  return new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    recorder.onerror = () => reject(new Error("MediaRecorder failed during export."));
  });
}

/* ─────── deterministic offline audio + FX parity + social tiling (delib 05 & 19) ────── */

/**
 * Render the master composition sample-accurately with an `OfflineAudioContext`,
 * honoring every layer's live FX chain (`lowpass`, `echo` + `feedback`, and
 * `space` convolver with the shared seeded room impulse), folding post-loop
 * reverb/delay tails modulo `masterDuration` into a steady-state seamless loop,
 * and tiling `loopRepeat` (`1×`, `4×`, or `8×`) times for social/DAW export.
 *
 * Throws when the browser lacks `OfflineAudioContext` or cannot decode a layer —
 * callers fall back to live graph capture.
 */
export async function renderCompositeAudioOffline(
  loops: Loop[],
  masterDuration: number,
  loopRepeat: ExportLoopRepeat = 1
): Promise<AudioBuffer> {
  if (typeof window === "undefined") {
    throw new Error("Offline composite audio is web-only.");
  }
  const OfflineCtor =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  if (!OfflineCtor) {
    throw new Error("This browser lacks OfflineAudioContext.");
  }

  const repeat = sanitizeLoopRepeat(loopRepeat);
  const sampleRate = 48000;
  const loopSamples = Math.max(1, Math.round((masterDuration / 1000) * sampleRate));
  const tailMs = computeCompositionTailMs(loops, LOOPLAYER_SPACE_SECONDS);
  const tailSamples = Math.max(0, Math.ceil((tailMs / 1000) * sampleRate));
  const renderLength = loopSamples + tailSamples;

  const ctx = new OfflineCtor(2, renderLength, sampleRate);
  const needsSpace = loops.some(
    (l) =>
      !l.muted &&
      (l.volume ?? 1) > 0 &&
      (l.fx?.preset === "space" || l.fx?.preset === "space+echo") &&
      (l.fx?.mix ?? 0.45) > 0
  );
  const sharedImpulse = needsSpace
    ? buildSeededSpaceImpulse(ctx, LOOPLAYER_SPACE_SECONDS)
    : null;

  for (const loop of loops) {
    const uri = loop.fullRecordingUri || loop.videoUri;
    const data = await (await fetch(uri)).arrayBuffer();
    const decoded = await ctx.decodeAudioData(data);
    const startSec = Math.max(0, loop.startTrim / 1000);
    const durSec = Math.min(
      masterDuration / 1000,
      Math.max(0.01, (loop.endTrim - loop.startTrim) / 1000)
    );
    const src = ctx.createBufferSource();
    src.buffer = decoded;
    const effectiveVol = loop.muted ? 0 : loop.volume ?? 1;
    connectOfflineLayerGraph(ctx, src, ctx.destination, effectiveVol, loop.fx, sharedImpulse);
    src.start(0, startSec, durSec);
  }

  const rawRendered = await ctx.startRendering();

  // If completely dry (tailSamples === 0) and 1x repeat with <= 1 active layer at normal gain,
  // foldTailIntoLoop is an exact identity copy while softLimitChannelInPlace leaves [-0.98, 0.98] untouched.
  const outSamples = loopSamples * repeat;
  const finalBuffer = ctx.createBuffer(2, outSamples, sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const rawCh = rawRendered.getChannelData(ch);
    const foldedCycle =
      tailSamples > 0 ? foldTailIntoLoop(rawCh, loopSamples) : rawCh.subarray(0, loopSamples);
    const safeCycle = new Float32Array(foldedCycle.length);
    safeCycle.set(foldedCycle);
    softLimitChannelInPlace(safeCycle);
    const tiled = tileLoopChannel(safeCycle, repeat);
    finalBuffer.getChannelData(ch).set(tiled);
  }

  return finalBuffer;
}

function suffixForRepeat(repeat: ExportLoopRepeat): string {
  return repeat > 1 ? ` (${repeat}x)` : "";
}

/**
 * Final-phase audio mix (web): the same deterministic FX-parity offline render
 * as the video composite, folded seamlessly and tiled `loopRepeat` (`1× / 4× / 8×`)
 * times into a lossless 48 kHz stereo `.wav` download.
 */
export async function exportCompositionWavOnWeb(
  loops: Loop[],
  masterDuration: number,
  loopRepeat: ExportLoopRepeat = 1
): Promise<CompositeClip> {
  if (loops.length === 0 || !masterDuration) {
    throw new Error("Record a loop first — the master tempo is unset.");
  }
  const repeat = sanitizeLoopRepeat(loopRepeat);
  const totalDurationMs = masterDuration * repeat;
  const ordered = [...loops].sort((a, b) => a.layerIndex - b.layerIndex);
  const rendered = await renderCompositeAudioOffline(ordered, masterDuration, repeat);
  const blob = encodeAudioBufferWav(rendered);
  return {
    fileName: `Looplayer Composition${suffixForRepeat(repeat)}.wav`,
    mimeType: "audio/wav",
    uri: URL.createObjectURL(blob),
    windowMs: [0, totalDurationMs],
    layerCount: ordered.length,
    loopRepeat: repeat,
  };
}

/* ─────────────────────────── composite (web) ─────────────────────────── */

interface CompositeLayer {
  video: HTMLVideoElement;
  loop: Loop;
  gain: GainNode;
  opacity: number;
}

/**
 * Render one pass of the master loop with every layer composited.
 * Layer order = layerIndex order (root at the back).
 *
 * Audio: deterministic offline render first (deliberation 05) — the
 * exported file gets a sample-accurate composite with no seam masks and no
 * ppm drift. If the browser can't decode a layer offline, the export falls
 * back to the live media-element graph capture.
 */
export async function exportCompositeOnWeb(
  loops: Loop[],
  masterDuration: number,
  loopRepeat: ExportLoopRepeat = 1
): Promise<CompositeClip> {
  if (typeof document === "undefined" || !("MediaRecorder" in window)) {
    throw new Error("Composite export needs a modern browser with MediaRecorder.");
  }
  if (loops.length === 0 || masterDuration <= 0) {
    throw new Error("Nothing to export — record a loop first.");
  }

  const repeat = sanitizeLoopRepeat(loopRepeat);
  const totalDurationMs = masterDuration * repeat;

  const AudioContextCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextCtor) {
    throw new Error("This browser lacks Web Audio — cannot mix layer audio.");
  }

  const ordered = [...loops].sort((a, b) => a.layerIndex - b.layerIndex);

  // Load + seek every layer first so the composite starts frame-aligned.
  // Videos stay muted — they supply frames only; audio comes from the
  // offline buffer (or the live graph on fallback).
  const layers: CompositeLayer[] = [];
  const created: HTMLVideoElement[] = [];
  let ctx: AudioContext | null = null;

  try {
    for (const loop of ordered) {
      const video = document.createElement("video");
      video.src = loop.fullRecordingUri || loop.videoUri;
      video.preload = "auto";
      video.muted = true;
      video.playsInline = true;
      video.crossOrigin = "anonymous";
      video.style.display = "none";
      document.body.appendChild(video);
      created.push(video);
      await waitFor(video, "loadedmetadata");
      await seekTo(video, loop.startTrim);

      const i = loop.layerIndex;
      const opacity = loop.videoOpacity ?? defaultLayerOpacity(i, ordered.length);

      layers.push({ video, loop, gain: null as unknown as GainNode, opacity });
    }

    // Output canvas sized from the first layer's frame, portrait-fitted.
    const first = layers[0].video;
    const baseW = Math.max(2, first.videoWidth || 1080);
    const baseH = Math.max(2, first.videoHeight || 1920);
    const canvas = document.createElement("canvas");
    canvas.width = baseW;
    canvas.height = baseH;
    const g = canvas.getContext("2d");
    if (!g) throw new Error("Canvas 2D context unavailable.");

    // Deterministic offline audio first (with full FX parity + wrapped tails + repeat tiling)
    const offlineBuffer = await renderCompositeAudioOffline(ordered, masterDuration, repeat).catch(
      (err) => {
        console.warn("[export] offline audio unavailable — live capture fallback:", err);
        return null;
      }
    );

    const mimeType = getPreferredVideoMimeType();
    const stream = canvas.captureStream(60);

    ctx = new AudioContextCtor();
    if (ctx.state === "suspended") await ctx.resume();

    if (offlineBuffer) {
      // Play the pre-rendered composite into the capture — mathematically
      // clean audio, aligned to the canvas epoch by construction (both are
      // exactly totalDurationMs long and start together).
      const srcNode = ctx.createBufferSource();
      srcNode.buffer = offlineBuffer;
      const dest = ctx.createMediaStreamDestination();
      srcNode.connect(dest);
      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));

      const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: 10_000_000,
      });
      const stopped = collectRecording(recorder, mimeType);

      // Kick every video (muted, frames only) and the audio buffer together.
      for (const layer of layers) {
        await layer.video.play();
      }
      const epoch = performance.now();
      srcNode.start();
      recorder.start(500);

      await runCompositeFrames(layers, g, canvas, masterDuration, repeat, epoch, () => {
        if (recorder.state !== "inactive") recorder.stop();
        try {
          srcNode.stop();
        } catch {
          /* already ended */
        }
      });
      const blob = await stopped;

      return {
        fileName: `Looplayer Composition${suffixForRepeat(repeat)}.${extensionForMime(blob.type)}`,
        mimeType: blob.type,
        uri: URL.createObjectURL(blob),
        windowMs: [0, totalDurationMs],
        layerCount: layers.length,
        loopRepeat: repeat,
      };
    }

    // ── live fallback: per-layer media element sources routed through identical seeded FX chain ────
    const dest = ctx.createMediaStreamDestination();
    const fallbackImpulse = buildSeededSpaceImpulse(ctx, LOOPLAYER_SPACE_SECONDS);
    for (const layer of layers) {
      const source = ctx.createMediaElementSource(layer.video);
      const effectiveVol = layer.loop.muted ? 0 : layer.loop.volume ?? 1;
      connectOfflineLayerGraph(ctx, source, dest, effectiveVol, layer.loop.fx, fallbackImpulse);
    }
    dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 10_000_000,
    });
    const stopped = collectRecording(recorder, mimeType);

    for (const layer of layers) {
      await playAudibly(layer.video);
    }

    const epoch = performance.now();
    recorder.start(500);

    await runCompositeFrames(layers, g, canvas, masterDuration, repeat, epoch, () => {
      if (recorder.state !== "inactive") recorder.stop();
    });
    const blob = await stopped;

    return {
      fileName: `Looplayer Composition${suffixForRepeat(repeat)}.${extensionForMime(blob.type)}`,
      mimeType: blob.type,
      uri: URL.createObjectURL(blob),
      windowMs: [0, totalDurationMs],
      layerCount: layers.length,
      loopRepeat: repeat,
    };
  } finally {
    created.forEach(releaseVideoElement);
    ctx?.close().catch(() => {});
  }
}

/**
 * Drive the composite canvas for `loopRepeat` master loop cycles (`1×`, `4×`, or `8×`):
 * per-frame draw of every layer at the modulo loop position, with each video
 * clamped/re-seeked cleanly across cycle boundaries.
 */
async function runCompositeFrames(
  layers: CompositeLayer[],
  g: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  masterDuration: number,
  loopRepeat: ExportLoopRepeat,
  epoch: number,
  onDone: () => void
): Promise<void> {
  const totalDurationMs = masterDuration * sanitizeLoopRepeat(loopRepeat);
  return new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(guardTimer);
      onDone();
      resolve();
    };
    let frames = 0;
    const draw = () => {
      if (settled) return;
      const elapsed = Math.max(0, performance.now() - epoch);
      if (elapsed >= totalDurationMs && frames > 15) {
        finish();
        return;
      }
      const pos = elapsed % masterDuration;

      g.fillStyle = "#07090d";
      g.fillRect(0, 0, canvas.width, canvas.height);

      for (const layer of layers) {
        const { video, loop } = layer;
        const target = loop.startTrim + pos;
        const actual = video.currentTime * 1000;
        if ((video.ended || Math.abs(actual - target) > 120) && !video.seeking) {
          try {
            video.currentTime = Math.max(0, Math.min(loop.endTrim, target) / 1000);
            if (video.paused) {
              video.play().catch(() => {});
            }
          } catch { /* keep drawing; next frame re-clamps */ }
        }
        if (video.readyState < 2 || video.videoWidth === 0) continue;

        const vw = video.videoWidth;
        const vh = video.videoHeight;
        const scale = Math.max(canvas.width / vw, canvas.height / vh);
        const w = vw * scale;
        const h = vh * scale;
        const x = (canvas.width - w) / 2;
        const y = (canvas.height - h) / 2;
        g.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
        try {
          g.drawImage(video, x, y, w, h);
        } catch { /* frame not ready */ }
        g.globalAlpha = 1;
      }

      frames += 1;
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
    // Hard guard: full multi-loop duration plus 2.5 seconds of headroom.
    const guardTimer = setTimeout(finish, totalDurationMs + 2500);
  });
}

/* ───────────────────────── per-layer clips (web) ─────────────────────── */

async function trimClipOnWeb(loop: Loop): Promise<ExportedClip> {
  // Audio-only layer stem export fallback: if the take is pure audio (WAV / WebM
  // audio with 0 video tracks), slice the exact [startTrim, endTrim] phrase into
  // a lossless 48 kHz stereo WAV stem via Web Audio instead of failing <video>.captureStream()!
  const exportAudioStem = async (): Promise<ExportedClip> => {
    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) {
      throw new Error("Web Audio is required to export audio stems.");
    }
    const ctx = new AudioContextCtor();
    try {
      const srcUri = loop.fullRecordingUri || loop.videoUri;
      const data = await (await fetch(srcUri)).arrayBuffer();
      const decoded = await ctx.decodeAudioData(data);
      const sr = decoded.sampleRate;
      const numCh = Math.min(2, Math.max(1, decoded.numberOfChannels));
      const startMs = Math.max(0, Math.min(loop.startTrim, decoded.duration * 1000));
      const endMs = Math.max(startMs + 50, Math.min(loop.endTrim, decoded.duration * 1000));
      const startFrame = Math.floor((startMs / 1000) * sr);
      const endFrame = Math.min(decoded.length, Math.ceil((endMs / 1000) * sr));
      const outLen = Math.max(1, endFrame - startFrame);
      const trimmed = ctx.createBuffer(numCh, outLen, sr);
      const vol = loop.muted ? 0 : (loop.volume ?? 1);
      for (let c = 0; c < numCh; c++) {
        const srcCh = decoded.getChannelData(c);
        const dstCh = trimmed.getChannelData(c);
        for (let i = 0; i < outLen; i++) {
          dstCh[i] = srcCh[startFrame + i] * vol;
        }
      }
      const wavBlob = encodeAudioBufferWav(trimmed);
      return {
        layerIndex: loop.layerIndex,
        fileName: `Layer ${loop.layerIndex + 1}.wav`,
        mimeType: "audio/wav",
        uri: URL.createObjectURL(wavBlob),
        windowMs: [startMs, endMs],
        untrimmed: false,
      };
    } finally {
      ctx.close().catch(() => {});
    }
  };

  const video = document.createElement("video");
  video.src = loop.videoUri;
  video.preload = "auto";
  video.playsInline = true;
  video.style.display = "none";
  document.body.appendChild(video);

  try {
    await waitFor(video, "loadedmetadata");
    if (!video.videoWidth || !video.videoHeight) {
      return await exportAudioStem();
    }
    const startMs = Math.max(0, Math.min(loop.startTrim, loop.duration));
    const endMs = Math.max(startMs + 50, Math.min(loop.endTrim, loop.duration));
    await seekTo(video, startMs);

    const mimeType = getSupportedMimeType();
    const stream = captureStreamOf(video);
    if (!stream || stream.getVideoTracks().length === 0) {
      return await exportAudioStem();
    }

    const mediaRecorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 8_000_000,
    });
    const stopped = collectRecording(mediaRecorder, mimeType);

    mediaRecorder.start(500);
    await playAudibly(video);

    const playMs = endMs - startMs;
    const hardStop = Date.now() + playMs + 2500;
    await new Promise<void>((resolve) => {
      const poll = () => {
        if (video.ended || video.currentTime * 1000 >= endMs - 30 || Date.now() >= hardStop) {
          resolve();
          return;
        }
        requestAnimationFrame(poll);
      };
      poll();
    });

    if (mediaRecorder.state !== "inactive") mediaRecorder.stop();
    const blob = await stopped;

    return {
      layerIndex: loop.layerIndex,
      fileName: `Layer ${loop.layerIndex + 1}.${extensionForMime(blob.type)}`,
      mimeType: blob.type,
      uri: URL.createObjectURL(blob),
      windowMs: [startMs, endMs],
      untrimmed: false,
    };
  } finally {
    releaseVideoElement(video);
  }
}

/* ─────────────────────────── per-layer (native) ──────────────────────── */

async function copyClipOnNative(loop: Loop): Promise<ExportedClip> {
  const fs = await import("expo-file-system");
  const { File, Directory, Paths } = fs;
  const exportDir = new Directory(Paths.document, "Looplayer Exports");
  if (!exportDir.exists) exportDir.create({ intermediates: true });

  const source = new File(loop.videoUri);
  const ext = source.extension || "mp4";
  const fileName = `Layer ${loop.layerIndex + 1}.${ext}`;
  const dest = new File(exportDir, fileName);
  // Always refresh — a re-trimmed layer must never reuse a stale file.
  if (dest.exists) dest.delete();
  source.copy(dest);

  return {
    layerIndex: loop.layerIndex,
    fileName,
    mimeType: ext === "mp4" ? "video/mp4" : "video/quicktime",
    uri: dest.uri,
    windowMs: [loop.startTrim, loop.endTrim],
    untrimmed: true,
  };
}

/**
 * Native composite export — custom engine first, manifest staging as the
 * fallback (deliberation 08, stage 5).
 *
 * When the custom LooplayerEngine module is present (dev client / release
 * build), the deterministic manifest is handed to it and the rendered mp4
 * comes back. In Expo Go the engine is absent, so the same manifest is
 * staged to disk alongside the layer copies for the engine to consume
 * later — the same argument set either way.
 */
export async function exportCompositeOnNative(
  loops: Loop[],
  masterDuration: number,
  loopRepeat: ExportLoopRepeat = 1
): Promise<CompositeClip> {
  const repeat = sanitizeLoopRepeat(loopRepeat);
  const totalDurationMs = masterDuration * repeat;
  const ordered = [...loops].sort((a, b) => a.layerIndex - b.layerIndex);
  const manifest = buildCompositionManifest(
    ordered,
    masterDuration,
    (l) => `Layer ${l.layerIndex + 1}`,
    repeat
  );

  // Engine path — only resolvable in a build that bundles the native module.
  try {
    const { renderCompositionNative } = await import("@/modules/looplayer-engine");
    const rendered = await renderCompositionNative(JSON.stringify(manifest));
    if (rendered?.uri) {
      const isAudioOnlyFile = rendered.uri.toLowerCase().endsWith(".m4a");
      return {
        fileName: isAudioOnlyFile
          ? `Looplayer Composition${suffixForRepeat(repeat)}.m4a`
          : `Looplayer Composition${suffixForRepeat(repeat)}.mp4`,
        mimeType: isAudioOnlyFile ? "audio/mp4" : "video/mp4",
        uri: rendered.uri,
        windowMs: [0, totalDurationMs],
        layerCount: ordered.length,
        loopRepeat: repeat,
      };
    }
  } catch {
    /* engine unavailable — stage the manifest below */
  }

  // Staging fallback — copy layers + write the deterministic manifest.
  const clips: ExportedClip[] = [];
  for (const loop of ordered) {
    clips.push(await copyClipOnNative(loop));
  }

  const fs = await import("expo-file-system");
  const { File, Directory, Paths } = fs;
  const exportDir = new Directory(Paths.document, "Looplayer Exports");
  if (!exportDir.exists) exportDir.create({ intermediates: true });

  const manifestFile = new File(exportDir, `Looplayer Composition${suffixForRepeat(repeat)}.json`);
  if (manifestFile.exists) manifestFile.delete();
  manifestFile.write(JSON.stringify(manifest, null, 2));

  return {
    fileName: `Looplayer Composition${suffixForRepeat(repeat)}.json`,
    mimeType: "application/json",
    uri: manifestFile.uri,
    windowMs: [0, totalDurationMs],
    layerCount: ordered.length,
    loopRepeat: repeat,
  };
}

/* ───────────────────────────── public API ────────────────────────────── */

/** Materialize one loop's phrase as a video file. */
export async function exportLoopClip(loop: Loop): Promise<ExportedClip> {
  if (Platform.OS === "web") return trimClipOnWeb(loop);
  return copyClipOnNative(loop);
}

/** Materialize every layer, in layer order, reporting progress per layer. */
export async function exportAllClips(
  loops: Loop[],
  onProgress?: (done: number, total: number) => void
): Promise<ExportedClip[]> {
  const ordered = [...loops].sort((a, b) => a.layerIndex - b.layerIndex);
  const clips: ExportedClip[] = [];
  for (let i = 0; i < ordered.length; i++) {
    onProgress?.(i, ordered.length);
    clips.push(await exportLoopClip(ordered[i]));
    onProgress?.(i + 1, ordered.length);
  }
  return clips;
}

export interface ProjectBundle {
  manifestUri: string;
  clips: ExportedClip[];
}

/**
 * Creates a project manifest and copies all layer stems into the export directory.
 * Returns the URI to the manifest file which can be shared or inspected.
 */
export async function exportProjectBundle(
  loops: Loop[],
  masterDuration: number | null,
  beatsPerLoop: number,
  onProgress?: (done: number, total: number) => void
): Promise<ProjectBundle> {
  const clips = await exportAllClips(loops, onProgress);

  const manifest = {
    app: "Looplayer",
    version: "1.0.0",
    exportedAt: new Date().toISOString(),
    masterDurationMs: masterDuration ?? (loops[0]?.duration || 0),
    beatsPerLoop,
    bpm: masterDuration
      ? Math.round((beatsPerLoop * 60_000) / masterDuration)
      : null,
    layers: loops.map((l) => ({
      id: l.id,
      layerIndex: l.layerIndex,
      durationMs: l.duration,
      startTrimMs: l.startTrim,
      endTrimMs: l.endTrim,
      bracketStartMs: l.bracketStartMs,
      volume: l.volume,
      videoUri: l.videoUri,
    })),
  };

  if (Platform.OS === "web") {
    const blob = new Blob([JSON.stringify(manifest, null, 2)], {
      type: "application/json",
    });
    const manifestUri = URL.createObjectURL(blob);
    return { manifestUri, clips };
  }

  const fs = await import("expo-file-system");
  const { File, Directory, Paths } = fs;
  const exportDir = new Directory(Paths.document, "Looplayer Exports");
  if (!exportDir.exists) exportDir.create({ intermediates: true });

  const manifestFile = new File(exportDir, "looplayer_manifest.json");
  if (manifestFile.exists) manifestFile.delete();
  manifestFile.write(JSON.stringify(manifest, null, 2));

  return {
    manifestUri: manifestFile.uri,
    clips,
  };
}


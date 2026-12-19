import {
  buildWebAudioConstraints,
  buildWebAudioRecorderOptions,
  pickAudioOnlyMimeType,
} from "@/lib/captureProfile";

/** Monotonic ms in the same domain as the loop clock (performance.now). */
function monoNowMs(): number {
  const perf = (globalThis as { performance?: { now?: () => number } }).performance;
  return perf && typeof perf.now === "function" ? perf.now() : Date.now();
}

/**
 * Audio-only web recorder — high-fidelity microphone capture with no camera
 * in the signal path.
 *
 * The video WebRecorder demands a live camera track and muxes audio into a
 * webm video container. This recorder is the audio-only counterpart: it opens
 * the microphone directly at the capture profile's 48 kHz with every
 * speech-DSP stage disabled, and produces a pure audio container
 * (Opus-in-webm, or AAC-in-mp4 on Safari).
 *
 * Removing the camera buys three things the audio branch is after:
 *   - the take is the performance, un-degraded by HEVC audio muxing;
 *   - there is no video artifact to maneuver around when post-editing or
 *     arranging layers;
 *   - capture no longer depends on a warm camera stream, so the first layer
 *     can start the instant the mic is ready.
 *
 * The result shape and lifecycle mirror `WebRecorder` so the recording hook
 * can swap either recorder behind the same contract: `start()` resolves with
 * a `{ uri }`, `stop()` commits, `cancel()`/`dispose()` tear down, and every
 * created object URL is tracked for revocation.
 */

/**
 * Warm microphone stream pool — pre-allocated when the transport enters `armed`
 * so `MediaRecorder.start()` fires in < 3ms at the downbeat instead of stalling
 * 80–350ms on cold `getUserMedia` IPC right across Beat 1.
 */
let warmMicStream: MediaStream | null = null;
let warmMicPending: Promise<MediaStream | null> | null = null;

function hasLiveAudioTrack(stream: MediaStream | null): stream is MediaStream {
  if (!stream) return false;
  const tracks = stream.getAudioTracks();
  return tracks.length > 0 && tracks.every((t) => t.readyState === "live");
}

const BT_HFP_PATTERN = /airpods|bluetooth|hands-free|hfp|headset|buds|beats|bose|wh-1000|wf-1000/i;

/**
 * Prefer a wired / USB / built-in 48 kHz microphone over a Bluetooth HFP
 * headset mic (which forces bidirectional 16 kHz mono SCO mode and adds ~180ms
 * latency). Falls back smoothly to default device if enumeration is restricted.
 */
async function buildPreferredInputConstraints() {
  const base = buildWebAudioConstraints();
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) {
    return base;
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const inputs = devices.filter((d) => d.kind === "audioinput" && d.deviceId);
    if (inputs.length <= 1) return base;
    const defaultInput = inputs.find((d) => d.deviceId === "default") ?? inputs[0];
    if (defaultInput && BT_HFP_PATTERN.test(defaultInput.label || "")) {
      const cleanMic = inputs.find(
        (d) =>
          d.deviceId !== "default" &&
          d.deviceId !== "communications" &&
          !BT_HFP_PATTERN.test(d.label || "")
      );
      if (cleanMic) {
        return {
          ...base,
          audio: {
            ...base.audio,
            deviceId: { ideal: cleanMic.deviceId },
          },
        };
      }
    }
  } catch {
    /* ignore device enumeration failures */
  }
  return base;
}

export async function prewarmAudioInput(): Promise<MediaStream | null> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    return null;
  }
  if (hasLiveAudioTrack(warmMicStream)) return warmMicStream;
  if (warmMicPending) return warmMicPending;
  warmMicPending = buildPreferredInputConstraints()
    .then((constraints) => navigator.mediaDevices.getUserMedia(constraints))
    .then((s) => {
      warmMicStream = s;
      warmMicPending = null;
      return s;
    })
    .catch(() => {
      warmMicPending = null;
      return null;
    });
  return warmMicPending;
}

export async function acquireAudioInputClone(): Promise<MediaStream> {
  const warm = hasLiveAudioTrack(warmMicStream) ? warmMicStream : await prewarmAudioInput();
  if (warm && hasLiveAudioTrack(warm)) {
    // Clone tracks so recorder.cleanup() stopping its tracks never kills the warm hardware feed
    return new MediaStream(warm.getAudioTracks().map((t) => t.clone()));
  }
  return navigator.mediaDevices.getUserMedia(buildWebAudioConstraints());
}

export function releaseWarmAudioInput(): void {
  if (warmMicStream) {
    warmMicStream.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {}
    });
    warmMicStream = null;
  }
  warmMicPending = null;
}

export interface AudioRecordingResult {
  uri: string;
}

export interface AudioRecordingOptions {
  maxDuration?: number;
}

export class AudioOnlyRecorder {
  private mediaRecorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private pendingResolve: ((value: AudioRecordingResult) => void) | null = null;
  private pendingReject: ((reason: Error) => void) | null = null;
  private maxDurationTimer: ReturnType<typeof setTimeout> | null = null;
  private audioStream: MediaStream | null = null;
  private recordedUri: string | null = null;
  private stopRequested = false;
  private levelTimer: ReturnType<typeof setInterval> | null = null;
  private levelCtx: AudioContext | null = null;
  private visibilityListener: (() => void) | null = null;
  private createdUris = new Set<string>();
  /** Single-flight guard — prevents concurrent start() calls. */
  private starting = false;
  /** Live amplitude callback (0..1) — fired ~10x/sec while recording. */
  onLevel: ((level: number) => void) | null = null;
  /** Monotonic instant the encoder actually began capturing, read at the
   *  MediaRecorder `start` event. Recording phase alignment anchors here —
   *  never to the tap that called start() (see lib/clockMatrix.ts). */
  captureStartMs: number | null = null;
  /** start() call → capture start, measured (getUserMedia + encoder
   *  spin-up). Reported so the take can log and compensate. */
  captureSpinUpMs = 0;
  private startCalledMs = 0;
  /** Fired once, at the encoder's real start. */
  onCaptureStart: ((atMs: number) => void) | null = null;

  /** The sample rate the mic was actually opened at (for reporting). */
  get actualSampleRate(): number | null {
    const track = this.audioStream?.getAudioTracks()[0];
    const settings = track?.getSettings?.();
    return settings?.sampleRate ?? null;
  }

  private startLevelProbe(): void {
    const stream = this.audioStream;
    const Ctor =
      (globalThis as any).AudioContext ?? (globalThis as any).webkitAudioContext;
    if (!stream || !Ctor) return;
    try {
      // The mic feeds the ANALYSER only — never the destination — so no
      // slap-back round-trip enters the performer's ears (deliberation 09).
      const ctx: AudioContext = new Ctor();
      this.levelCtx = ctx;
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      if (typeof document !== "undefined") {
        this.visibilityListener = () => {
          if (
            document.visibilityState === "visible" &&
            this.levelCtx &&
            this.levelCtx.state === "suspended"
          ) {
            this.levelCtx.resume().catch(() => {});
          }
        };
        document.addEventListener("visibilitychange", this.visibilityListener);
      }
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      this.levelTimer = setInterval(() => {
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (let i = 0; i < data.length; i++) {
          const v = Math.abs(data[i] - 128) / 128;
          if (v > peak) peak = v;
        }
        this.onLevel?.(Math.min(1, peak * 1.6));
      }, 100);
    } catch {
      /* level probing is optional — recording continues without it */
    }
  }

  private stopLevelProbe(): void {
    if (this.visibilityListener && typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.visibilityListener);
      this.visibilityListener = null;
    }
    if (this.levelTimer) {
      clearInterval(this.levelTimer);
      this.levelTimer = null;
    }
    if (this.levelCtx) {
      this.levelCtx.close().catch(() => {});
      this.levelCtx = null;
    }
  }

  async start(options?: AudioRecordingOptions): Promise<AudioRecordingResult> {
    if (this.starting || this.mediaRecorder?.state === "recording") {
      throw new Error("A recording is already in progress.");
    }
    if (typeof MediaRecorder === "undefined") {
      throw new Error("This browser does not support audio recording.");
    }
    this.starting = true;
    this.stopRequested = false;
    this.captureStartMs = null;
    this.captureSpinUpMs = 0;
    this.startCalledMs = monoNowMs();

    return new Promise<AudioRecordingResult>((resolve, reject) => {
      this.pendingResolve = resolve;
      this.pendingReject = reject;

      (async () => {
        let audioStream: MediaStream | null = null;
        try {
          audioStream = await acquireAudioInputClone();
        } catch {
          this.starting = false;
          reject(
            new Error(
              "Microphone access is required to record audio. Please allow microphone access in your browser settings."
            )
          );
          return;
        }

        // If cancel()/dispose() was called while awaiting getUserMedia, bail.
        if (this.stopRequested) {
          audioStream.getTracks().forEach((t) => t.stop());
          this.starting = false;
          reject(new Error("Recording cancelled."));
          return;
        }

        this.audioStream = audioStream;
        this.startLevelProbe();

        const mimeType = pickAudioOnlyMimeType((t) =>
          MediaRecorder.isTypeSupported(t)
        );
        const recorderOptions = buildWebAudioRecorderOptions(mimeType);
        try {
          this.mediaRecorder = new MediaRecorder(audioStream, recorderOptions);
        } catch {
          this.starting = false;
          this.cleanup();
          reject(
            new Error(
              "This browser rejected the audio recording format. Try Chrome or Firefox."
            )
          );
          return;
        }
        this.chunks = [];

        // Capture-start stamp: the encoder announces the instant it begins
        // producing samples. This — not startCalledMs — is what the take's
        // first sample corresponds to.
        this.mediaRecorder.onstart = () => {
          const at = monoNowMs();
          this.captureStartMs = at;
          this.captureSpinUpMs = at - this.startCalledMs;
          this.onCaptureStart?.(at);
        };

        this.mediaRecorder.ondataavailable = (e) => {
          if (e.data.size > 0) {
            this.chunks.push(e.data);
          }
        };

        this.mediaRecorder.onstop = () => {
          const uri = URL.createObjectURL(
            new Blob(this.chunks, { type: mimeType.split(";")[0] })
          );
          this.createdUris.add(uri);
          const settledResolve = this.pendingResolve;
          this.pendingResolve = null;
          this.starting = false;
          this.cleanup();
          if (settledResolve) {
            this.recordedUri = uri;
            settledResolve({ uri });
          } else {
            this.revokeUri(uri);
          }
        };

        this.mediaRecorder.onerror = () => {
          const settledReject = this.pendingReject;
          this.starting = false;
          this.cleanup();
          settledReject?.(
            new Error("Audio recorder encountered an error during recording.")
          );
        };

        try {
          this.mediaRecorder.start(1000);
        } catch (e) {
          const settledReject = this.pendingReject;
          this.starting = false;
          this.cleanup();
          settledReject?.(
            new Error(
              `Audio recorder failed to start: ${
                e instanceof Error ? e.message : String(e)
              }`
            )
          );
          return;
        }

        if (this.stopRequested) {
          this.mediaRecorder.stop();
        }

        if (options?.maxDuration) {
          this.maxDurationTimer = setTimeout(() => {
            if (this.mediaRecorder?.state === "recording") {
              this.mediaRecorder.stop();
            }
          }, options.maxDuration * 1000);
        }
      })();
    });
  }

  stop(): void {
    this.stopRequested = true;
    if (this.mediaRecorder?.state === "recording") {
      this.mediaRecorder.stop();
    }
  }

  /** Abort an in-flight recording without producing a clip. */
  cancel(): void {
    this.stopRequested = true;
    if (this.mediaRecorder?.state === "recording") {
      this.mediaRecorder.stop();
    }
    const settledReject = this.pendingReject;
    this.pendingResolve = null;
    this.pendingReject = null;
    this.starting = false;
    settledReject?.(new Error("Recording cancelled."));
  }

  /** Release the mic; reject a pending start. */
  dispose(): void {
    const settledReject = this.pendingReject;
    this.pendingResolve = null;
    this.pendingReject = null;
    this.starting = false;
    this.cleanup();
    settledReject?.(new Error("Recording stopped."));
  }

  revokeUri(uri: string): void {
    if (this.createdUris.has(uri)) {
      try {
        URL.revokeObjectURL(uri);
      } catch {
        /* already revoked */
      }
      this.createdUris.delete(uri);
      if (this.recordedUri === uri) {
        this.recordedUri = null;
      }
    }
  }

  revokeLastUri(): void {
    if (this.recordedUri) {
      this.revokeUri(this.recordedUri);
    }
  }

  revokeAllUris(): void {
    for (const u of this.createdUris) {
      try {
        URL.revokeObjectURL(u);
      } catch {
        /* already revoked */
      }
    }
    this.createdUris.clear();
    this.recordedUri = null;
  }

  private cleanup(): void {
    this.stopLevelProbe();
    if (this.maxDurationTimer) {
      clearTimeout(this.maxDurationTimer);
      this.maxDurationTimer = null;
    }
    if (this.audioStream) {
      this.audioStream.getTracks().forEach((t) => t.stop());
      this.audioStream = null;
    }
    this.mediaRecorder = null;
    this.chunks = [];
    this.pendingResolve = null;
    this.pendingReject = null;
  }
}

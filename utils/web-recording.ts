import { acquireAudioInputClone } from "@/utils/audio-recording";

export function getSupportedMimeType(): string {
  const candidates = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
    "video/mp4",
  ];
  for (const type of candidates) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return "video/webm";
}

/**
 * Composition export prefers a real mp4 when the browser muxes it
 * (safari + modern chrome) so the final video version lands as .mp4;
 * otherwise falls back to the reliable webm order above.
 */
export function getPreferredVideoMimeType(): string {
  if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported("video/mp4")) {
    return "video/mp4";
  }
  return getSupportedMimeType();
}

export interface WebRecordingOptions {
  maxDuration?: number;
}

export interface WebRecordingResult {
  uri: string;
}

/**
 * Measure a blob URL's true media duration (ms) via a hidden video element.
 * MediaRecorder output is frequently shorter than the stopwatch elapsed time
 * (start latency, chunk boundaries) — the envelope must be anchored to the
 * media truth, not the wall clock. Resolves null when the probe fails or the
 * metadata is unavailable, letting callers fall back to elapsed time.
 */
export function measureMediaDuration(uri: string, timeoutMs = 2500): Promise<number | null> {
  if (typeof document === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: number | null) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    const timer = setTimeout(() => finish(null), timeoutMs);
    const onMeta = () => {
      const d = video.duration;
      finish(Number.isFinite(d) && d > 0 ? d * 1000 : null);
    };
    const onError = () => finish(null);
    const cleanup = () => {
      clearTimeout(timer);
      video.removeEventListener("loadedmetadata", onMeta);
      video.removeEventListener("error", onError);
      video.removeAttribute("src");
      try {
        video.load();
      } catch {
        /* element already detached */
      }
    };
    video.addEventListener("loadedmetadata", onMeta);
    video.addEventListener("error", onError);
    video.src = uri;
  });
}

export class WebRecorder {
  private mediaRecorder: MediaRecorder | null = null;
  private videoClones: MediaStreamTrack[] = [];
  private chunks: Blob[] = [];
  private pendingResolve: ((value: WebRecordingResult) => void) | null = null;
  private pendingReject: ((reason: Error) => void) | null = null;
  private maxDurationTimer: ReturnType<typeof setTimeout> | null = null;
  private audioStream: MediaStream | null = null;
  private recordedUri: string | null = null;
  private stopRequested = false;
  private levelTimer: ReturnType<typeof setInterval> | null = null;
  private levelCtx: AudioContext | null = null;
  private visibilityListener: (() => void) | null = null;
  private createdUris = new Set<string>();
  /** Single-flight guard — prevents concurrent start() calls. (G19) */
  private starting = false;
  /** Live amplitude callback (0..1) — fired ~10x/sec while recording. */
  onLevel: ((level: number) => void) | null = null;
  /** Monotonic instant the encoder actually began capturing (MediaRecorder
   *  `start` event) — the take's phase-alignment anchor. */
  captureStartMs: number | null = null;
  /** start() call → capture start, measured. */
  captureSpinUpMs = 0;
  private startCalledMs = 0;
  onCaptureStart: ((atMs: number) => void) | null = null;

  private startLevelProbe(): void {
    const stream = this.audioStream;
    const Ctor =
      (globalThis as any).AudioContext ?? (globalThis as any).webkitAudioContext;
    if (!stream || !Ctor) return;
    try {
      // Monitoring decision (deliberation 09): the mic feeds the ANALYSER
      // only — the graph destination is never connected, so no slap-back
      // round-trip enters the performer's ears. Web performers rely on
      // os/browser monitoring; native uses os-level pass-through.
      const ctx: AudioContext = new Ctor();
      this.levelCtx = ctx;
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      if (typeof document !== "undefined") {
        this.visibilityListener = () => {
          if (document.visibilityState === "visible" && this.levelCtx && this.levelCtx.state === "suspended") {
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

  async start(
    videoElement: HTMLVideoElement,
    options?: WebRecordingOptions,
  ): Promise<WebRecordingResult> {
    // Single-flight guard — return the in-flight promise on rapid double-tap. (G19)
    if (this.starting || this.mediaRecorder?.state === "recording") {
      throw new Error("A recording is already in progress.");
    }
    this.starting = true;
    this.stopRequested = false;
    this.captureStartMs = null;
    this.captureSpinUpMs = 0;
    this.startCalledMs =
      typeof performance !== "undefined" && typeof performance.now === "function"
        ? performance.now()
        : Date.now();

    const videoStream = videoElement.srcObject as MediaStream | null;
    if (!videoStream || videoStream.getVideoTracks().length === 0) {
      this.starting = false;
      throw new Error("No camera stream available. Ensure camera permissions are granted and the camera preview is active.");
    }

    // Set up the promise BEFORE getUserMedia so cancel()/dispose() during the
    // await window properly reject the caller. (G34 race fix.)
    return new Promise<WebRecordingResult>((resolve, reject) => {
      this.pendingResolve = resolve;
      this.pendingReject = reject;

      (async () => {
        let audioStream: MediaStream | null = null;
        try {
          audioStream = await acquireAudioInputClone();
        } catch {
          this.starting = false;
          reject(new Error("Microphone access is required to record audio. Please allow microphone access in your browser settings."));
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
        this.videoClones = videoStream.getVideoTracks().map((t) => t.clone());
        const combinedStream = new MediaStream([
          ...this.videoClones,
          ...audioStream.getAudioTracks(),
        ]);

        const mimeType = getSupportedMimeType();
        this.mediaRecorder = new MediaRecorder(combinedStream, {
          mimeType,
          videoBitsPerSecond: 8_000_000,
        });
        this.chunks = [];

        this.mediaRecorder.onstart = () => {
          const at =
            typeof performance !== "undefined" && typeof performance.now === "function"
              ? performance.now()
              : Date.now();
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
          const uri = URL.createObjectURL(new Blob(this.chunks, { type: mimeType }));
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
          settledReject?.(new Error("MediaRecorder encountered an error during recording."));
        };

        try {
          this.mediaRecorder.start(1000);
        } catch (e) {
          const settledReject = this.pendingReject;
          this.starting = false;
          this.cleanup();
          settledReject?.(
            new Error(`MediaRecorder failed to start: ${e instanceof Error ? e.message : String(e)}`)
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
    // If we're still in the getUserMedia window, the start() promise will
    // see stopRequested and reject itself.
    const settledReject = this.pendingReject;
    this.pendingResolve = null;
    this.pendingReject = null;
    this.starting = false;
    settledReject?.(new Error("Recording cancelled."));
  }

  /** Release the mic and any cloned camera tracks; reject a pending start. */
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
      } catch {}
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
      } catch {}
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
    if (this.videoClones.length > 0) {
      this.videoClones.forEach((t) => t.stop());
      this.videoClones = [];
    }
    this.mediaRecorder = null;
    this.chunks = [];
    this.pendingResolve = null;
    this.pendingReject = null;
  }
}

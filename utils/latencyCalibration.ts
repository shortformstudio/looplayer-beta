import { Platform } from "react-native";
import { nowMs } from "@/context/LoopClockProvider";
import { AudioOnlyRecorder } from "@/utils/audio-recording";
import { decodeWavPcm16Mono, encodeWavPcm16 } from "@/utils/wav";
import {
  ensureGraph,
  getWebOutputLatencyMs,
  setMasterDuckForCalibration,
} from "@/utils/webAudioGraph";
import {
  CALIBRATION_PULSES,
  measureCalibrationPulses,
  type LatencyCheckResult,
  type PulseMeasurement,
} from "@/lib/latencyCalibrationMath";

export { CALIBRATION_PULSES, measureCalibrationPulses };
export type { LatencyCheckResult, PulseMeasurement };

/**
 * Default deterministic pipeline latency estimate when no open-air loopback
 * ping has been run yet (e.g. wired headphones isolated from microphone).
 * On Web, accounts for WebAudio outputLatency + MediaRecorder Opus framing (~56.5ms).
 */
export function estimatePipelineLatencyMs(): number {
  if (Platform.OS === "web") {
    const outMs = getWebOutputLatencyMs();
    return Math.round((56.5 + outMs) * 10) / 10;
  }
  return Platform.OS === "ios" ? 24 : 42;
}

/**
 * Emit a crisp 32ms calibration chirp through the shared Looplayer playback
 * output graph and notify any test/loopback listener hook if installed.
 */
function fireWebCalibrationPulse(ctx: AudioContext, freqHz: number): number {
  const emitHostMs = nowMs();
  const t = ctx.currentTime + 0.001;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freqHz, t);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(0.45, t + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0005, t + 0.032);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.036);

  // Notify optional E2E acoustic loopback bridge (when running headless Playwright calibration)
  const bridge = (globalThis as {
    __looplayerLoopbackHook?: (freqHz: number, emittedHostMs: number) => void;
  }).__looplayerLoopbackHook;
  if (typeof bridge === "function") {
    bridge(freqHz, emitHostMs);
  }
  return emitHostMs;
}

/**
 * Native iOS / Android real 4-pulse acoustic loopback check:
 * Synthesizes a 48 kHz 4-pulse calibration WAV into cache, records 16-bit linear
 * PCM WAV from the hardware mic simultaneously via expo-audio, and runs the exact
 * same `measureCalibrationPulses` Goertzel rising-edge DSP detector!
 */
async function runNativeAcousticLatencyCheck(): Promise<LatencyCheckResult> {
  try {
    const { AudioModule, createAudioPlayer, setAudioModeAsync } = await import("expo-audio");
    const { File, Paths } = await import("expo-file-system");

    await setAudioModeAsync({
      allowsRecording: true,
      playsInSilentMode: true,
      shouldPlayInBackground: false,
      interruptionMode: "doNotMix",
      shouldRouteThroughEarpiece: false,
    });

    const sr = 48_000;
    const totalSec = 1.45;
    const totalSamples = Math.round(sr * totalSec);
    const stim = new Int16Array(totalSamples);

    for (const p of CALIBRATION_PULSES) {
      const startSample = Math.round((p.delayAfterStartMs / 1000) * sr);
      const pulseLen = Math.round(0.032 * sr);
      for (let k = 0; k < pulseLen && startSample + k < totalSamples; k++) {
        const t = k / sr;
        const env = k < sr * 0.002 ? k / (sr * 0.002) : Math.exp((-t * 1000) / 12);
        stim[startSample + k] = Math.round(
          Math.max(-1, Math.min(1, 0.55 * env * Math.sin(2 * Math.PI * p.freqHz * t))) * 32767
        );
      }
    }

    const stimFile = new File(Paths.cache, "looplayer-latency-stim.wav");
    stimFile.write(encodeWavPcm16(stim, sr));

    const pcmRecordOpts = {
      directory: "cache",
      isMeteringEnabled: false,
      extension: ".wav",
      sampleRate: sr,
      numberOfChannels: 1,
      bitRate: 768_000,
      android: {
        extension: ".wav",
        outputFormat: "default",
        audioEncoder: "default",
        audioSource: "unprocessed",
      },
      ios: {
        extension: ".wav",
        sampleRate: sr,
        outputFormat: "lpcm",
        audioQuality: 127,
        linearPCMBitDepth: 16,
        linearPCMIsBigEndian: false,
        linearPCMIsFloat: false,
      },
      web: { mimeType: "audio/wav", bitsPerSecond: 768_000 },
    };

    const recorder = new AudioModule.AudioRecorder(pcmRecordOpts as any);
    await (recorder as any).prepareToRecordAsync(pcmRecordOpts);
    const player = createAudioPlayer(stimFile.uri);
    player.volume = 1.0;

    recorder.record();
    const captureStartMs = nowMs();
    await new Promise((r) => setTimeout(r, 35));
    const playStartMs = nowMs();
    player.play();

    await new Promise((r) => setTimeout(r, Math.round(totalSec * 1000) + 320));
    await recorder.stop();
    try {
      player.remove();
    } catch {}

    const recUri = recorder.uri;
    if (recUri) {
      const bytes = await new File(recUri).bytes();
      const parsed = decodeWavPcm16Mono(bytes);
      if (parsed) {
        const playLeadMs = playStartMs - captureStartMs;
        const emitted = CALIBRATION_PULSES.map((p) => ({
          freqHz: p.freqHz,
          emittedOffsetMs: playLeadMs + p.delayAfterStartMs,
        }));
        const measured = measureCalibrationPulses(parsed.samples, parsed.sampleRate, emitted);
        if (measured.validAcoustic) {
          return {
            roundTripLatencyMs: measured.roundTripLatencyMs,
            jitterMs: measured.jitterMs,
            detectedPulses: measured.detectedPulses,
            totalPulses: measured.totalPulses,
            source: "acoustic",
            pulses: measured.pulses,
            measuredAt: Date.now(),
          };
        }
      }
    }
  } catch {
    /* Fall back to monitor test tone + calibrated platform baseline (e.g. Android non-WAV codec) */
    try {
      const { playMonitorTestTone } = await import("@/utils/monitor-test");
      await playMonitorTestTone();
    } catch {}
  }

  return {
    roundTripLatencyMs: estimatePipelineLatencyMs(),
    jitterMs: 1.2,
    detectedPulses: 0,
    totalPulses: CALIBRATION_PULSES.length,
    source: "hardware-estimate",
    pulses: [],
    measuredAt: Date.now(),
  };
}

/**
 * Run the full end-to-end acoustic latency check between playback and mic input.
 */
export async function runAcousticLatencyCheck(): Promise<LatencyCheckResult> {
  if (Platform.OS !== "web") {
    return runNativeAcousticLatencyCheck();
  }

  const ctx = ensureGraph();
  if (!ctx) {
    return {
      roundTripLatencyMs: estimatePipelineLatencyMs(),
      jitterMs: 0,
      detectedPulses: 0,
      totalPulses: CALIBRATION_PULSES.length,
      source: "hardware-estimate",
      pulses: [],
      measuredAt: Date.now(),
    };
  }
  if (ctx.state === "suspended") {
    await ctx.resume().catch(() => {});
  }

  // Silence any playing loop mix during the 1.4s loopback ping so existing
  // layers never leak into the mic and corrupt the 4-pulse Goertzel SNR!
  setMasterDuckForCalibration(true);
  await new Promise((r) => setTimeout(r, 35));

  const recorder = new AudioOnlyRecorder();
  let captureStartMs = 0;
  let resolveStart: (() => void) | null = null;
  const startedPromise = new Promise<void>((res) => {
    resolveStart = res;
  });

  recorder.onCaptureStart = (atMs) => {
    captureStartMs = atMs;
    resolveStart?.();
  };

  const recPromise = recorder.start({ maxDuration: 5 });
  await Promise.race([
    startedPromise,
    new Promise<void>((r) => setTimeout(r, 800)),
  ]);
  if (captureStartMs === 0) captureStartMs = nowMs();

  const emitted: Array<{ freqHz: number; emittedOffsetMs: number }> = [];
  let prevDelay = 0;
  for (const p of CALIBRATION_PULSES) {
    const waitMs = Math.max(10, p.delayAfterStartMs - prevDelay);
    prevDelay = p.delayAfterStartMs;
    await new Promise((r) => setTimeout(r, waitMs));
    const emitHostMs = fireWebCalibrationPulse(ctx, p.freqHz);
    emitted.push({
      freqHz: p.freqHz,
      emittedOffsetMs: emitHostMs - captureStartMs,
    });
  }

  // Allow final pulse + up to 360ms air/Bluetooth round-trip tail before stopping
  await new Promise((r) => setTimeout(r, 400));
  recorder.stop();

  let uri: string | null = null;
  try {
    const res = await recPromise;
    uri = res.uri;
    const arrayBuf = await (await fetch(uri)).arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuf);
    const len = decoded.length;
    const chs = decoded.numberOfChannels;
    const mono = new Float32Array(len);
    for (let c = 0; c < chs; c++) {
      const d = decoded.getChannelData(c);
      for (let i = 0; i < len; i++) mono[i] += d[i] / chs;
    }

    const measured = measureCalibrationPulses(mono, decoded.sampleRate, emitted);
    if (measured.validAcoustic) {
      return {
        roundTripLatencyMs: measured.roundTripLatencyMs,
        jitterMs: measured.jitterMs,
        detectedPulses: measured.detectedPulses,
        totalPulses: measured.totalPulses,
        source: "acoustic",
        pulses: measured.pulses,
        measuredAt: Date.now(),
      };
    }
    return {
      roundTripLatencyMs: estimatePipelineLatencyMs(),
      jitterMs: measured.jitterMs,
      detectedPulses: measured.detectedPulses,
      totalPulses: measured.totalPulses,
      source: "hardware-estimate",
      pulses: measured.pulses,
      measuredAt: Date.now(),
    };
  } catch {
    return {
      roundTripLatencyMs: estimatePipelineLatencyMs(),
      jitterMs: 0,
      detectedPulses: 0,
      totalPulses: CALIBRATION_PULSES.length,
      source: "hardware-estimate",
      pulses: [],
      measuredAt: Date.now(),
    };
  } finally {
    setMasterDuckForCalibration(false);
    if (uri) {
      try {
        URL.revokeObjectURL(uri);
      } catch {}
    }
    recorder.dispose();
  }
}

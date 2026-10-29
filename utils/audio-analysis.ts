/**
 * Audio analysis for the waveform display.
 *
 * On web: decodes the recording via the Web Audio API and derives a real
 * PEAK envelope → 80-point waveform (true transients — RMS averaging hides
 * fast peaks behind blocky low-energy bars, so each bucket carries its
 * absolute max; deliberation 07, candidate 1).
 *
 * Deliberation 10 — pure human truth: BPM detection is DROPPED. Automated
 * beat tracking suffers documented octave (double/half-time) and phase
 * errors; the loop boundaries are the performer's punch-in/out, phase-true
 * through the monotonic clock (01) and post-trim (04). No algorithmic
 * guess touches the state machine. bpm stays null for api stability —
 * reintroduction, if ever, is a non-destructive visual guide only.
 *
 * On native: the recording is an HEVC/MP4 file and Expo Go has no PCM
 * decoder in reach, so we fall back to a deterministic (stable) synthetic
 * waveform.
 *
 * The function never throws — any failure degrades to the synthetic fallback.
 */

export interface AudioAnalysis {
  /** 80 normalized amplitude points, 0..1 — real peak envelope on web */
  waveformData: number[];
  /** Always null — detection removed (deliberation 10) */
  bpm: null;
  /** Always empty — detection removed (deliberation 10) */
  beatTimesMs: number[];
}

const WAVE_POINTS = 80;
const WINDOW = 1024; // samples per analysis window (~21ms @ 48k)
const HOP = 512;     // overlap → ~93 windows/sec @ 48k

/** Deterministic pseudo-random waveform (native fallback). */
export function syntheticWaveform(seed: string, count = WAVE_POINTS): number[] {
  let s = seed.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0);
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  const data: number[] = [];
  for (let i = 0; i < count; i++) {
    const sine1 = Math.abs(Math.sin(i * 0.25 + s * 0.05));
    const sine2 = Math.abs(Math.sin(i * 0.08 + s * 0.02));
    const noise = rand();
    data.push(Math.max(0.05, Math.min(1.0, sine1 * 0.35 + sine2 * 0.3 + noise * 0.35)));
  }
  return data;
}

export async function analyzeAudio(uri: string): Promise<AudioAnalysis> {
  const AudioContextCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextCtor) {
    return { waveformData: syntheticWaveform(uri), bpm: null, beatTimesMs: [] };
  }

  try {
    const buffer = await fetch(uri).then((r) => r.arrayBuffer());
    const ctx = new AudioContextCtor();
    try {
      // Safari ≤ 14 exposes only the callback form of decodeAudioData
      const audio = await new Promise<AudioBuffer>((resolve, reject) => {
        const decoded = ctx.decodeAudioData(buffer, resolve, reject);
        if (decoded && typeof decoded.then === "function") {
          (decoded as unknown as Promise<AudioBuffer>).then(resolve, reject);
        }
      });
      const envelope = await computeEnvelope(audio);
      const waveformData = downsample(envelope, WAVE_POINTS);
      return { waveformData, bpm: null, beatTimesMs: [] };
    } finally {
      ctx.close().catch(() => {});
    }
  } catch {
    return { waveformData: syntheticWaveform(uri), bpm: null, beatTimesMs: [] };
  }
}

async function computeEnvelope(audio: AudioBuffer): Promise<Float64Array> {
  const sr = audio.sampleRate;
  const len = audio.length;
  const channels = audio.numberOfChannels;
  const windows = Math.max(1, Math.floor((len - WINDOW) / HOP) + 1);

  const mono = new Float32Array(len);
  for (let c = 0; c < channels; c++) {
    const data = audio.getChannelData(c);
    for (let i = 0; i < len; i++) mono[i] += data[i];
  }
  if (channels > 1) {
    for (let i = 0; i < len; i++) mono[i] /= channels;
  }

  const env = new Float64Array(windows);
  for (let w = 0; w < windows; w++) {
    const off = w * HOP;
    // Absolute peak per window — snare hits stay visible (deliberation 07).
    let peak = 0;
    for (let i = 0; i < WINDOW; i++) {
      const v = Math.abs(mono[off + i]);
      if (v > peak) peak = v;
    }
    env[w] = peak;
    // Yield to the event loop every 512 windows — a 30s take holds
    // ~2.8k windows (~100-300ms of peak math); chunking keeps taps alive.
    if (w % 512 === 511) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  let max = 0;
  for (let i = 0; i < windows; i++) if (env[i] > max) max = env[i];
  if (max > 0) for (let i = 0; i < windows; i++) env[i] /= max;

  return env;
}

function downsample(data: Float64Array, count: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const start = Math.floor((i / count) * data.length);
    const end = Math.max(start + 1, Math.floor(((i + 1) / count) * data.length));
    // Bucket MAX, not mean — transients must survive decimation.
    let peak = 0;
    for (let j = start; j < end; j++) {
      if (data[j] > peak) peak = data[j];
    }
    out.push(Math.max(0.05, Math.min(1, peak)));
  }
  return out;
}

/**
 * Click track (deliberation 14, candidate 1) — web lookahead scheduling.
 *
 * Beat clicks are synthesized oscillators scheduled on the audio clock with
 * a 120ms lookahead, re-checked every 25ms (the toolknit pattern) — the
 * click locks to the shared graph's currentTime and never drifts against
 * the loops. Routing is monitor-only: the click connects straight to
 * ctx.destination, bypassing the layer master bus, so it can never leak
 * into the composite export (deliberation 05 pipeline).
 *
 * Native path: pre-generated wav scheduled against the monotonic master
 * (bridge jitter accepted — the falsifying evidence watches it).
 */
import { Platform } from "react-native";
import { ensureGraph } from "@/utils/webAudioGraph";
import { encodeWavPcm16 } from "@/utils/wav";
import { beatMs as beatUnit } from "@/lib/loopModel";

export interface ClickConfig {
  masterDuration: number;
  beatsPerLoop: number;
}

let timer: ReturnType<typeof setInterval> | null = null;
let nextBeatTime = 0; // audio-clock seconds
let beatIdx = 0;
let cfg: ClickConfig | null = null;

/** Start the web click scheduler aligned to the monotonic master phase. */
export function startClickTrack(config: ClickConfig, getPlaybackPosition: () => number | null): void {
  if (Platform.OS !== "web") return;
  const ctx = ensureGraph();
  if (!ctx) return;
  stopClickTrack();
  cfg = config;
  beatIdx = 0;
  const beatMs = beatUnit(config.masterDuration, config.beatsPerLoop);
  const pos = getPlaybackPosition() ?? 0;
  const remain = beatMs - (pos % beatMs);
  nextBeatTime = ctx.currentTime + remain / 1000;
  scheduleClicks();
  timer = setInterval(scheduleClicks, 25);
}

function scheduleClicks(): void {
  const ctx = ensureGraph();
  if (!ctx || !cfg) return;
  const beatMs = beatUnit(cfg.masterDuration, cfg.beatsPerLoop);
  while (nextBeatTime < ctx.currentTime + 0.12) {
    const accent = beatIdx % cfg.beatsPerLoop === 0;
    click(ctx, nextBeatTime, accent);
    nextBeatTime += beatMs / 1000;
    beatIdx += 1;
  }
}

function click(ctx: AudioContext, when: number, accent: boolean): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "square";
  osc.frequency.value = accent ? 1180 : 880;
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(0.5, when + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.045);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(when);
  osc.stop(when + 0.06);
}

export function stopClickTrack(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  cfg = null;
}

/* ── native: pre-generated click wav, monotonic-scheduled ─────────────── */

let clickUriPromise: Promise<string | null> | null = null;
let nativeScheduledRef: { beat: number; timer: ReturnType<typeof setTimeout> | null } = {
  beat: -1,
  timer: null,
};

/** A 50ms 1kHz click, 16-bit mono 48k — generated once, cached on disk. */
async function ensureNativeClickUri(): Promise<string | null> {
  if (!clickUriPromise) {
    clickUriPromise = (async () => {
      try {
        const sampleRate = 48000;
        const n = 2400;
        const samples = new Int16Array(n);
        for (let i = 0; i < n; i++) {
          const env = Math.exp(-i / (n * 0.22));
          samples[i] = Math.round(Math.sin((2 * Math.PI * 1000 * i) / sampleRate) * env * 12000);
        }
        const wav = encodeWavPcm16(samples, sampleRate);
        const fs = await import("expo-file-system");
        const { File, Paths } = fs;
        const file = new File(Paths.cache, "looplayer-click.wav");
        file.write(wav);
        return file.uri;
      } catch {
        return null;
      }
    })();
  }
  return clickUriPromise;
}

/**
 * Native click fire: called from the metronome hook with the remaining ms
 * to the next beat. Bridge jitter lives inside this timeout — the
 * falsifying evidence (>30ms consistently) abandons native clicks.
 *
 * Module-singleton player: one native player for the app's life instead of
 * one per beat (a ten-minute session at 120bpm orphaned ~1,200 players).
 * Released when the click deactivates; lazily recreated on demand.
 */
let clickPlayer: {
  seekTo: (ms: number) => void;
  play: () => void;
  release: () => void;
} | null = null;

export function fireNativeClick(remainingMs: number): void {
  if (Platform.OS === "web") return;
  if (nativeScheduledRef.timer) clearTimeout(nativeScheduledRef.timer);
  nativeScheduledRef.timer = setTimeout(() => {
    void (async () => {
      const uri = await ensureNativeClickUri();
      if (!uri) return;
      try {
        const expoAudio = await import("expo-audio");
        if (!clickPlayer) {
          clickPlayer = expoAudio.createAudioPlayer({ uri });
        }
        try {
          clickPlayer.seekTo(0);
          clickPlayer.play();
        } catch {
          // Stale handle — release once and rebuild below the bound.
          try {
            clickPlayer.release();
          } catch {}
          clickPlayer = expoAudio.createAudioPlayer({ uri });
          clickPlayer.play();
        }
      } catch {
        /* click failed silently — visual count-in still runs */
      }
    })();
  }, Math.max(0, remainingMs - 8));
}

export function stopNativeClick(): void {
  if (nativeScheduledRef.timer) {
    clearTimeout(nativeScheduledRef.timer);
    nativeScheduledRef.timer = null;
  }
  if (clickPlayer) {
    try {
      clickPlayer.release();
    } catch {}
    clickPlayer = null;
  }
}

/** Remaining ms to the next beat boundary from a master position. */
export function beatRemainingMs(pos: number, masterDuration: number, beatsPerLoop: number): number {
  const beatMs = beatUnit(masterDuration, beatsPerLoop);
  const rem = beatMs - (pos % beatMs);
  return rem >= beatMs ? 0 : rem;
}

/**
 * Monitor route verification — a short sine test tone played through the
 * active audio session (the same one used while recording). The user
 * confirms where they heard it: headphones, bluetooth, speaker…
 *
 * Native: generates a 16-bit PCM WAV in JS, writes it to the cache, plays
 * it through expo-av. Web: Web Audio oscillator. No assets, no deps.
 */
import { Platform } from "react-native";
import { createAudioPlayer } from "expo-audio";
import { File, Paths } from "expo-file-system";
import { encodeWavPcm16 } from "@/utils/wav";

const SAMPLE_RATE = 44100;
const TONE_SECONDS = 0.9;
const FREQ = 440;

function buildToneSamples(): Int16Array {
  const n = Math.floor(SAMPLE_RATE * TONE_SECONDS);
  const samples = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const attack = Math.min(1, i / (SAMPLE_RATE * 0.02));
    const release = Math.min(1, (n - i) / (SAMPLE_RATE * 0.08));
    samples[i] = Math.round(
      Math.sin((2 * Math.PI * FREQ * i) / SAMPLE_RATE) * 0.6 * attack * release * 32767
    );
  }
  return samples;
}

async function playToneNative(): Promise<void> {
  const wav = encodeWavPcm16(buildToneSamples(), SAMPLE_RATE);
  const file = new File(Paths.cache, "looplayer-monitor-test.wav");
  file.write(wav);
  const player = createAudioPlayer(file.uri);
  player.volume = 1.0;
  player.play();
  setTimeout(() => {
    try {
      player.remove();
    } catch {}
  }, Math.round((TONE_SECONDS + 0.5) * 1000));
}

async function playToneWeb(): Promise<void> {
  const Ctor =
    (globalThis as any).AudioContext ?? (globalThis as any).webkitAudioContext;
  if (!Ctor) return;
  const ctx: AudioContext = new Ctor();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = FREQ;
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(0.6, ctx.currentTime + 0.02);
  gain.gain.linearRampToValueAtTime(0, ctx.currentTime + TONE_SECONDS);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + TONE_SECONDS + 0.05);
  setTimeout(() => ctx.close().catch(() => {}), 1500);
}

/** Play the verification tone through the live monitor session. */
export function playMonitorTestTone(): Promise<void> {
  if (Platform.OS === "web") return playToneWeb();
  return playToneNative();
}

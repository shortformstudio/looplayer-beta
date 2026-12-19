import React, { useEffect, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { BLUE, METAL, ROT, SLATE } from "@/constants/colors";
import { font } from "@/constants/typography";
import { prewarmAudioInput } from "@/utils/audio-recording";

const SEGMENTS = 12;

export interface InputLevelMeterProps {
  /** Active whenever studio stage is visible */
  active: boolean;
}

/**
 * Live 12-segment Moonpond Blue-Glow microphone RMS/peak level meter.
 * Connects strictly to an AnalyserNode (NEVER ctx.destination, so zero slapback)
 * using the shared pre-warmed 48 kHz input stream, giving the performer instant
 * visual proof of signal presence and clipping headroom before hitting Record!
 */
export default function InputLevelMeter({ active }: InputLevelMeterProps) {
  const [rmsNorm, setRmsNorm] = useState(0);
  const [clipHold, setClipHold] = useState(false);

  useEffect(() => {
    if (!active || Platform.OS !== "web") {
      setRmsNorm(0);
      setClipHold(false);
      return;
    }

    let cancelled = false;
    let meterCtx: AudioContext | null = null;
    let cloneStream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let clipUntil = 0;

    (async () => {
      const Ctor =
        (globalThis as any).AudioContext ?? (globalThis as any).webkitAudioContext;
      if (!Ctor) return;
      const warm = await prewarmAudioInput();
      if (cancelled || !warm) return;
      const tracks = warm.getAudioTracks();
      if (tracks.length === 0) return;

      try {
        cloneStream = new MediaStream([tracks[0].clone()]);
        const ctx: AudioContext = new Ctor({ latencyHint: "interactive" });
        meterCtx = ctx;
        if (ctx.state === "suspended") {
          await ctx.resume().catch(() => {});
        }
        const src = ctx.createMediaStreamSource(cloneStream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        src.connect(analyser);
        const buf = new Float32Array(analyser.fftSize);

        timer = setInterval(() => {
          if (cancelled) return;
          analyser.getFloatTimeDomainData(buf);
          let sumSq = 0;
          let peak = 0;
          for (let i = 0; i < buf.length; i++) {
            const v = Math.abs(buf[i]);
            sumSq += v * v;
            if (v > peak) peak = v;
          }
          const rms = Math.sqrt(sumSq / buf.length);
          // Convert RMS/peak to perceptual dBFS scale [-54 dB .. 0 dB] -> [0 .. 1]
          const level = Math.max(rms * 1.4, peak * 0.85);
          const db = level > 1e-5 ? 20 * Math.log10(level) : -60;
          const norm = Math.max(0, Math.min(1, (db + 54) / 54));
          setRmsNorm(norm);
          const now = Date.now();
          if (peak >= 0.94) {
            clipUntil = now + 1200;
            setClipHold(true);
          } else if (now > clipUntil) {
            setClipHold(false);
          }
        }, 65);
      } catch {
        /* ignore meter init errors */
      }
    })();

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      cloneStream?.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      meterCtx?.close().catch(() => {});
    };
  }, [active]);

  if (Platform.OS !== "web") return null;

  const litCount = Math.round(rmsNorm * SEGMENTS);

  return (
    <View testID="input-level-meter" style={styles.wrap}>
      <Text style={[styles.label, { fontFamily: font.mono, color: clipHold ? ROT[5] : SLATE }]}>
        {clipHold ? "clip" : "mic"}
      </Text>
      <View style={styles.barRow}>
        {Array.from({ length: SEGMENTS }, (_, i) => {
          const lit = i < litCount;
          const segColor =
            i >= SEGMENTS - 2 ? ROT[5] : i >= SEGMENTS - 4 ? ROT[3] : i >= 4 ? BLUE : ROT[0];
          return (
            <View
              key={i}
              style={[
                styles.seg,
                {
                  backgroundColor: lit ? segColor : METAL.metal1,
                  opacity: lit ? 0.95 : 0.45,
                },
              ]}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: METAL.border,
    backgroundColor: METAL.coreBg,
  },
  label: {
    fontSize: 8.5,
    letterSpacing: 1.1,
    width: 24,
  },
  barRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2.5,
  },
  seg: {
    width: 4.5,
    height: 9,
    borderRadius: 1.5,
  },
});

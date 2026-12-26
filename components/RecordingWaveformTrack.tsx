/**
 * RecordingWaveformTrack — live scrolling waveform strip during recording.
 *
 * Fills left-to-right from the start of the take. Once the cutting edge of
 * time reaches the horizontal center of the track, the waveform scrolls left
 * continuously so the leading edge stays locked at center while history
 * streams behind it and open track waits ahead.
 */
import React, { useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import Svg, { Line, Rect } from "react-native-svg";
import { BLUE, METAL, ROT } from "@/constants/colors";
import { font, tracking } from "@/constants/typography";
import { prewarmAudioInput } from "@/utils/audio-recording";

const TRACK_H = 58;
const BAR_W = 2.5;
const BAR_GAP = 1.5;
const PITCH = BAR_W + BAR_GAP;
const SAMPLE_MS = 40; // 25 bars/sec
const MAX_HISTORY_BARS = 600;

interface RecordingWaveformTrackProps {
  active: boolean;
  layerNumber: number;
}

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, ms) / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec - mins * 60;
  return `${String(mins).padStart(2, "0")}:${secs < 10 ? "0" : ""}${secs.toFixed(1)}`;
}

export default function RecordingWaveformTrack({
  active,
  layerNumber,
}: RecordingWaveformTrackProps) {
  const [trackWidth, setTrackWidth] = useState(0);
  const [bars, setBars] = useState<number[]>([]);
  const [elapsedMs, setElapsedMs] = useState(0);
  const startTimeRef = useRef(0);

  useEffect(() => {
    if (!active) {
      setBars([]);
      setElapsedMs(0);
      return;
    }

    let cancelled = false;
    startTimeRef.current = Date.now();
    setBars([]);
    setElapsedMs(0);

    let meterCtx: AudioContext | null = null;
    let cloneStream: MediaStream | null = null;
    let analyser: AnalyserNode | null = null;
    let timeBuf: Float32Array<ArrayBuffer> | null = null;

    if (Platform.OS === "web") {
      (async () => {
        try {
          const Ctor =
            (globalThis as any).AudioContext ?? (globalThis as any).webkitAudioContext;
          if (!Ctor) return;
          const warm = await prewarmAudioInput();
          if (cancelled || !warm) return;
          const tracks = warm.getAudioTracks();
          if (tracks.length === 0) return;

          cloneStream = new MediaStream([tracks[0].clone()]);
          const ctx: AudioContext = new Ctor({ latencyHint: "interactive" });
          meterCtx = ctx;
          if (ctx.state === "suspended") {
            await ctx.resume().catch(() => {});
          }
          const src = ctx.createMediaStreamSource(cloneStream);
          const node = ctx.createAnalyser();
          node.fftSize = 512;
          src.connect(node);
          analyser = node;
          timeBuf = new Float32Array(node.fftSize);
        } catch {
          /* fall back to gentle synthetic pulse if mic analyser unavailable */
        }
      })();
    }

    const timer = setInterval(() => {
      if (cancelled) return;
      const now = Date.now();
      const dt = now - startTimeRef.current;
      setElapsedMs(dt);

      let amp = 0.14 + 0.08 * Math.abs(Math.sin(dt / 210));
      if (analyser && timeBuf) {
        analyser.getFloatTimeDomainData(timeBuf);
        let sumSq = 0;
        let peak = 0;
        for (let i = 0; i < timeBuf.length; i++) {
          const v = Math.abs(timeBuf[i]);
          sumSq += v * v;
          if (v > peak) peak = v;
        }
        const rms = Math.sqrt(sumSq / timeBuf.length);
        const level = Math.max(rms * 1.65, peak * 0.9);
        const db = level > 1e-5 ? 20 * Math.log10(level) : -60;
        const norm = Math.max(0, Math.min(1, (db + 54) / 54));
        amp = Math.max(0.08, Math.min(1, norm));
      }

      setBars((prev) => {
        if (prev.length >= MAX_HISTORY_BARS) {
          return [...prev.slice(prev.length - MAX_HISTORY_BARS + 1), amp];
        }
        return [...prev, amp];
      });
    }, SAMPLE_MS);

    return () => {
      cancelled = true;
      clearInterval(timer);
      cloneStream?.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      meterCtx?.close().catch(() => {});
    };
  }, [active]);

  if (!active) return null;

  // Keep cutting edge growing from left until center of track, then lock at
  // center while scrolling recorded history continuously to the left.
  const anchorX = Math.max(24, trackWidth * 0.5);
  const maxVisibleLeftBars = Math.max(1, Math.floor(anchorX / PITCH));
  const overflowing = bars.length > maxVisibleLeftBars;
  const visibleBars = overflowing ? bars.slice(bars.length - maxVisibleLeftBars) : bars;
  const headX = overflowing
    ? Math.min(trackWidth - 2, anchorX)
    : Math.min(trackWidth - 2, visibleBars.length * PITCH);

  return (
    <View testID="recording-waveform-track" style={styles.wrap}>
      <View style={styles.headerRow}>
        <View style={styles.recPill}>
          <View style={[styles.recDot, { backgroundColor: ROT[5] }]} />
          <Text style={[styles.recLabel, { fontFamily: font.medium, letterSpacing: tracking.wide }]}>
            {`recording · L${layerNumber}`}
          </Text>
        </View>
        <Text style={[styles.timeText, { fontFamily: font.mono }]}>
          {formatElapsed(elapsedMs)}
        </Text>
      </View>

      <View
        style={styles.track}
        onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
      >
        {trackWidth > 0 && (
          <Svg width={trackWidth} height={TRACK_H}>
            {/* Center baseline */}
            <Line
              x1={0}
              y1={TRACK_H / 2}
              x2={trackWidth}
              y2={TRACK_H / 2}
              stroke="rgba(111,180,206,0.16)"
              strokeWidth={1}
            />
            {/* Live recorded waveform bars */}
            {visibleBars.map((v, i) => {
              const h = Math.max(3, v * (TRACK_H - 12));
              const x = overflowing
                ? headX - (visibleBars.length - i) * PITCH
                : i * PITCH;
              if (x + BAR_W < 0) return null;
              const y = (TRACK_H - h) / 2;
              return (
                <Rect
                  key={i}
                  x={x}
                  y={y}
                  width={BAR_W}
                  height={h}
                  rx={BAR_W / 2}
                  fill={BLUE}
                  opacity={0.92}
                />
              );
            })}
            {/* Cutting-edge live playhead */}
            <Line
              x1={headX}
              y1={3}
              x2={headX}
              y2={TRACK_H - 3}
              stroke={ROT[5]}
              strokeWidth={2}
            />
          </Svg>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(232,93,93,0.42)",
    backgroundColor: METAL.coreBg,
    padding: 10,
    gap: 6,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 2,
  },
  recPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  recDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  recLabel: {
    fontSize: 10,
    color: "rgba(240,246,255,0.88)",
  },
  timeText: {
    fontSize: 11,
    color: BLUE,
  },
  track: {
    height: TRACK_H,
    borderRadius: 10,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(111,180,206,0.28)",
    backgroundColor: "rgba(7,9,13,0.72)",
  },
});

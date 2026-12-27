/**
 * RecordingWaveformTrack — live waveform strip during recording.
 *
 * Two modes:
 *   1. Layer 1 (no masterDuration yet): open-ended free-length recording.
 *      Fills left-to-right from 0; once the cutting edge reaches horizontal
 *      center, history scrolls smoothly left so the leading edge stays centered.
 *   2. Layers 2..5 (masterDuration > 0) & Rerecords: fixed-width silent visual
 *      metronome row representing ONE exact `masterDuration` loop length, with
 *      beat-grid divisions and live playhead synchronized to the master clock.
 *      Bars populate left-to-right in exact time alignment with the layers
 *      playing underneath, wrapping cleanly on Beat 1 each pass.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import Svg, { Line, Rect } from "react-native-svg";
import { BLUE, METAL, ROT } from "@/constants/colors";
import { font, tracking } from "@/constants/typography";
import { prewarmAudioInput } from "@/utils/audio-recording";
import { ensureGraph } from "@/utils/webAudioGraph";

const TRACK_H = 58;
const BAR_W = 2.5;
const BAR_GAP = 1.5;
const PITCH = BAR_W + BAR_GAP;
const MASTER_SLOTS = 80;
const SAMPLE_MS = 40; // 25 Hz
const MAX_HISTORY_BARS = 600;

interface RecordingWaveformTrackProps {
  active: boolean;
  layerNumber: number;
  /** When set (> 0), renders a fixed-width master-loop silent metronome row. */
  masterDuration?: number | null;
  beatsPerLoop?: number;
  getPlaybackPosition?: () => number | null;
  rerecording?: boolean;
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
  masterDuration = null,
  beatsPerLoop = 4,
  getPlaybackPosition,
  rerecording = false,
}: RecordingWaveformTrackProps) {
  const [trackWidth, setTrackWidth] = useState(0);
  const [freeBars, setFreeBars] = useState<number[]>([]);
  // Master-loop mode: current pass bars + dim prior-pass ghost bars
  const [slotBars, setSlotBars] = useState<Array<number | null>>(() =>
    Array(MASTER_SLOTS).fill(null)
  );
  const [ghostBars, setGhostBars] = useState<Array<number | null>>(() =>
    Array(MASTER_SLOTS).fill(null)
  );
  const [playheadPosMs, setPlayheadPosMs] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);

  const startTimeRef = useRef(0);
  const lastSlotRef = useRef(-1);
  const masterDurRef = useRef(masterDuration);
  masterDurRef.current = masterDuration;
  const getPosRef = useRef(getPlaybackPosition);
  getPosRef.current = getPlaybackPosition;

  const isMasterMode = Boolean(masterDuration && masterDuration > 0);

  useEffect(() => {
    if (!active) {
      setFreeBars([]);
      setSlotBars(Array(MASTER_SLOTS).fill(null));
      setGhostBars(Array(MASTER_SLOTS).fill(null));
      setPlayheadPosMs(0);
      setElapsedMs(0);
      lastSlotRef.current = -1;
      return;
    }

    let cancelled = false;
    startTimeRef.current = Date.now();
    lastSlotRef.current = -1;
    setFreeBars([]);
    setSlotBars(Array(MASTER_SLOTS).fill(null));
    setGhostBars(Array(MASTER_SLOTS).fill(null));
    setElapsedMs(0);

    let cloneStream: MediaStream | null = null;
    let srcNode: MediaStreamAudioSourceNode | null = null;
    let analyser: AnalyserNode | null = null;
    let timeBuf: Float32Array<ArrayBuffer> | null = null;

    if (Platform.OS === "web") {
      (async () => {
        try {
          const ctx = ensureGraph();
          if (!ctx) return;
          const warm = await prewarmAudioInput();
          if (cancelled || !warm) return;
          const tracks = warm.getAudioTracks();
          if (tracks.length === 0) return;

          cloneStream = new MediaStream([tracks[0].clone()]);
          // Read-only analyser attached to the shared AudioContext (NEVER
          // connected to ctx.destination -> zero slapback, zero extra contexts).
          const src = ctx.createMediaStreamSource(cloneStream);
          const node = ctx.createAnalyser();
          node.fftSize = 512;
          src.connect(node);
          srcNode = src;
          analyser = node;
          timeBuf = new Float32Array(node.fftSize);
        } catch {
          /* fall back to gentle pulse if mic analyser unavailable */
        }
      })();
    }

    const timer = setInterval(() => {
      if (cancelled) return;
      const now = Date.now();
      const dt = now - startTimeRef.current;
      setElapsedMs(dt);

      let amp = 0.16 + 0.08 * Math.abs(Math.sin(dt / 210));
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

      const md = masterDurRef.current;
      if (md && md > 0) {
        const rawPos = getPosRef.current?.();
        const pos =
          rawPos !== null && rawPos !== undefined && Number.isFinite(rawPos)
            ? ((rawPos % md) + md) % md
            : dt % md;
        setPlayheadPosMs(pos);
        const slot = Math.max(0, Math.min(MASTER_SLOTS - 1, Math.floor((pos / md) * MASTER_SLOTS)));
        const prevSlot = lastSlotRef.current;
        lastSlotRef.current = slot;

        if (prevSlot >= 0 && slot < prevSlot && prevSlot - slot > MASTER_SLOTS / 3) {
          // Wrapped cleanly across Beat 1 into a new pass — preserve prior pass as dim ghost
          setSlotBars((prev) => {
            setGhostBars(prev);
            const fresh: Array<number | null> = Array(MASTER_SLOTS).fill(null);
            for (let s = 0; s <= slot; s++) fresh[s] = amp;
            return fresh;
          });
        } else {
          setSlotBars((prev) => {
            const next = prev.slice();
            if (prevSlot >= 0 && slot > prevSlot && slot - prevSlot <= 6) {
              for (let s = prevSlot + 1; s <= slot; s++) next[s] = amp;
            } else {
              next[slot] = Math.max(next[slot] ?? 0, amp);
            }
            return next;
          });
        }
      } else {
        setFreeBars((prev) => {
          if (prev.length >= MAX_HISTORY_BARS) {
            return [...prev.slice(prev.length - MAX_HISTORY_BARS + 1), amp];
          }
          return [...prev, amp];
        });
      }
    }, SAMPLE_MS);

    return () => {
      cancelled = true;
      clearInterval(timer);
      try {
        srcNode?.disconnect();
      } catch {}
      cloneStream?.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
    };
  }, [active]);

  const safeBeats = Math.max(2, Math.min(32, Math.round(beatsPerLoop) || 4));
  const currentBeat = useMemo(() => {
    if (!isMasterMode || !masterDuration) return 1;
    return Math.min(safeBeats, Math.floor((playheadPosMs / masterDuration) * safeBeats) + 1);
  }, [isMasterMode, masterDuration, playheadPosMs, safeBeats]);

  if (!active) return null;

  // Free-length (Layer 1) geometry
  const anchorX = Math.max(24, trackWidth * 0.5);
  const maxVisibleLeftBars = Math.max(1, Math.floor(anchorX / PITCH));
  const overflowing = freeBars.length > maxVisibleLeftBars;
  const visibleFreeBars = overflowing ? freeBars.slice(freeBars.length - maxVisibleLeftBars) : freeBars;
  const freeHeadX = overflowing
    ? Math.min(trackWidth - 2, anchorX)
    : Math.min(trackWidth - 2, visibleFreeBars.length * PITCH);

  // Master-loop (Layers 2..5) geometry — exact same time width as StackedTimeline
  const masterHeadX =
    isMasterMode && masterDuration && trackWidth > 0
      ? Math.max(1, Math.min(trackWidth - 2, (playheadPosMs / masterDuration) * trackWidth))
      : 0;
  const slotPitch = trackWidth > 0 ? trackWidth / MASTER_SLOTS : 4;
  const slotBarW = Math.max(1.5, slotPitch - 1.5);
  const beatW = trackWidth > 0 ? trackWidth / safeBeats : 0;

  return (
    <View
      testID="recording-waveform-track"
      {...(Platform.OS === "web"
        ? {
            dataSet: {
              mode: isMasterMode ? "master-loop" : "free-scroll",
              layer: String(layerNumber),
              rerecording: rerecording ? "true" : "false",
              masterDuration: masterDuration ? String(Math.round(masterDuration)) : "0",
            },
          }
        : {})}
      style={styles.wrap}
    >
      <View style={styles.headerRow}>
        <View style={styles.recPill}>
          <View style={[styles.recDot, { backgroundColor: ROT[5] }]} />
          <Text style={[styles.recLabel, { fontFamily: font.medium, letterSpacing: tracking.wide }]}>
            {`${rerecording ? "rerecording" : "recording"} · L${layerNumber}`}
          </Text>
        </View>
        <Text style={[styles.timeText, { fontFamily: font.mono }]}>
          {isMasterMode && masterDuration
            ? `beat ${currentBeat}/${safeBeats} · ${(playheadPosMs / 1000).toFixed(1)}s / ${(masterDuration / 1000).toFixed(1)}s`
            : formatElapsed(elapsedMs)}
        </Text>
      </View>

      <View
        style={styles.track}
        onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
      >
        {trackWidth > 0 && isMasterMode && masterDuration ? (
          <Svg width={trackWidth} height={TRACK_H}>
            {/* Subtle silent-metronome beat highlight behind active beat */}
            {beatW > 0 && (
              <Rect
                x={(currentBeat - 1) * beatW}
                y={0}
                width={beatW}
                height={TRACK_H}
                fill={BLUE}
                opacity={0.07}
              />
            )}
            {/* Center baseline */}
            <Line
              x1={0}
              y1={TRACK_H / 2}
              x2={trackWidth}
              y2={TRACK_H / 2}
              stroke="rgba(111,180,206,0.16)"
              strokeWidth={1}
            />
            {/* Beat-grid vertical dividers (silent visual metronome) */}
            {Array.from({ length: safeBeats - 1 }, (_, i) => {
              const bx = ((i + 1) / safeBeats) * trackWidth;
              return (
                <Line
                  key={`b-${i}`}
                  x1={bx}
                  y1={4}
                  x2={bx}
                  y2={TRACK_H - 4}
                  stroke="rgba(111,180,206,0.28)"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
              );
            })}
            {/* Dim ghost bars from prior pass */}
            {ghostBars.map((v, i) => {
              if (v === null || slotBars[i] !== null) return null;
              const h = Math.max(3, v * (TRACK_H - 12));
              const x = i * slotPitch;
              const y = (TRACK_H - h) / 2;
              return (
                <Rect
                  key={`g-${i}`}
                  x={x}
                  y={y}
                  width={slotBarW}
                  height={h}
                  rx={slotBarW / 2}
                  fill={BLUE}
                  opacity={0.28}
                />
              );
            })}
            {/* Current pass waveform bars locked to master loop time */}
            {slotBars.map((v, i) => {
              if (v === null) return null;
              const h = Math.max(3, v * (TRACK_H - 12));
              const x = i * slotPitch;
              const y = (TRACK_H - h) / 2;
              return (
                <Rect
                  key={`s-${i}`}
                  x={x}
                  y={y}
                  width={slotBarW}
                  height={h}
                  rx={slotBarW / 2}
                  fill={BLUE}
                  opacity={0.95}
                />
              );
            })}
            {/* Live master-synced playhead */}
            <Line
              x1={masterHeadX}
              y1={2}
              x2={masterHeadX}
              y2={TRACK_H - 2}
              stroke={ROT[5]}
              strokeWidth={2}
            />
          </Svg>
        ) : trackWidth > 0 ? (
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
            {visibleFreeBars.map((v, i) => {
              const h = Math.max(3, v * (TRACK_H - 12));
              const x = overflowing
                ? freeHeadX - (visibleFreeBars.length - i) * PITCH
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
              x1={freeHeadX}
              y1={3}
              x2={freeHeadX}
              y2={TRACK_H - 3}
              stroke={ROT[5]}
              strokeWidth={2}
            />
          </Svg>
        ) : null}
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

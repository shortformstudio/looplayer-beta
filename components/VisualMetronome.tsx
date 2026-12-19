import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { BLUE, BLUE_DEEP, INK, METAL, ON_TEXT, ROT, SLATE } from "@/constants/colors";
import { font, tracking } from "@/constants/typography";

interface VisualMetronomeProps {
  /** Active whenever metronomeOn is true and a master loop exists (works even when monitorOn is false!). */
  active: boolean;
  masterDuration: number | null;
  beatsPerLoop: number;
  bpm: number | null;
  monitorOn: boolean;
  isArmed: boolean;
  isRecording: boolean;
  subscribePlayback: (cb: (posMs: number) => void) => () => void;
  getPlaybackPosition: () => number | null;
}

/**
 * VisualMetronome — Silent visual syncopation bar for acoustic / monitor-off
 * performance (and dual confirmation when earbuds are in).
 *
 * Renders:
 *   - Whole-bar progress sweep (`0..100%` of `masterDuration`)
 *   - Beat cells (`1..beatsPerLoop`, downbeat holds BLUE `#6fb4ce`, inner beats rotate `ROT`)
 *   - 4 sub-beat sixteenth ticks (`1 e & a`) inside the active quarter beat
 *   - Routing tag (`visual pulse · silent out` when monitorOff vs `visual + earbud click` when monitorOn)
 */
export default function VisualMetronome({
  active,
  masterDuration,
  beatsPerLoop,
  bpm,
  monitorOn,
  isArmed,
  isRecording,
  subscribePlayback,
  getPlaybackPosition,
}: VisualMetronomeProps) {
  const [posMs, setPosMs] = useState<number>(() => getPlaybackPosition() ?? 0);

  useEffect(() => {
    if (!active || !masterDuration || masterDuration <= 0) return;
    setPosMs(getPlaybackPosition() ?? 0);
    const unsub = subscribePlayback((p) => {
      setPosMs(p);
    });
    return unsub;
  }, [active, masterDuration, subscribePlayback, getPlaybackPosition]);

  if (!active || !masterDuration || masterDuration <= 0) return null;

  const safeBeats = Math.max(2, Math.min(16, Math.round(beatsPerLoop) || 4));
  const clampedPos = ((posMs % masterDuration) + masterDuration) % masterDuration;
  const barFrac = clampedPos / masterDuration;
  const beatMs = masterDuration / safeBeats;
  const currentBeat = Math.min(safeBeats - 1, Math.floor(clampedPos / beatMs));
  const withinBeatFrac = (clampedPos - currentBeat * beatMs) / Math.max(1, beatMs);
  const subStep = Math.min(3, Math.floor(withinBeatFrac * 4)); // 0=1, 1=e, 2=&, 3=a
  const isDownbeat = currentBeat === 0;

  const stateAccent = isRecording
    ? ROT[5] // #d1382c record
    : isArmed
      ? ROT[3] // #c6ba38 armed
      : BLUE;

  return (
    <View
      testID="visual-metronome"
      accessibilityRole="progressbar"
      accessibilityLabel={`Visual metronome beat ${currentBeat + 1} of ${safeBeats}, ${bpm ?? 0} bpm`}
      style={[
        styles.bar,
        {
          borderColor: isDownbeat ? stateAccent : METAL.line,
        },
      ]}
      pointerEvents="none"
    >
      <View style={styles.topRow}>
        <View style={styles.leftMeta}>
          <View
            style={[
              styles.downbeatLed,
              {
                backgroundColor: isDownbeat ? stateAccent : SLATE,
                opacity: isDownbeat ? 1 : 0.45,
              },
            ]}
          />
          <Text style={styles.beatReadout} numberOfLines={1}>
            {`bar ${currentBeat + 1}/${safeBeats} · ${["1", "e", "&", "a"][subStep]}`}
          </Text>
        </View>
        <Text style={styles.modeTag} numberOfLines={1}>
          {monitorOn ? `click+vis · ${bpm ?? "—"}` : `visual sync · ${bpm ?? "—"}`}
        </Text>
      </View>

      {/* Quarter / Beat Grid Cells */}
      <View style={styles.cellsRow}>
        {Array.from({ length: safeBeats }, (_, b) => {
          const activeBeat = b === currentBeat;
          const chip = b === 0 ? BLUE : ROT[(b - 1) % ROT.length];
          return (
            <View
              key={b}
              testID={`visual-metro-beat-${b + 1}`}
              style={[
                styles.beatCell,
                {
                  borderColor: activeBeat ? chip : METAL.border,
                  backgroundColor: activeBeat ? `${chip}38` : METAL.metal2,
                },
              ]}
            >
              <Text
                style={[
                  styles.beatNum,
                  { color: activeBeat ? ON_TEXT : SLATE },
                ]}
              >
                {b + 1}
              </Text>
              {/* Sixteenth sub-ticks inside the active beat */}
              <View style={styles.subRow}>
                {[0, 1, 2, 3].map((s) => {
                  const lit = activeBeat && s <= subStep;
                  return (
                    <View
                      key={s}
                      style={[
                        styles.subPip,
                        {
                          backgroundColor: lit ? chip : METAL.border,
                          opacity: lit ? 1 : 0.45,
                        },
                      ]}
                    />
                  );
                })}
              </View>
            </View>
          );
        })}
      </View>

      {/* Whole-bar continuous phase sweep */}
      <View style={styles.sweepTrack}>
        <View
          style={[
            styles.sweepFill,
            {
              width: `${Math.round(barFrac * 100)}%`,
              backgroundColor: stateAccent,
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    top: 10,
    left: 10,
    right: 10,
    borderRadius: 12,
    borderWidth: 1,
    backgroundColor: "rgba(7,9,13,0.88)",
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
    zIndex: 24,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  leftMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  downbeatLed: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  beatReadout: {
    fontFamily: font.mono,
    fontSize: 10,
    color: INK,
    letterSpacing: 0.8,
    textTransform: "lowercase",
  },
  modeTag: {
    fontFamily: font.thin,
    fontSize: 8.5,
    color: BLUE,
    letterSpacing: 0.3,
    textTransform: "lowercase",
    flexShrink: 1,
  },
  cellsRow: {
    flexDirection: "row",
    gap: 5,
  },
  beatCell: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 7,
    paddingVertical: 3,
    paddingHorizontal: 4,
    alignItems: "center",
    gap: 3,
  },
  beatNum: {
    fontFamily: font.mono,
    fontSize: 9,
  },
  subRow: {
    flexDirection: "row",
    gap: 2,
    width: "100%",
    justifyContent: "center",
  },
  subPip: {
    flex: 1,
    maxWidth: 8,
    height: 2.5,
    borderRadius: 1.5,
  },
  sweepTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: BLUE_DEEP,
    overflow: "hidden",
  },
  sweepFill: {
    height: "100%",
    borderRadius: 2,
  },
});

/**
 * GhostEnvelope — the first-take invitation (deliberation 18, candidate 3).
 *
 * The loop envelope's visual language rendered before any sound exists: a
 * glass track with a dim waveform and the bracket sitting in the second
 * half — exactly where the first take's loop will land. The count-in and
 * the record button pulse teach the math instantly.
 */
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/useColors";
import { font, tracking } from "@/constants/typography";

const GHOST_BARS = 56;

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

export default function GhostEnvelope() {
  const colors = useColors();
  const bars = [];
  for (let i = 0; i < GHOST_BARS; i++) {
    const t = i / (GHOST_BARS - 1);
    // A gentle, deterministic swell — the shape of a phrase about to exist.
    const h = clamp(0.16 + 0.34 * Math.abs(Math.sin(i * 0.55)) * (1 - t * 0.45), 0.08, 1);
    bars.push(h);
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.glassHighlight} pointerEvents="none" />
      <View style={styles.headerRow}>
        <Text style={[styles.title, { fontFamily: font.thin, color: colors.mutedForeground, letterSpacing: tracking.wide }]}>
          loop envelope
        </Text>
        <Text style={[styles.meta, { fontFamily: font.thin, color: colors.mutedForeground }]}>
          your loop lands here · halfway to the end
        </Text>
      </View>

      <View style={styles.track} pointerEvents="none">
        <View style={styles.barsRow}>
          {bars.map((h, i) => (
            <View
              key={i}
              style={[
                styles.bar,
                {
                  height: `${Math.round(h * 100)}%`,
                  backgroundColor: i >= GHOST_BARS / 2 ? colors.primary : colors.muted,
                  opacity: i >= GHOST_BARS / 2 ? 0.35 : 0.18,
                },
              ]}
            />
          ))}
        </View>
        {/* ghost bracket in the second half */}
        <View
          style={[
            styles.bracket,
            {
              left: "50%",
              right: 2,
              borderColor: colors.primary,
              backgroundColor: `${colors.primary}10`,
            },
          ]}
        />
        <View style={[styles.head, { left: "50%" }]} />
      </View>

      <View style={styles.footerRow}>
        <Text style={[styles.timeLabel, { fontFamily: font.thin, color: colors.mutedForeground }]}>
          the envelope is the loop · drag it once sound exists
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(255,255,255,0.03)",
    padding: 12,
    gap: 8,
    position: "relative",
    overflow: "hidden",
  },
  glassHighlight: {
    position: "absolute", top: 0, left: 0, right: 0, height: 2,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
  },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  title: { fontSize: 9, flex: 0 },
  meta: { fontSize: 10, flex: 1 },
  track: {
    height: 58,
    borderRadius: 10,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(111,180,206,0.25)",
    backgroundColor: "rgba(7,9,13,0.65)",
    position: "relative",
  },
  barsRow: { flex: 1, flexDirection: "row", alignItems: "center", paddingHorizontal: 2, gap: 1.5 },
  bar: { flex: 1, borderRadius: 1 },
  bracket: {
    position: "absolute", top: 0, bottom: 0,
    borderLeftWidth: 1.5, borderRightWidth: 1.5,
    borderTopWidth: 1.5, borderBottomWidth: 1.5,
    borderRadius: 8,
  },
  head: {
    position: "absolute", top: -2, bottom: -2, width: 2,
    backgroundColor: "rgba(111,180,206,0.55)",
  },
  footerRow: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 4 },
  timeLabel: { fontSize: 10, letterSpacing: 0.3 },
});
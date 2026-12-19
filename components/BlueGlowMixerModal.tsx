import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Modal,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import { BLUE, BLUE_DEEP, INK, layerChipColor, METAL, ON_TEXT, ROT, SLATE } from "@/constants/colors";
import { font } from "@/constants/typography";
import { FaceplateShell, MoonpondCorePlate } from "@/components/BlueGlowFaceplate";
import { BlueGlowDial, BlueGlowMeter, formatDialValue, type BlueGlowParamDef } from "@/components/BlueGlowDial";
import type { LayerFx, Loop } from "@/lib/loopTypes";

/**
 * Flat parameter definition table in group order, adhering strictly to
 * skills/moonpond-design-directive/SKILL.md:
 *   [id, displayName (<=16 chars), lo, hi, defaultValue, unit, sub]
 *
 * Groups:
 *   0..3 : LAYER GAIN & FILTER  ("set the layer")   — master: layer_vol
 *   3..6 : SPACE & ECHO ENGINE  ("shape the room")  — master: fx_mix
 */
export const MIXER_PARAMS: BlueGlowParamDef[] = [
  { id: "layer_vol", label: "layer gain", lo: 0, hi: 100, defaultValue: 100, unit: "%", sub: "track level" },
  { id: "filter_hz", label: "lowpass", lo: 400, hi: 12000, defaultValue: 12000, unit: "Hz", sub: "tone cutoff" },
  { id: "mon_level", label: "monitor out", lo: 0, hi: 100, defaultValue: 80, unit: "%", sub: "cue level" },
  { id: "delay_ms", label: "echo time", lo: 40, hi: 720, defaultValue: 260, unit: "ms", sub: "tap delay" },
  { id: "feedback", label: "repeats", lo: 0, hi: 85, defaultValue: 0, unit: "%", sub: "echo tail" },
  { id: "fx_mix", label: "wet mix", lo: 0, hi: 100, defaultValue: 0, unit: "%", sub: "fx blend" },
];

const MASTERS = new Set<string>(["layer_vol", "fx_mix"]);

/** Deterministic KCOL map: masters hold BLUE (#6fb4ce); non-masters rotate ROT in declaration order. */
export const MIXER_KCOL: Record<string, string> = (() => {
  const out: Record<string, string> = {};
  let i = 0;
  for (const p of MIXER_PARAMS) {
    out[p.id] = MASTERS.has(p.id) ? BLUE : ROT[i++ % ROT.length];
  }
  return out;
})();

const PRESETS: Record<string, number[]> = {
  "clean dry": [100, 12000, 80, 220, 0, 0],
  "warm space": [92, 3200, 80, 240, 18, 40],
  "tape echo": [90, 5600, 80, 280, 44, 38],
  "deep pond": [86, 2600, 85, 360, 52, 48],
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function RackRangeRow({
  param,
  value,
  onChange,
}: {
  param: BlueGlowParamDef;
  value: number;
  onChange: (id: string, v: number) => void;
}) {
  const { id, label, lo, hi, unit } = param;
  const clamped = clamp(value, lo, hi);
  const norm1000 = Math.round(((clamped - lo) / (hi - lo)) * 1000);
  const trackWRef = useRef(1);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => Platform.OS !== "web",
        onMoveShouldSetPanResponder: () => Platform.OS !== "web",
        onPanResponderGrant: (evt) => {
          const x = evt.nativeEvent.locationX;
          const pct = clamp(x / Math.max(1, trackWRef.current), 0, 1);
          onChange(id, lo + pct * (hi - lo));
        },
        onPanResponderMove: (evt) => {
          const x = evt.nativeEvent.locationX;
          const pct = clamp(x / Math.max(1, trackWRef.current), 0, 1);
          onChange(id, lo + pct * (hi - lo));
        },
      }),
    [hi, id, lo, onChange]
  );

  return (
    <View style={styles.rackRow}>
      <Text style={styles.rackName} numberOfLines={1}>
        {label}
      </Text>
      {Platform.OS === "web" ? (
        <View style={styles.rackSliderWrap}>
          {React.createElement("input", {
            type: "range",
            min: 0,
            max: 1000,
            value: norm1000,
            "data-id": id,
            "aria-label": label,
            onChange: (e: any) => {
              const raw = Number(e?.target?.value ?? 0);
              onChange(id, lo + (raw / 1000) * (hi - lo));
            },
            style: {
              width: "100%",
              accentColor: BLUE,
              cursor: "pointer",
            },
          })}
        </View>
      ) : (
        <View
          style={styles.nativeSliderTrack}
          onLayout={(e) => {
            trackWRef.current = Math.max(1, e.nativeEvent.layout.width);
          }}
          {...pan.panHandlers}
        >
          <View style={[styles.nativeSliderFill, { width: `${norm1000 / 10}%` }]} />
        </View>
      )}
      <Text style={styles.rackVal}>{formatDialValue(clamped, unit)}</Text>
    </View>
  );
}

interface BlueGlowMixerModalProps {
  visible: boolean;
  loops: Loop[];
  monitorVolume: number;
  onMonitorVolumeChange: (v: number) => void;
  onUpdateLoop: (id: string, patch: Partial<Pick<Loop, "volume" | "fx">>) => void;
  onClose: () => void;
}

export default function BlueGlowMixerModal({
  visible,
  loops,
  monitorVolume,
  onMonitorVolumeChange,
  onUpdateLoop,
  onClose,
}: BlueGlowMixerModalProps) {
  const ordered = useMemo(() => [...loops].sort((a, b) => a.layerIndex - b.layerIndex), [loops]);
  const [selectedLoopId, setSelectedLoopId] = useState<string | null>(null);
  const [activePreset, setActivePreset] = useState<string | null>(null);
  const [group1MeterPct, setGroup1MeterPct] = useState(0.85);
  const [group2MeterPct, setGroup2MeterPct] = useState(0.25);

  useEffect(() => {
    if (!visible) return;
    if (!selectedLoopId || !ordered.some((l) => l.id === selectedLoopId)) {
      setSelectedLoopId(ordered[ordered.length - 1]?.id ?? null);
    }
  }, [ordered, selectedLoopId, visible]);

  const activeLoop = ordered.find((l) => l.id === selectedLoopId) ?? ordered[0] ?? null;

  const paramValues = useMemo<Record<string, number>>(() => {
    const fx = activeLoop?.fx;
    return {
      layer_vol: Math.round((activeLoop?.volume ?? 1) * 100),
      filter_hz: fx?.filterHz ?? 12000,
      mon_level: Math.round(monitorVolume * 100),
      delay_ms: fx?.delayMs ?? 260,
      feedback: Math.round((fx?.feedback ?? 0) * 100),
      fx_mix: Math.round((fx?.mix ?? 0) * 100),
    };
  }, [activeLoop, monitorVolume]);

  const setParam = useCallback(
    (id: string, rawVal: number) => {
      const def = MIXER_PARAMS.find((p) => p.id === id);
      if (!def) return;
      const v = clamp(rawVal, def.lo, def.hi);
      const pct = (v - def.lo) / (def.hi - def.lo);

      if (id === "layer_vol" || id === "filter_hz" || id === "mon_level") {
        setGroup1MeterPct(pct);
      } else {
        setGroup2MeterPct(pct);
      }

      if (id === "mon_level") {
        onMonitorVolumeChange(v / 100);
        return;
      }

      if (!activeLoop) return;
      if (id === "layer_vol") {
        onUpdateLoop(activeLoop.id, { volume: v / 100 });
        return;
      }

      const prevFx = activeLoop.fx ?? { preset: "dry" as const };
      const nextFilter = id === "filter_hz" ? Math.round(v) : (prevFx.filterHz ?? 12000);
      const nextDelay = id === "delay_ms" ? Math.round(v) : (prevFx.delayMs ?? 260);
      const nextFb = id === "feedback" ? v / 100 : (prevFx.feedback ?? 0);
      const nextMix = id === "fx_mix" ? v / 100 : (prevFx.mix ?? 0);

      let preset: LayerFx["preset"] = "dry";
      if (nextMix > 0.02) {
        const hasEcho = nextFb > 0.05;
        const hasSpace = nextFilter < 9500;
        preset = hasSpace && hasEcho ? "space+echo" : hasEcho ? "echo" : "space";
      }

      onUpdateLoop(activeLoop.id, {
        fx: {
          preset,
          filterHz: nextFilter,
          delayMs: nextDelay,
          feedback: nextFb,
          mix: nextMix,
        },
      });
    },
    [activeLoop, onMonitorVolumeChange, onUpdateLoop]
  );

  const applyPreset = useCallback(
    (presetName: string) => {
      const vec = PRESETS[presetName];
      if (!vec || vec.length !== MIXER_PARAMS.length) return;
      Haptics.selectionAsync().catch(() => {});
      setActivePreset(presetName);
      const [vol, filterHz, monLvl, delayMs, fbPct, mixPct] = vec;
      onMonitorVolumeChange(clamp(monLvl, 0, 100) / 100);
      setGroup1MeterPct(clamp(vol, 0, 100) / 100);
      setGroup2MeterPct(clamp(mixPct, 0, 100) / 100);
      if (activeLoop) {
        const nextMix = clamp(mixPct, 0, 100) / 100;
        const nextFb = clamp(fbPct, 0, 85) / 100;
        const nextFilter = Math.round(clamp(filterHz, 400, 12000));
        const nextDelay = Math.round(clamp(delayMs, 40, 720));
        let preset: LayerFx["preset"] = "dry";
        if (nextMix > 0.02) {
          const hasEcho = nextFb > 0.05;
          const hasSpace = nextFilter < 9500;
          preset = hasSpace && hasEcho ? "space+echo" : hasEcho ? "echo" : "space";
        }
        onUpdateLoop(activeLoop.id, {
          volume: clamp(vol, 0, 100) / 100,
          fx: {
            preset,
            filterHz: nextFilter,
            delayMs: nextDelay,
            feedback: nextFb,
            mix: nextMix,
          },
        });
      }
    },
    [activeLoop, onMonitorVolumeChange, onUpdateLoop]
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <FaceplateShell testID="blue-glow-mixer-modal" style={styles.shell}>
          {/* Header */}
          <View style={styles.hd}>
            <View style={styles.hdLeft}>
              <Text style={styles.hdTitle}>LOOPLAYER MIXER CONSOLE</Text>
              <View style={styles.hdTag}>
                <Text style={styles.hdTagTxt}>BLUE GLOW · HEAVY METALLIC · KNOB SURFACE</Text>
              </View>
            </View>
            <TouchableOpacity
              testID="mixer-close"
              onPress={onClose}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Close mixer console"
            >
              <Ionicons name="close" size={20} color={INK} />
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            {/* Layer selector pills (Master holds #6fb4ce, non-masters rotate ROT) */}
            {ordered.length > 0 && (
              <View style={styles.layerBar}>
                {ordered.map((l) => {
                  const chip = layerChipColor(l.layerIndex);
                  const selected = activeLoop?.id === l.id;
                  return (
                    <TouchableOpacity
                      key={l.id}
                      testID={`mixer-layer-${l.layerIndex + 1}`}
                      onPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        setSelectedLoopId(l.id);
                      }}
                      style={[
                        styles.layerPill,
                        {
                          borderColor: selected ? chip : METAL.border,
                          backgroundColor: selected ? `${chip}26` : "rgba(14,59,110,0.20)",
                        },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`Select layer ${l.layerIndex + 1} in mixer`}
                      accessibilityState={{ selected }}
                    >
                      <View style={[styles.layerDot, { backgroundColor: chip }]} />
                      <Text style={[styles.layerPillTxt, { color: selected ? ON_TEXT : INK }]}>
                        {l.layerIndex === 0 ? "layer 1 · master" : `layer ${l.layerIndex + 1}`}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {/* Preset bar */}
            <View style={styles.presetsRow}>
              {Object.keys(PRESETS).map((nm) => {
                const on = activePreset === nm;
                return (
                  <TouchableOpacity
                    key={nm}
                    onPress={() => applyPreset(nm)}
                    style={[styles.presetBtn, on && styles.presetBtnOn]}
                    accessibilityRole="button"
                    accessibilityLabel={`Apply preset ${nm}`}
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.presetTxt, on && styles.presetTxtOn]}>{nm}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Core Plate 1: 3-up rotary knobs */}
            <MoonpondCorePlate
              nickname="set the layer"
              technicalTitle="LAYER GAIN & FILTER — track gain, lowpass filter, monitor cue"
            >
              <View style={styles.knobsRow}>
                {MIXER_PARAMS.slice(0, 3).map((p) => (
                  <BlueGlowDial
                    key={p.id}
                    param={p}
                    value={paramValues[p.id]}
                    chipColor={MIXER_KCOL[p.id]}
                    onChange={(id, val) => {
                      setActivePreset(null);
                      setParam(id, val);
                    }}
                  />
                ))}
              </View>
              <BlueGlowMeter pct={group1MeterPct} />
            </MoonpondCorePlate>

            {/* Core Plate 2: 3-up rotary knobs */}
            <MoonpondCorePlate
              nickname="shape the room"
              technicalTitle="SPACE & ECHO ENGINE — delay time, repeats, wet mix"
            >
              <View style={styles.knobsRow}>
                {MIXER_PARAMS.slice(3, 6).map((p) => (
                  <BlueGlowDial
                    key={p.id}
                    param={p}
                    value={paramValues[p.id]}
                    chipColor={MIXER_KCOL[p.id]}
                    onChange={(id, val) => {
                      setActivePreset(null);
                      setParam(id, val);
                    }}
                  />
                ))}
              </View>
              <BlueGlowMeter pct={group2MeterPct} />
            </MoonpondCorePlate>

            {/* Rack parity strip — every knob mirrored as a plain horizontal slider */}
            <View style={styles.rack}>
              <Text style={styles.rackHeading}>
                GENERIC SLIDER VIEW — SAME PARAMS (PLAIN RANGE INPUTS)
              </Text>
              {MIXER_PARAMS.map((p) => (
                <RackRangeRow
                  key={p.id}
                  param={p}
                  value={paramValues[p.id]}
                  onChange={(id, val) => {
                    setActivePreset(null);
                    setParam(id, val);
                  }}
                />
              ))}
              <Text style={styles.note}>
                master full-wide controls hold #6fb4ce · non-masters rotate the 8-chip ring · vertical drag + wheel + shift fine trim (×0.15) · rack sliders keep 1:1 keyboard & screen-reader parity.
              </Text>
            </View>
          </ScrollView>
        </FaceplateShell>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(7,9,13,0.86)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    paddingVertical: 24,
  },
  shell: {
    width: "100%",
    maxWidth: 520,
    maxHeight: "94%",
    padding: 20,
    gap: 12,
  },
  hd: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(111,180,206,0.25)",
    paddingBottom: 12,
    gap: 8,
  },
  hdLeft: {
    flex: 1,
    gap: 6,
  },
  hdTitle: {
    fontFamily: font.thin,
    fontWeight: "100",
    fontSize: 16,
    letterSpacing: 4.5,
    color: BLUE,
    textShadowColor: "rgba(111,180,206,0.7)",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 16,
  },
  hdTag: {
    alignSelf: "flex-start",
    borderWidth: 1,
    borderColor: METAL.line,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  hdTagTxt: {
    fontFamily: font.thin,
    fontSize: 9,
    letterSpacing: 1.3,
    color: BLUE,
  },
  scroll: {
    flexShrink: 1,
  },
  scrollContent: {
    gap: 12,
    paddingBottom: 6,
  },
  layerBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
  },
  layerPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  layerDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  layerPillTxt: {
    fontFamily: font.light,
    fontSize: 10.5,
    letterSpacing: 1,
    textTransform: "lowercase",
  },
  presetsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
  },
  presetBtn: {
    borderWidth: 1,
    borderColor: METAL.line,
    backgroundColor: "rgba(14,59,110,0.25)",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  presetBtnOn: {
    backgroundColor: "rgba(111,180,206,0.18)",
    borderColor: BLUE,
  },
  presetTxt: {
    fontFamily: font.thin,
    fontSize: 10,
    letterSpacing: 2,
    color: BLUE,
    textTransform: "lowercase",
  },
  presetTxtOn: {
    color: ON_TEXT,
  },
  knobsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 10,
  },
  rack: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(111,180,206,0.4)",
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  rackHeading: {
    fontFamily: font.light,
    fontSize: 10,
    letterSpacing: 1.8,
    color: BLUE,
    marginBottom: 4,
  },
  rackRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 2,
  },
  rackName: {
    width: 96,
    fontFamily: font.light,
    fontSize: 10.5,
    color: INK,
    textTransform: "lowercase",
  },
  rackSliderWrap: {
    flex: 1,
  },
  nativeSliderTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: BLUE_DEEP,
    overflow: "hidden",
  },
  nativeSliderFill: {
    height: "100%",
    backgroundColor: BLUE,
  },
  rackVal: {
    width: 62,
    textAlign: "right",
    fontFamily: font.mono,
    fontSize: 10.5,
    color: BLUE,
  },
  note: {
    fontFamily: font.thin,
    fontSize: 10,
    lineHeight: 15,
    color: SLATE,
    marginTop: 6,
    textTransform: "lowercase",
  },
});

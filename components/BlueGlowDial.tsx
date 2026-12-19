import React, { useCallback, useEffect, useMemo, useRef } from "react";
import {
  PanResponder,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Svg, { Circle } from "react-native-svg";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";

import { BLUE, BLUE_DEEP, INK, METAL, SLATE } from "@/constants/colors";
import { font } from "@/constants/typography";

export interface BlueGlowParamDef {
  id: string;
  label: string;
  lo: number;
  hi: number;
  defaultValue: number;
  unit: string;
  sub: string;
}

interface BlueGlowDialProps {
  param: BlueGlowParamDef;
  value: number;
  chipColor: string;
  onChange: (id: string, nextValue: number) => void;
  testID?: string;
}

const DIAL_SIZE = 84;
const SVG_SIZE = 98; // -7px inset on 84px body -> 98x98
const R = 44;
const CIRC = 2 * Math.PI * R;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function formatDialValue(value: number, unit: string): string {
  return `${Math.round(value * 100) / 100}${unit}`;
}

/**
 * BlueGlowDial — exact 84×84 rotary dial from the Moonpond Blue-Glow Metallic directive:
 *   - 84×84 circular metallic body (#384344 -> #232b2e -> #0e1420), 1px #46525a border
 *   - 7px outset SVG ring (viewBox 0 0 100 100, r=44, strokeWidth=5, track #0e3b6e)
 *   - 270-degree sweep (-135deg -> +135deg), arc fraction = pct * 0.75
 *   - Glowing 3×16 needle rotating around dial center (1.5px, 38px)
 *   - Recessed cap (#2c3436 -> #141a1d, rim rgba(82,125,126,0.4)) with round(v*100)/100 + unit
 *   - Vertical drag (range/200 per px, shift ×0.15 fine trim), wheel ({passive:false}, range/100*3), keyboard arrows (±range/100)
 */
export function BlueGlowDial({
  param,
  value,
  chipColor,
  onChange,
  testID,
}: BlueGlowDialProps) {
  const { id, label, lo, hi, unit, sub } = param;
  const clamped = clamp(value, lo, hi);
  const range = Math.max(0.0001, hi - lo);
  const pct = clamp((clamped - lo) / range, 0, 1);
  const arcLen = pct * 0.75 * CIRC;
  const angleDeg = -135 + pct * 270;
  const readout = formatDialValue(clamped, unit);

  const valRef = useRef(clamped);
  valRef.current = clamped;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const grantRef = useRef(clamped);
  const dialDomRef = useRef<View | null>(null);

  const emit = useCallback(
    (next: number) => {
      const c = clamp(next, lo, hi);
      onChangeRef.current(id, c);
    },
    [id, lo, hi]
  );

  // Native & touch vertical drag responder (with shiftKey fine mode on web pointer events)
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          grantRef.current = valRef.current;
          Haptics.selectionAsync().catch(() => {});
        },
        onPanResponderMove: (evt, gs) => {
          const shift = Boolean((evt?.nativeEvent as any)?.shiftKey);
          const step = (range / 200) * (shift ? 0.15 : 1);
          const dy = -gs.dy;
          emit(grantRef.current + dy * step);
        },
      }),
    [emit, range]
  );

  // Web wheel ({ passive: false }) + keyboard arrow support
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const node = dialDomRef.current as unknown as HTMLElement | null;
    if (!node || typeof node.addEventListener !== "function") return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = -Math.sign(e.deltaY) * ((hi - lo) / 100) * 3;
      emit(valRef.current + delta);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const st = (hi - lo) / 100;
      if (e.key === "ArrowUp" || e.key === "ArrowRight") {
        e.preventDefault();
        emit(valRef.current + st);
      } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
        e.preventDefault();
        emit(valRef.current - st);
      }
    };

    node.addEventListener("wheel", onWheel, { passive: false });
    node.addEventListener("keydown", onKeyDown);
    return () => {
      node.removeEventListener("wheel", onWheel);
      node.removeEventListener("keydown", onKeyDown);
    };
  }, [emit, hi, lo]);

  return (
    <View style={styles.knob}>
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>

      <View
        ref={dialDomRef}
        testID={testID ?? `dial-${id}`}
        {...pan.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{
          min: lo,
          max: hi,
          now: Math.round(clamped * 100) / 100,
          text: readout,
        }}
        {...(Platform.OS === "web"
          ? ({
              tabIndex: 0,
              dataSet: { id },
            } as any)
          : {})}
        style={[
          styles.dial,
          Platform.OS === "web" ? ({ cursor: "ns-resize" } as any) : null,
        ]}
      >
        <LinearGradient
          colors={[METAL.screwShadow, METAL.metal1, METAL.dialShadow]}
          locations={[0, 0.55, 0.85]}
          start={{ x: 0.3, y: 0.2 }}
          end={{ x: 0.85, y: 0.9 }}
          pointerEvents="none"
          style={styles.dialFill}
        />

        {/* 7px outset SVG 270° ring */}
        <View pointerEvents="none" style={styles.svgWrap}>
          <Svg width={SVG_SIZE} height={SVG_SIZE} viewBox="0 0 100 100">
            <Circle
              cx="50"
              cy="50"
              r={R}
              fill="none"
              stroke={BLUE_DEEP}
              strokeWidth="5"
            />
            <Circle
              cx="50"
              cy="50"
              r={R}
              fill="none"
              stroke={chipColor}
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={`${arcLen} ${CIRC}`}
            />
          </Svg>
        </View>

        {/* Inner machined cap + readout */}
        <View pointerEvents="none" style={styles.cap}>
          <LinearGradient
            colors={[METAL.cap, METAL.metal2]}
            locations={[0, 0.75]}
            start={{ x: 0.35, y: 0.25 }}
            end={{ x: 0.8, y: 0.85 }}
            style={styles.capFill}
          />
          <Text style={styles.readout} numberOfLines={1}>
            {readout}
          </Text>
        </View>

        {/* Rotating needle wrapper centered on 84×84 dial (pivot = 42, 42 -> 38px below needle top=4) */}
        <View
          pointerEvents="none"
          style={[
            styles.needleOrbit,
            { transform: [{ rotate: `${angleDeg}deg` }] },
          ]}
        >
          <View
            style={[
              styles.needle,
              {
                backgroundColor: chipColor,
                shadowColor: chipColor,
              },
            ]}
          />
        </View>
      </View>

      <Text style={styles.sub} numberOfLines={1}>
        {`${sub} · ${unit}`}
      </Text>
    </View>
  );
}

/**
 * BlueGlowMeter — 8px pill meter (`#0e3b6e` track, `#0e3b6e -> #6fb4ce` glowing fill).
 */
export function BlueGlowMeter({ pct }: { pct: number }) {
  const widthPct = Math.round(8 + clamp(pct, 0, 1) * 92);
  return (
    <View style={styles.meter} pointerEvents="none">
      <View style={[styles.meterFillWrap, { width: `${widthPct}%` }]}>
        <LinearGradient
          colors={[BLUE_DEEP, BLUE]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  knob: {
    flex: 1,
    alignItems: "center",
    gap: 6,
  },
  label: {
    fontFamily: font.light,
    fontSize: 10,
    letterSpacing: 1.2,
    color: INK,
    textTransform: "lowercase",
  },
  dial: {
    width: DIAL_SIZE,
    height: DIAL_SIZE,
    borderRadius: DIAL_SIZE / 2,
    borderWidth: 1,
    borderColor: METAL.dialBorder,
    backgroundColor: METAL.metal1,
    position: "relative",
    shadowColor: METAL.field,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.7,
    shadowRadius: 8,
    elevation: 6,
  },
  dialFill: {
    ...StyleSheet.absoluteFill,
    borderRadius: DIAL_SIZE / 2,
  },
  svgWrap: {
    position: "absolute",
    top: -7,
    left: -7,
    width: SVG_SIZE,
    height: SVG_SIZE,
    transform: [{ rotate: "-135deg" }],
  },
  cap: {
    position: "absolute",
    top: 18,
    left: 18,
    right: 18,
    bottom: 18,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: METAL.capRim,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  capFill: {
    ...StyleSheet.absoluteFill,
    borderRadius: 24,
  },
  readout: {
    fontFamily: font.mono,
    fontSize: 9.5,
    color: INK,
    textShadowColor: BLUE,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 8,
  },
  needleOrbit: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
  },
  needle: {
    marginTop: 3,
    width: 3,
    height: 16,
    borderRadius: 2,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.95,
    shadowRadius: 8,
  },
  sub: {
    fontFamily: font.thin,
    fontSize: 9,
    color: SLATE,
    textTransform: "lowercase",
  },
  meter: {
    height: 8,
    borderRadius: 99,
    backgroundColor: BLUE_DEEP,
    borderWidth: 1,
    borderColor: METAL.coreBorder,
    overflow: "hidden",
    marginTop: 10,
  },
  meterFillWrap: {
    height: "100%",
    shadowColor: BLUE,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 10,
  },
});

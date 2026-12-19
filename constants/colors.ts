/**
 * Looplayer colour system — Moonpond Blue-Glow Metallic Control Panel Directive
 *
 * Canonical tokens from skills/moonpond-design-directive/SKILL.md:
 *   Field           #07090d
 *   Panel           #14171c
 *   Metals          #3d4445 · #232b2e · #141a1d · #10141a
 *   Border / Dial   #333842 · #46525a · #2c3436 · #0e1420
 *   Screws / Bone   #f2efe9 · #7a7065 · #384344
 *   Blue Family     #6fb4ce (blue) · #0e3b6e (blue-deep) · #9ec3c7 (ink) · #527d7e (slate) · #cfe6ee (on-text)
 *   8-Chip Ring     #0c7c66 · #527d7e · #9ec3c7 · #c6ba38 · #7b6926 · #d1382c · #f2a488 · #7a7065
 */

export const BLUE = "#6fb4ce" as const;
export const BLUE_DEEP = "#0e3b6e" as const;
export const INK = "#9ec3c7" as const;
export const SLATE = "#527d7e" as const;
export const ON_TEXT = "#cfe6ee" as const;

/** Exact 8-chip deterministic rotation ring for non-master controls & layers. */
export const ROT = [
  "#0c7c66",
  "#527d7e",
  "#9ec3c7",
  "#c6ba38",
  "#7b6926",
  "#d1382c",
  "#f2a488",
  "#7a7065",
] as const;

export const METAL = {
  field: "#07090d",
  panel: "#14171c",
  metal0: "#3d4445",
  metal1: "#232b2e",
  metal2: "#141a1d",
  metal3: "#10141a",
  dialShadow: "#0e1420",
  cap: "#2c3436",
  border: "#333842",
  screwShadow: "#384344",
  dialBorder: "#46525a",
  bone: "#f2efe9",
  screwMid: "#7a7065",
  line: "rgba(111,180,206,0.35)",
  cobaltWashTop: "rgba(14,59,110,0.28)",
  cobaltWashClear: "rgba(14,59,110,0)",
  boneHighlight: "rgba(242,239,233,0.14)",
  coreBg: "rgba(0,0,0,0.35)",
  coreBorder: "rgba(255,255,255,0.08)",
  capRim: "rgba(82,125,126,0.4)",
} as const;

/**
 * Deterministic layer chip resolver:
 * Master (layerIndex === 0) holds BLUE (#6fb4ce); non-masters rotate ROT in declaration order.
 */
export function layerChipColor(layerIndex: number): string {
  if (layerIndex <= 0) return BLUE;
  return ROT[(layerIndex - 1) % ROT.length];
}

const palette = {
  /* Surfaces */
  background:          METAL.field,
  panel:               METAL.panel,
  card:                METAL.coreBg,
  cardAlt:             METAL.metal2,
  muted:               "rgba(14,59,110,0.28)",
  border:              METAL.border,
  line:                METAL.line,

  /* Text — strictly blue-family (zero pure white, zero black text) */
  foreground:          INK,
  mutedForeground:     SLATE,
  onDark:              ON_TEXT,

  /* Accents — strictly from allowed blue-glow palette */
  primary:             BLUE,
  primaryForeground:   METAL.metal3,
  secondary:           "#0c7c66",
  secondaryForeground: ON_TEXT,
  accent:              "#c6ba38",
  accentForeground:    METAL.metal3,

  /* Recording & Armed states (chips from ROT: #c6ba38 armed, #0c7c66 triggered, #d1382c record) */
  armedYellow:         "#c6ba38",
  triggeredGreen:      "#0c7c66",
  recordRed:           "#d1382c",

  /* Waveform */
  waveActive:          INK,
  waveInactive:        "rgba(82,125,126,0.24)",

  /* Overlays */
  overlay:             "rgba(7,9,13,0.86)",
  overlayLight:        "rgba(14,59,110,0.22)",
};

const darkPalette = {
  ...palette,
};

const colors = {
  light: palette,
  dark: darkPalette,
  radius: 18,
};

export default colors;

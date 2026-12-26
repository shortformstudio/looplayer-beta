import { Platform } from "react-native";

/**
 * Looplayer typography — Avenir lowercase (regular or ultra-thin glowing)
 *
 * iOS:     Avenir Next (system font, always available)
 * Web:     'Avenir Next', 'Avenir', sans-serif
 * Android: Best-match system equivalents
 */
const AVENIR_REGULAR = Platform.select({
  ios: "AvenirNext-Regular",
  web: "'Avenir Next', 'Avenir', sans-serif",
  default: "sans-serif",
}) as string;

const AVENIR_ULTRA_THIN = Platform.select({
  ios: "AvenirNext-UltraLight",
  web: "'Avenir Next', 'Avenir', sans-serif",
  default: "sans-serif-thin",
}) as string;

export const font = {
  thin: AVENIR_ULTRA_THIN,
  light: AVENIR_ULTRA_THIN,
  medium: AVENIR_REGULAR,
  demi: AVENIR_REGULAR,
  mono: AVENIR_REGULAR,
};

/** Subtle cyan glow for ultra-thin Avenir display/title text */
export const glowText = {
  textShadowColor: "rgba(111, 180, 206, 0.65)",
  textShadowOffset: { width: 0, height: 0 },
  textShadowRadius: 10,
};

/** Crisp, readable tracking */
export const tracking = {
  wide: 1.2,
  normal: 0.4,
  tight: -0.2,
};

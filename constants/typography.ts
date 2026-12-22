import { Platform } from "react-native";

/**
 * Looplayer typography — ultra-light editorial
 *
 * iOS:     Avenir Next (system font, always available)
 * Android: Best-match system equivalents
 */
export const font = {
  thin:   Platform.OS === "ios" ? "AvenirNext-Regular"    : "sans-serif",
  light:  Platform.OS === "ios" ? "AvenirNext-Regular"    : "sans-serif",
  medium: Platform.OS === "ios" ? "AvenirNext-Medium"     : "sans-serif-medium",
  demi:   Platform.OS === "ios" ? "AvenirNext-DemiBold"   : "sans-serif-medium",
  mono:   Platform.OS === "ios" ? "Menlo"                 : "monospace",
};

/** Crisp, readable tracking */
export const tracking = {
  wide:   1.2,
  normal: 0.4,
  tight: -0.2,
};

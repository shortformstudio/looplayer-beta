import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import React, { useEffect } from "react";
import { Platform } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LoopProvider } from "@/context/LoopContext";
import { installDeviceErrorTrap } from "@/utils/deviceErrorTrap";

// Dev-only: forward uncaught errors to Metro under [device-error] so the
// error-inbox watcher captures them without a screenshot relay.
installDeviceErrorTrap();

// Typography: Avenir Next Ultra Thin is a built-in iOS system font —
// no font loading step needed. Android falls back to sans-serif-thin.

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const style = document.createElement("style");
    style.textContent = `
      body { background-color: #07090d; color: #9ec3c7; }
      *:focus-visible { outline: 1px solid #6fb4ce; outline-offset: 3px; }
      *:focus:not(:focus-visible) { outline: none; }
      @media (prefers-reduced-motion: reduce) { * { transition: none !important; animation-duration: 0.01ms !important; } }
    `;
    document.head.appendChild(style);
    return () => { style.remove(); };
  }, []);

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <LoopProvider>
          <GestureHandlerRootView style={{ flex: 1 }}>
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            </Stack>
          </GestureHandlerRootView>
        </LoopProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}

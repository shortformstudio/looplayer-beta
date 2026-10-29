/**
 * LooplayerEngine — the native 5-track render engine (deliberation 08).
 *
 * JS face of the custom native module. Both functions requireNativeModule
 * lazily so the web bundle never touches the native bridge; a null return
 * degrades to manifest staging in utils/export-clips.ts. The clock half of
 * the same module (audioNowMs / startTimeline / onLoopBoundary) is reached
 * through lib/nativeClock.ts, which anchors its readings into the js domain.
 */

export interface EngineCapabilities {
  /** full = 5-track mix with windows + volumes */
  audioMix: "full" | "none";
  /** full = 5-track opacity composite · root-only = root video passthrough */
  videoComposite: "full" | "root-only" | "none";
}

export interface EngineRenderResult {
  /** Output file URI (file:// on native). */
  uri: string;
  durationMs: number;
}

async function getModule(): Promise<{
  getCapabilities: () => Promise<EngineCapabilities>;
  renderComposition: (manifestJson: string) => Promise<EngineRenderResult>;
} | null> {
  try {
    const { requireNativeModule } = await import("expo-modules-core");
    return requireNativeModule("LooplayerEngine");
  } catch {
    return null;
  }
}

export async function renderCompositionNative(
  manifestJson: string
): Promise<EngineRenderResult | null> {
  const mod = await getModule();
  if (!mod) return null;
  try {
    return await mod.renderComposition(manifestJson);
  } catch {
    return null;
  }
}

/**
 * nativeClock — the master clock's read head.
 *
 * Looplayer's phase math (epoch, modulo position, PLL nudge) runs in one
 * monotonic domain. On device that domain should be the audio hardware's,
 * so that a boundary scheduled by the module and a boundary read by JS are
 * measured by the same tick source:
 *   • ios     — mach_absolute_time (the domain AVAudioTime.hostTime uses)
 *   • android — System.nanoTime (CLOCK_MONOTONIC, the AudioTimestamp domain)
 *   • web/go  — performance.now(), unchanged behaviour
 *
 * continuity rule: the native reading is re-anchored into the performance.now()
 * domain once, at first successful read. every consumer — including any code
 * still calling performance.now() directly — stays in one domain, and a
 * later native failure can fall back without a phase jump.
 */

export interface LoopBoundaryEvent {
  /** when the native scheduler intended to fire (host domain + anchor) */
  intendedAtMs: number;
  /** when it actually fired */
  firedAtMs: number;
  /** firedAtMs − intendedAtMs, measured, never assumed */
  latenessMs: number;
  /** the loop boundary the warning points at */
  boundaryMs: number;
  /** master position at fire time */
  positionMs: number;
}

interface ClockModule {
  audioNowMs: () => number;
  startTimeline: (
    masterDurationMs: number,
    epochMs: number,
    warningLeadMs: number
  ) => Promise<void>;
  syncTimeline: (masterDurationMs: number, epochMs: number) => Promise<void>;
  stopTimeline: () => Promise<void>;
  addListener: (
    event: "onLoopBoundary",
    listener: (event: LoopBoundaryEvent) => void
  ) => { remove: () => void };
}

export interface NativeClockStatus {
  /** the module resolved and its clock read has succeeded at least once */
  active: boolean;
  /** js fallback engaged — Expo Go, web, or a failed native read */
  reason: "active" | "no-module" | "read-failed";
}

function jsNowMs(): number {
  const perf = (globalThis as { performance?: { now?: () => number } })
    .performance;
  if (perf && typeof perf.now === "function") return perf.now();
  return Date.now();
}

let cachedModule: ClockModule | null | undefined;
let nativeOffsetMs: number | null = null;
let status: NativeClockStatus = { active: false, reason: "no-module" };
let warned = false;

function resolveModule(): ClockModule | null {
  if (cachedModule !== undefined) return cachedModule;
  try {
    // require() keeps the failure local: on web and in Expo Go the module
    // is absent and we must land in the js fallback, not throw.
    const core = require("expo-modules-core") as {
      requireNativeModule?: (name: string) => unknown;
    };
    const candidate = core.requireNativeModule?.("LooplayerEngine") as
      | ClockModule
      | undefined;
    cachedModule =
      candidate && typeof candidate.audioNowMs === "function"
        ? candidate
        : null;
  } catch {
    cachedModule = null;
  }
  return cachedModule ?? null;
}

function fail(reason: NativeClockStatus["reason"]) {
  status = { active: false, reason };
  cachedModule = null;
  nativeOffsetMs = null;
  if (!warned) {
    warned = true;
    console.warn(`[nativeClock] falling back to performance.now(): ${reason}`);
  }
}

/** Freeze module resolution once — the domain must not change mid-session. */
export function getNativeClockStatus(): NativeClockStatus {
  const mod = resolveModule();
  if (!mod) return { active: false, reason: "no-module" };
  if (status.active) return status;
  if (ensureOffset() !== null) {
    status = { active: true, reason: "active" };
  }
  return status;
}

/** js domain → host domain. The anchor is taken on first successful read, so
 *  a timeline armed before the first clock read still lands on the right
 *  side of the conversion. */
function toNativeDomain(jsMs: number): number {
  return jsMs - (ensureOffset() ?? 0);
}

function ensureOffset(): number | null {
  if (nativeOffsetMs !== null) return nativeOffsetMs;
  const mod = resolveModule();
  if (!mod) return null;
  try {
    const host = mod.audioNowMs();
    if (!Number.isFinite(host)) throw new Error("non-finite native clock");
    nativeOffsetMs = jsNowMs() - host;
    return nativeOffsetMs;
  } catch {
    fail("read-failed");
    return null;
  }
}

/**
 * Monotonic milliseconds for all phase math. Native-host reading, anchored
 * into the js domain; performance.now() when no module is present.
 */
export function clockNowMs(): number {
  const mod = resolveModule();
  if (!mod) return jsNowMs();
  try {
    const host = mod.audioNowMs();
    if (!Number.isFinite(host)) throw new Error("non-finite native clock");
    if (nativeOffsetMs === null) nativeOffsetMs = jsNowMs() - host;
    return host + nativeOffsetMs;
  } catch {
    fail("read-failed");
    return jsNowMs();
  }
}

/**
 * Arm the native boundary scheduler: one warning per loop at
 * `boundary − warningLeadMs`, emitted on the host clock. A no-op where the
 * module is absent, so web keeps its existing behaviour exactly.
 *
 * `epochMs` is supplied in the js domain and converted here — native math
 * must live in the host domain or the two clocks drift apart by the anchor.
 */
export function startNativeTimeline(
  masterDurationMs: number,
  epochMs: number,
  warningLeadMs: number
): void {
  const mod = resolveModule();
  if (!mod || !(masterDurationMs > 0)) return;
  mod.startTimeline(masterDurationMs, toNativeDomain(epochMs), warningLeadMs).catch(() => {
    fail("read-failed");
  });
}

/** Re-anchor the native timeline after a seek, pause, or epoch nudge. */
export function syncNativeTimeline(
  masterDurationMs: number,
  epochMs: number
): void {
  const mod = resolveModule();
  if (!mod || !(masterDurationMs > 0)) return;
  mod.syncTimeline(masterDurationMs, toNativeDomain(epochMs)).catch(() => {
    fail("read-failed");
  });
}

export function stopNativeTimeline(): void {
  const mod = resolveModule();
  if (!mod) return;
  mod.stopTimeline().catch(() => {
    fail("read-failed");
  });
}

/** Subscribe to native boundary warnings; returns a no-op unsubscribe where
 *  the module is absent. Event timestamps arrive in the host domain and are
 *  converted back to the js domain — `latenessMs` is a delta and stays put. */
export function subscribeLoopBoundaries(
  cb: (event: LoopBoundaryEvent) => void
): () => void {
  const mod = resolveModule();
  if (!mod) return () => {};
  const sub = mod.addListener("onLoopBoundary", (raw) => {
    const offset = nativeOffsetMs ?? 0;
    cb({
      ...raw,
      intendedAtMs: raw.intendedAtMs + offset,
      firedAtMs: raw.firedAtMs + offset,
      boundaryMs: raw.boundaryMs + offset,
    });
  });
  return () => sub.remove();
}

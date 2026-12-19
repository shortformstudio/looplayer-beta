import { Loop } from "@/context/LoopContext";
import { createVideoPlayer, VideoView } from "expo-video";
import type { VideoPlayer } from "expo-video";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useLoopClock, nowMs } from "@/context/LoopClockProvider";
import { attachLayer, detachLayer, dipLayer, ensureGraph, setLayerFx } from "@/utils/webAudioGraph";
import { stopWebMix, syncWebMix } from "@/utils/webMixEngine";
import { rateCorrection, phaseErrorMs, shouldBend } from "@/lib/clockMatrix";
import { pollUntil } from "@/utils/poll";

const clampRate = (r: number) => Math.max(0.25, Math.min(2, r));
const clampVolume = (v: number) => Math.max(0, Math.min(1, v));

const SEEK_LEAD_MS = 150;
const RESYNC_EVERY_N_LOOPS = 30;
/** Quick clip fade — each layer fades in on mount/kickoff and toward its
 *  target opacity on solo/mute/pause. No other video effects: the stack
 *  stays a clean modular composite for downstream processing. */
const FADE_MS = 200;

interface VideoLayerProps {
  loop: Loop;
  isPlaying: boolean;
  opacity: number;
  volume: number;
  zIndex: number;
  rate?: number;
  /** If set, seek to this master-loop-relative position on mount (ms from master loop start). */
  masterPositionMs?: number;
  /** Take nonce — changes every time a take lands so all layers
   *  re-kickoff together from the restarted master epoch. */
  syncKey?: number;
  /** Web audio-first engine owns this layer's sound (muted picture head).
   *  False for pending previews and all native layers. */
  engineAudio?: boolean;
}

function VideoLayer({ loop, isPlaying, opacity, zIndex, volume, rate = 1, masterPositionMs, syncKey, engineAudio = false }: VideoLayerProps) {
  const playerRef = useRef<VideoPlayer | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seekingRef = useRef(false);
  const epochRef = useRef<number>(0);
  const activeRef = useRef(false);
  const loopCountRef = useRef(0);
  const trimRef = useRef<{ start: number; len: number } | null>(null);
  // Audio-first drift trim — per-layer playbackRate multiplier bending
  // each layer toward the master phase (±0.5%, inaudible). Recomputed at
  // every boundary; reset on fresh seeks.
  const effRateRef = useRef(1);
  const [, setReady] = useState(false);
  const clock = useLoopClock();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any — reanimated 4.7
  // types the animated host ref narrowly; this ref doubles as the web
  // measure handle (see below), so it stays untyped.
  const wrapRef = useRef<any>(null);
  // Clip fade state — starts at 0 so no stale first frame ever flashes;
  // kickoff fades in after the seek lands, later changes animate below.
  // Reanimated shared value (not RN Animated): the RN timing driver throws
  // "cannot add new property _tracking" on device and aborts kickoff
  // before the resync timers schedule — the uncaught rejection in 2.0.
  const fadeOpacity = useSharedValue(0);
  const fadeStyle = useAnimatedStyle(() => ({ opacity: fadeOpacity.value }));
  const opacityRef = useRef(opacity);
  opacityRef.current = opacity;
  const kickedRef = useRef(false);
  // Drag-storm collapse — envelope drags retrigger this effect up to 60x/s.
  // Successive trim-only moves inside 350ms rebuild timers and re-anchor
  // on settle instead of seek-storming the player into silence.
  const pendingRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastKickRef = useRef(0);
  const lastKeyRef = useRef("");
  const lastTrimKeyRef = useRef("");
  const [settle, setSettle] = useState(0);

  // Hybrid routing (deliberation 03): on web, route this layer's video
  // element into the shared audio graph once the element exists. Skipped
  // for engine-owned layers — the buffer mix is their only route, and
  // attaching as well would double the audio.
  useEffect(() => {
    if (Platform.OS !== "web" || engineAudio) return;
    let tries = 0;
    const iv = setInterval(() => {
      tries += 1;
      const root = wrapRef.current as unknown as HTMLElement | null;
      if (!root) return;
      const el = root.querySelector?.<HTMLVideoElement>("video") ?? null;
      if (el) {
        clearInterval(iv);
        attachLayer(loop.id, el);
        setLayerFx(loop.id, loop.fx ?? null);
      } else if (tries > 12) {
        clearInterval(iv);
      }
    }, 150);
    return () => {
      clearInterval(iv);
      detachLayer(loop.id);
    };
  }, [loop.id]);

  // Track fx follows the layer's preset (deliberation 13).
  // Skipped for engine-owned layers — the engine applies fx to the mix.
  useEffect(() => {
    if (Platform.OS === "web" && !engineAudio) setLayerFx(loop.id, loop.fx ?? null);
  }, [loop.id, loop.fx, engineAudio]);

  useEffect(() => {
    const p = createVideoPlayer({ uri: loop.videoUri });
    p.loop = false;
    p.muted = false;
    p.volume = clampVolume(volume);
    p.playbackRate = clampRate(rate);
    playerRef.current = p;
    setReady(true);
    return () => {
      activeRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      if (pendingRef.current) {
        clearTimeout(pendingRef.current);
        pendingRef.current = null;
      }
      try {
        p.pause();
        p.release();
      } catch {}
      playerRef.current = null;
    };
  }, [loop.videoUri]);

  useEffect(() => {
    const p = playerRef.current;
    if (!p) return;
    if (engineAudio && Platform.OS === "web") {
      // Muted picture head — the buffer mix owns this layer's sound.
      try {
        p.muted = true;
      } catch {}
      p.playbackRate = clampRate(rate) * effRateRef.current;
      return;
    }
    p.volume = clampVolume(volume);
    p.playbackRate = clampRate(rate) * effRateRef.current;
  }, [volume, rate, engineAudio]);

  useEffect(() => {
    const p = playerRef.current;
    if (timerRef.current) clearTimeout(timerRef.current);
    activeRef.current = false;
    if (pendingRef.current) {
      clearTimeout(pendingRef.current);
      pendingRef.current = null;
    }

    if (!isPlaying || !p) {
      if (p) {
        try {
          p.pause();
        } catch {}
      }
      return;
    }

    const loopLen = loop.endTrim - loop.startTrim;
    if (loopLen <= 0) return;

    const clampedRate = clampRate(rate);
    const realLoopLen = loopLen / clampedRate;

    // Live envelope retime: small trim deltas keep the audio rolling without
    // a restart (the next boundary resync re-anchors). Big moves or a fresh
    // mount take the full kickoff with a seek.
    const prevTrim = trimRef.current;
    const gentle =
      prevTrim !== null &&
      Math.abs(prevTrim.start - loop.startTrim) <= 500 &&
      Math.abs(prevTrim.len - loopLen) <= 500;
    trimRef.current = { start: loop.startTrim, len: loopLen };

    activeRef.current = true;
    loopCountRef.current = 0;

    const kickoff = async () => {
      try {
        // Resume the shared audio graph (autoplay policy: this runs on a
        // user-gesture path) before audio starts flowing.
        if (Platform.OS === "web") ensureGraph();
        // Wait for the player to be seekable first — setting currentTime
        // on a loading native player is silently dropped, which lands the
        // layer at the wrong offset until something re-kickoffs it.
        // Bails fast; the fallback below is the previous behaviour.
        await pollUntil(() => {
          const st = (p as unknown as { status?: string }).status;
          return st === "readyToPlay" || st === "error" || st === undefined;
        }, 2000, 60);
        if (!activeRef.current) return;
        // Fade out first so the re-seek never flashes a stale frame.
        fadeOpacity.value = 0;
        if (!gentle) {
          // Fresh clock read at kickoff — the render-time prop may predate
          // a master epoch restart, which would land this layer mid-cycle
          // while its siblings start at the head.
          const freshPos = clock.getPlaybackPosition();
          const posMs = freshPos ?? masterPositionMs;
          // If a master position is provided, seek into the correct spot in this
          // loop's phrase so the new layer is time-aligned with existing layers.
          let seekMs = loop.startTrim;
          if (posMs != null && loopLen > 0) {
            const offset = ((posMs % loopLen) + loopLen) % loopLen;
            seekMs = loop.startTrim + offset;
          }
          p.currentTime = seekMs / 1000;
          // Fresh seek, fresh trim — stale rate bends belong to the old anchor.
          effRateRef.current = 1;
          try {
            p.playbackRate = clampedRate;
          } catch {}
        }
        p.play();
        kickedRef.current = true;
        lastKickRef.current = nowMs();
        fadeOpacity.value = withTiming(opacityRef.current, { duration: FADE_MS });
      } catch {
        if (!activeRef.current) return;
        // Best effort: a dropped seek must not silence the layer — resume
        // from the current position and let the boundary resync re-anchor.
        try {
          p.play();
        } catch {}
        kickedRef.current = true;
        lastKickRef.current = nowMs();
        fadeOpacity.value = withTiming(opacityRef.current, { duration: FADE_MS });
        epochRef.current = nowMs();
        scheduleNext(1);
        return;
      }
      if (!activeRef.current) return;
      epochRef.current = nowMs();
      scheduleNext(1);
    };

    const scheduleNext = (n: number) => {
      if (!activeRef.current) return;

      loopCountRef.current = n;
      // Effective loop length follows the drift trim — corrected layers
      // schedule on corrected time, so boundaries track the master.
      const effLen = realLoopLen / effRateRef.current;
      if (n % RESYNC_EVERY_N_LOOPS === 0) {
        epochRef.current = nowMs() - n * effLen;
      }

      const nextBoundary = epochRef.current + n * effLen;
      const delay = Math.max(0, nextBoundary - SEEK_LEAD_MS - nowMs());

      timerRef.current = setTimeout(async () => {
        if (!activeRef.current) return;
        if (!seekingRef.current) {
          seekingRef.current = true;
          try {
            // All-layer drift trim (audio-first): sample each layer's
            // media phase against the master and bend playbackRate ±0.5%
            // — smooth and convergent where seeks glitch. The root steers
            // the master clock instead (decoupled hierarchy, no chasing).
            // A stalled clip carries no information; skip it.
            const mediaMs = (p.currentTime ?? 0) * 1000;
            if (mediaMs < loop.endTrim - 120) {
              const mediaPhase = (((mediaMs - loop.startTrim) % loopLen) + loopLen) % loopLen;
              const masterPos = clock.getPlaybackPosition();
              if (masterPos !== null) {
                // signed error, positive when the media is BEHIND the master
                // → bend the layer faster; the root steers the clock back.
                const err = phaseErrorMs(mediaPhase, masterPos, loopLen);
                if (loop.layerIndex === 0) {
                  if (!(engineAudio && Platform.OS === "web")) {
                    clock.nudgePhase(err);
                  }
                  effRateRef.current = 1;
                } else if (!shouldBend(err)) {
                  effRateRef.current = 1;
                } else {
                  effRateRef.current = rateCorrection(err, loopLen);
                }
                try {
                  p.playbackRate = clampedRate * effRateRef.current;
                } catch {
                  /* rate unsupported — boundary seek still anchors */
                }
              }
            }
            // Mask the loop seam: a short gain dip around this resync hides
            // the re-attack click (no-op when the graph isn't routing).
            // Skipped for engine-owned layers — buffer voices never seek,
            // so there is no click to mask and the dip would pulse the mix.
            if (!(engineAudio && Platform.OS === "web")) {
              if (Platform.OS === "web") {
                dipLayer(loop.id);
                p.currentTime = loop.startTrim / 1000;
              } else {
                // Native iOS/Android seam micro-fade: briefly attenuate player volume
                // across the AVPlayer/ExoPlayer seek to suppress hard-cut boundary clicks.
                const targetVol = clampVolume(volume);
                try {
                  if (targetVol > 0.05) p.volume = targetVol * 0.25;
                } catch {}
                p.currentTime = loop.startTrim / 1000;
                setTimeout(() => {
                  try {
                    if (activeRef.current) p.volume = clampVolume(volume);
                  } catch {}
                }, 14);
              }
            } else {
              p.currentTime = loop.startTrim / 1000;
            }
          } catch {
            seekingRef.current = false;
            scheduleNext(n + 1);
            return;
          }
          seekingRef.current = false;
        }
        scheduleNext(n + 1);
      }, delay);
    };

    // Collapse envelope-drag storms: when only the trim moved within
    // 350ms of the last kickoff, the audio is already correct — rebuild
    // the boundary timers from here and re-anchor once the drag goes
    // quiet instead of seek-storming the player into silence.
    const now = nowMs();
    const key = `${isPlaying}|${rate}|${syncKey ?? 0}|${settle}`;
    const trimKey = `${loop.startTrim}|${loop.endTrim}`;
    if (
      lastKeyRef.current === key &&
      lastTrimKeyRef.current !== trimKey &&
      now - lastKickRef.current < 350
    ) {
      if (pendingRef.current) clearTimeout(pendingRef.current);
      activeRef.current = true;
      loopCountRef.current = 0;
      epochRef.current = now;
      scheduleNext(1);
      pendingRef.current = setTimeout(() => {
        pendingRef.current = null;
        setSettle((n) => n + 1);
      }, 350);
      return () => {
        activeRef.current = false;
        if (timerRef.current) clearTimeout(timerRef.current);
        if (pendingRef.current) {
          clearTimeout(pendingRef.current);
          pendingRef.current = null;
        }
      };
    }
    lastKeyRef.current = key;
    lastTrimKeyRef.current = trimKey;

    kickoff();

    return () => {
      activeRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      if (pendingRef.current) {
        clearTimeout(pendingRef.current);
        pendingRef.current = null;
      }
    };
    // syncKey re-kickoffs every layer when a take lands (restart-together);
    // settle re-runs the effect once a drag storm goes quiet.
  }, [isPlaying, loop.startTrim, loop.endTrim, rate, syncKey, settle]);

  // Fade toward the target opacity on solo/mute/pause — mount and
  // re-kickoff fades are driven explicitly by kickoff above.
  useEffect(() => {
    if (!kickedRef.current) return;
    fadeOpacity.value = withTiming(isPlaying ? opacity : 0, { duration: FADE_MS });
  }, [opacity, isPlaying, fadeOpacity]);

  return (
    <Animated.View ref={wrapRef} style={[StyleSheet.absoluteFill, { zIndex }, fadeStyle]}>
      {playerRef.current ? (
        <VideoView
          player={playerRef.current}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          nativeControls={false}
        />
      ) : null}
    </Animated.View>
  );
}

interface VideoStackProps {
  loops: Loop[];
  isPlaying: boolean;
  volume?: number;
  soloedId?: string | null;
  rate?: number;
  /** URI of a pending (unconfirmed) recording to preview during trimming/browsing. */
  pendingUri?: string | null;
  /** Start/end trim for the pending preview playback (ms). */
  pendingTrim?: [number, number] | null;
  /** Current master-loop playback position (ms). Passed to new layers so they
   *  seek to the right spot in the loop phrase on mount. */
  masterPositionMs?: number;
  /** Master loop length (ms) — the web mix engine schedules against it. */
  masterDuration?: number | null;
  /** Take nonce — bumped every time a take lands so the whole stack
   *  re-kickoffs together from the restarted epoch. */
  syncKey?: number;
  /** When true, no video layers are mounted on web — Web Audio drives all voices directly. */
  audioOnly?: boolean;
}

export default function VideoStack({
  loops,
  isPlaying,
  volume: globalVolume = 1,
  soloedId = null,
  rate = 1,
  pendingUri = null,
  pendingTrim = null,
  masterPositionMs = undefined,
  masterDuration = null,
  syncKey = 0,
  audioOnly = false,
}: VideoStackProps) {
  const clock = useLoopClock();
  const onWeb = Platform.OS === "web";

  // Per-layer mix gains (mute/solo applied; master rides separately).
  const mixVolumes = useMemo(() => {
    const m = new Map<string, number>();
    for (const loop of loops) {
      const silenced = loop.muted || (soloedId !== null && soloedId !== loop.id);
      m.set(loop.id, silenced ? 0 : (loop.volume ?? 1));
    }
    return m;
  }, [loops, soloedId]);

  // Web audio-first mix: reconcile the single-clock buffer engine with
  // the requested stack. Voices persist across renders; structural diffs
  // inside the engine restart only what changed.
  useEffect(() => {
    if (!onWeb) return;
    if (loops.length === 0) {
      stopWebMix();
      return;
    }
    syncWebMix({
      loops,
      masterDuration,
      playing: isPlaying,
      volumes: mixVolumes,
      masterVolume: globalVolume,
      getTimeline: () => clock.getTimeline(),
    });
  });

  // Unmount parking — never leave voices playing past the stack.
  useEffect(() => {
    if (!onWeb) return;
    return () => stopWebMix();
  }, [onWeb]);

  if (loops.length === 0 && !pendingUri) return null;

  // Fake a Loop-shaped object for the pending preview so VideoLayer can
  // play it with the same seek/loop machinery.
  const pendingLoop: Loop | null = pendingUri
    ? {
        id: "__pending__",
        videoUri: pendingUri,
        duration: pendingTrim ? (pendingTrim[1] - pendingTrim[0]) : 0,
        startTrim: pendingTrim?.[0] ?? 0,
        endTrim: pendingTrim?.[1] ?? 0,
        waveformData: [],
        layerIndex: 0,
        volume: 1,
        muted: false,
        videoOpacity: 0.85,
        fullRecordingUri: pendingUri,
        fullRecordingDuration: pendingTrim ? (pendingTrim[1] - pendingTrim[0]) : 0,
        bracketStartMs: pendingTrim?.[0] ?? 0,
      }
    : null;

  const showPending = pendingLoop && loops.length === 0;
  const skipWebVideoDom = onWeb && audioOnly;

  return (
    <View style={StyleSheet.absoluteFill}>
      {!skipWebVideoDom && loops.map((loop, i) => {
        const isSilenced =
          loop.muted || (soloedId !== null && soloedId !== loop.id);
        const effectiveVolume = isSilenced ? 0 : (loop.volume ?? 1) * globalVolume;
        const effectiveOpacity = isSilenced && soloedId !== null
          ? (loop.videoOpacity ?? 1) * 0.35
          : (loop.videoOpacity ?? 1);

        return (
          <VideoLayer
            key={loop.id}
            loop={loop}
            isPlaying={isPlaying}
            opacity={effectiveOpacity}
            zIndex={i + 1}
            volume={effectiveVolume}
            rate={rate}
            masterPositionMs={masterPositionMs}
            syncKey={syncKey}
            engineAudio={onWeb}
          />
        );
      })}
      {/* Pending-take preview: plays during trimming/browsing so the user
          hears the recorded take before confirming the trim. */}
      {showPending && pendingLoop && (
        <VideoLayer
          key="pending-preview"
          loop={pendingLoop}
          isPlaying={isPlaying}
          opacity={0.85}
          zIndex={loops.length + 1}
          volume={globalVolume}
          rate={rate}
        />
      )}
    </View>
  );
}

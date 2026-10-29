import { useEffect, useRef, useState } from "react";
import { createVideoPlayer } from "expo-video";
import type { VideoPlayer } from "expo-video";
import type { MutableRefObject } from "react";

interface PreviewListener {
  addListener: (
    ev: string,
    cb: (data: { isPlaying?: boolean; currentTime?: number }) => void
  ) => { remove: () => void };
}

interface UsePreviewPlayerOptions {
  uri: string | null;
  volume?: number;
  autoplay?: boolean;
  onPlayingChange?: (isPlaying: boolean) => void;
  onTimeUpdate?: (currentMs: number, player: VideoPlayer) => void;
  /** Values that must remount the player when they change (mirrors the
   *  editors' previous dep arrays exactly). */
  extraDeps?: unknown[];
}

/**
 * Shared preview-player bootstrap for the bracket editors (TrimEditor,
 * TimelineBrowser, EnvelopeDock): create + playingChange/timeUpdate wiring
 * + pause/release teardown. Editors keep their own loop-back logic inside
 * onTimeUpdate, read live through a callback ref.
 */
export function usePreviewPlayer(
  playerRef: MutableRefObject<VideoPlayer | null>,
  {
    uri,
    volume = 1,
    autoplay = true,
    onPlayingChange,
    onTimeUpdate,
    extraDeps = [],
  }: UsePreviewPlayerOptions
) {
  const [isReady, setIsReady] = useState(false);
  const cbRef = useRef({ onPlayingChange, onTimeUpdate });
  cbRef.current = { onPlayingChange, onTimeUpdate };

  useEffect(() => {
    if (!uri) return;
    const p = createVideoPlayer({ uri });
    p.loop = false;
    p.muted = false;
    p.volume = volume;
    p.timeUpdateEventInterval = 0.05;
    const pc = p as unknown as PreviewListener;
    const subs: { remove: () => void }[] = [];
    subs.push(
      pc.addListener("playingChange", (d) => {
        if (typeof d.isPlaying === "boolean") cbRef.current.onPlayingChange?.(d.isPlaying);
      })
    );
    subs.push(
      pc.addListener("timeUpdate", (d) => {
        cbRef.current.onTimeUpdate?.((d.currentTime ?? 0) * 1000, p);
      })
    );
    playerRef.current = p;
    setIsReady(true);
    if (autoplay) {
      try {
        p.play();
      } catch {
        /* play failure surfaces via playingChange */
      }
    }
    return () => {
      subs.forEach((s) => {
        try {
          s.remove();
        } catch {}
      });
      try {
        p.pause();
        p.release();
      } catch {}
      if (playerRef.current === p) playerRef.current = null;
    };
    // extraDeps intentionally mirrors each editor's previous array. volume
    // stays create-time only — live volume rides each editor's own effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uri, autoplay, ...extraDeps]);

  return { isReady };
}

/**
 * ExportPanel — bottom sheet that materializes every layer's loop phrase as a
 * video clip (web: true trimmed re-record; native: full-take copy + share).
 * Each finished clip is saved/shared with a direct user gesture so browser
 * multi-download guards never swallow a file.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColors } from "@/hooks/useColors";
import { font, tracking } from "@/constants/typography";
import { formatTime as fmt } from "@/lib/loopModel";
import {
  exportAllClips,
  exportCompositeOnNative,
  exportCompositeOnWeb,
  exportCompositionWavOnWeb,
  exportProjectBundle,
  type CompositeClip,
  type ExportedClip,
} from "@/utils/export-clips";
import { EXPORT_LOOP_REPEATS, type ExportLoopRepeat } from "@/utils/spaceImpulse";
import type { Loop } from "@/context/LoopContext";
import { useLoops } from "@/context/LoopContext";

interface ExportPanelProps {
  visible: boolean;
  loops: Loop[];
  onClose: () => void;
}

/** Revoke every blob URL in a clip list — one home for the open/close/re-export sweeps. */
function revokeClipUrls(clips: { uri: string }[]): void {
  clips.forEach((c) => {
    if (c.uri.startsWith("blob:")) URL.revokeObjectURL(c.uri);
  });
}

export default function ExportPanel({ visible, loops, onClose }: ExportPanelProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { masterDuration, beatsPerLoop, setConfig } = useLoops();
  const isVideoSet = setConfig?.videoEnabled !== false;
  const hasActiveFx = loops.some(
    (l) => !l.muted && l.fx && l.fx.preset !== "dry" && (l.fx.mix ?? 0.45) > 0
  );

  // Social Loop Multiplier (1x master phrase, 4x social phrase, 8x extended reel/short)
  // Auto-defaults to 4x when a single master loop is shorter than 4 seconds so social uploads pass minimum duration!
  const [loopRepeat, setLoopRepeat] = useState<ExportLoopRepeat>(1);

  const [running, setRunning] = useState(false);
  const [bundleRunning, setBundleRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [clips, setClips] = useState<ExportedClip[]>([]);
  const [errors, setErrors] = useState<Record<number, string>>({});

  const [composite, setComposite] = useState<CompositeClip | null>(null);
  const [compositeRunning, setCompositeRunning] = useState(false);
  const [compositeError, setCompositeError] = useState<string | null>(null);

  // Final-phase audio mix — same deterministic render as the video
  // composite, delivered as a lossless wav download (web only).
  const [wav, setWav] = useState<CompositeClip | null>(null);
  const [wavRunning, setWavRunning] = useState(false);
  const [wavError, setWavError] = useState<string | null>(null);
  const wavRef = useRef<CompositeClip | null>(null);
  wavRef.current = wav;

  const clipsRef = useRef<ExportedClip[]>([]);
  clipsRef.current = clips;
  const compositeRef = useRef<CompositeClip | null>(null);
  compositeRef.current = composite;
  // Stale closure fix (G39): read loops from a ref updated per render.
  const loopsRef = useRef(loops);
  loopsRef.current = loops;

  // Fresh state each time the sheet opens
  useEffect(() => {
    if (visible) {
      setRunning(false);
      setProgress({ done: 0, total: 0 });
      // Revoke previous clips' blob URLs before clearing. (G41 fix.)
      revokeClipUrls(clipsRef.current);
      setClips([]);
      setErrors({});
      setCompositeRunning(false);
      setCompositeError(null);
      setWavRunning(false);
      setWavError(null);
      setLoopRepeat(masterDuration && masterDuration < 4000 ? 4 : 1);
    }
  }, [visible, masterDuration]);

  // Release exported blob URLs when the sheet closes
  useEffect(() => {
    if (!visible) {
      revokeClipUrls(clipsRef.current);
      setClips([]);
      if (compositeRef.current?.uri.startsWith("blob:")) {
        URL.revokeObjectURL(compositeRef.current.uri);
      }
      setComposite(null);
      if (wavRef.current?.uri.startsWith("blob:")) {
        URL.revokeObjectURL(wavRef.current.uri);
      }
      setWav(null);
    }
  }, [visible]);

  // Clear stale rendered composite/wav whenever the user changes the 1x / 4x / 8x loop multiplier
  const handleSelectRepeat = useCallback((next: ExportLoopRepeat) => {
    Haptics.selectionAsync();
    setLoopRepeat((prev) => {
      if (prev === next) return prev;
      if (compositeRef.current?.uri.startsWith("blob:")) {
        URL.revokeObjectURL(compositeRef.current.uri);
      }
      setComposite(null);
      setCompositeError(null);
      if (wavRef.current?.uri.startsWith("blob:")) {
        URL.revokeObjectURL(wavRef.current.uri);
      }
      setWav(null);
      setWavError(null);
      return next;
    });
  }, []);

  // debug exposure for observation helper / Playwright export probing
  useEffect(() => {
    if (typeof window !== "undefined") {
      (window as any).__looplayer_export = {
        composite,
        clips,
        wav,
        loopRepeat,
      };
    }
  }, [composite, clips, wav, loopRepeat]);

  const ordered = [...loops].sort((a, b) => a.layerIndex - b.layerIndex);

  const handleCompositeExport = useCallback(async () => {
    const currentLoops = loopsRef.current;
    if (compositeRunning || currentLoops.length === 0) return;
    if (!masterDuration) {
      setCompositeError("Record a loop first — the master tempo is unset.");
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCompositeRunning(true);
    setCompositeError(null);
    setComposite(null);
    try {
      // Web renders the sample-accurate composite; native stages the
      // deterministic composition manifest (deliberation 08 engine seam).
      const result =
        Platform.OS === "web"
          ? await exportCompositeOnWeb(currentLoops, masterDuration, loopRepeat)
          : await exportCompositeOnNative(currentLoops, masterDuration, loopRepeat);
      setComposite(result);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      setCompositeError(e instanceof Error ? e.message : "Composite export failed unexpectedly.");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setCompositeRunning(false);
    }
  }, [compositeRunning, masterDuration, loopRepeat]);

  const handleWavExport = useCallback(async () => {
    const currentLoops = loopsRef.current;
    if (wavRunning || currentLoops.length === 0) return;
    if (!masterDuration) {
      setWavError("Record a loop first — the master tempo is unset.");
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setWavRunning(true);
    setWavError(null);
    setWav(null);
    try {
      const result =
        Platform.OS === "web"
          ? await exportCompositionWavOnWeb(currentLoops, masterDuration, loopRepeat)
          : await exportCompositeOnNative(currentLoops, masterDuration, loopRepeat);
      setWav(result);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      setWavError(e instanceof Error ? e.message : "Audio export failed unexpectedly.");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setWavRunning(false);
    }
  }, [wavRunning, masterDuration, loopRepeat]);

  // Dual-context delivery (deliberation 12): the share gesture hands off ONE
  // consumable file — the rendered composite when the engine produced one,
  // the master track (root layer) when native fell back to staging.
  const handleSaveComposite = async (clip: CompositeClip) => {
    Haptics.selectionAsync();
    if (Platform.OS === "web") {
      const anchor = document.createElement("a");
      anchor.href = clip.uri;
      anchor.download = clip.fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      return;
    }
    try {
      const Sharing = await import("expo-sharing");
      if (!(await Sharing.isAvailableAsync())) {
        setCompositeError("Sharing is not available on this device.");
        return;
      }
      if (clip.mimeType === "application/json") {
        // Engine absent (Expo Go) — the manifest was staged, not rendered.
        // Never hand a dead-end json to the share sheet: fall back to the
        // master track.
        const root = [...loopsRef.current].sort((a, b) => a.layerIndex - b.layerIndex)[0];
        if (!root) {
          setCompositeError("No layers to share.");
          return;
        }
        try {
          const clips = await exportAllClips([root]);
          await Sharing.shareAsync(clips[0].uri, {
            mimeType: clips[0].mimeType,
            dialogTitle: clips[0].fileName,
          });
        } catch {
          setCompositeError("Sharing the master track failed.");
        }
        return;
      }
      await Sharing.shareAsync(clip.uri, {
        mimeType: clip.mimeType,
        dialogTitle: clip.fileName,
      });
    } catch {
      setCompositeError("Sharing the composition failed.");
    }
  };

  const handleExportAll = useCallback(async () => {
    const currentLoops = loopsRef.current;
    if (running || currentLoops.length === 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setRunning(true);
    setErrors({});
    // Revoke previous clips before clearing. (G41 fix.)
    revokeClipUrls(clipsRef.current);
    setClips([]);
    try {
      const result = await exportAllClips(currentLoops, (done: number, total: number) =>
        setProgress({ done, total })
      );
      setClips(result);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      setErrors({
        "-1": e instanceof Error ? e.message : "Export failed unexpectedly.",
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setRunning(false);
    }
  }, [running]);

  const handleExportBundle = useCallback(async () => {
    const currentLoops = loopsRef.current;
    if (bundleRunning || currentLoops.length === 0) return;
    setBundleRunning(true);
    setErrors({});
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const bundle = await exportProjectBundle(
        currentLoops,
        masterDuration,
        beatsPerLoop,
        (done, total) => setProgress({ done, total })
      );
      setClips(bundle.clips);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      if (Platform.OS === "web") {
        const anchor = document.createElement("a");
        anchor.href = bundle.manifestUri;
        anchor.download = "looplayer_manifest.json";
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        // Manifest blob would otherwise live until page close.
        setTimeout(() => URL.revokeObjectURL(bundle.manifestUri), 5000);
      } else {
        const Sharing = await import("expo-sharing");
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(bundle.manifestUri, {
            mimeType: "application/json",
            dialogTitle: "Looplayer Project Manifest",
          });
        }
      }
    } catch (e) {
      setErrors({
        "-1": e instanceof Error ? e.message : "Bundle export failed.",
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setBundleRunning(false);
    }
  }, [bundleRunning, masterDuration, beatsPerLoop]);

  const handleSaveWeb = (clip: ExportedClip) => {
    Haptics.selectionAsync();
    const anchor = document.createElement("a");
    anchor.href = clip.uri;
    anchor.download = clip.fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  const handleShareNative = async (clip: ExportedClip) => {
    Haptics.selectionAsync();
    try {
      const Sharing = await import("expo-sharing");
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(clip.uri, {
          mimeType: clip.mimeType,
          dialogTitle: clip.fileName,
        });
      } else {
        setErrors({ [clip.layerIndex]: "Sharing is not available on this device." });
      }
    } catch {
      setErrors({ [clip.layerIndex]: "Sharing the clip failed." });
    }
  };

  const clipByIndex = new Map(clips.map((c) => [c.layerIndex, c]));
  const allDone = clips.length === ordered.length && !running;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
          accessibilityLabel="Close export panel"
        />
        <View
          style={[
            styles.sheet,
            { backgroundColor: "#141a1d", borderTopWidth: 1, borderTopColor: colors.line, paddingBottom: insets.bottom + 16 },
          ]}
        >
          {/* ── Grabber ── */}
          <View style={styles.grabber} />
          {/* ── Header ── */}
          <View style={styles.header}>
            <View style={styles.headerCenter}>
              <Text
                style={[
                  styles.title,
                  { fontFamily: font.medium, color: colors.foreground },
                ]}
              >
                export
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Close export panel"
            >
              <Ionicons name="chevron-down" size={22} color={colors.foreground} />
            </TouchableOpacity>
          </View>

          {/* ── Social Loop Multiplier (1x / 4x / 8x) + FX Parity Indicator ── */}
          {ordered.length > 0 && !!masterDuration && (
            <View
              style={[
                styles.repeatCard,
                { backgroundColor: colors.cardAlt, borderColor: colors.border },
              ]}
            >
              <View style={styles.repeatTop}>
                <View style={styles.repeatMeta}>
                  <Text
                    style={[
                      styles.repeatLabel,
                      { fontFamily: font.medium, color: colors.foreground },
                    ]}
                  >
                    loops
                  </Text>
                  <Text style={[styles.repeatSub, { fontFamily: font.mono, color: colors.mutedForeground }]}>
                    {loopRepeat}× · {fmt(masterDuration * loopRepeat)}{hasActiveFx ? " · fx" : ""}
                  </Text>
                </View>
                <View style={styles.repeatPills}>
                  {EXPORT_LOOP_REPEATS.map((rep) => {
                    const active = loopRepeat === rep;
                    return (
                      <TouchableOpacity
                        key={rep}
                        onPress={() => handleSelectRepeat(rep)}
                        disabled={compositeRunning || wavRunning}
                        style={[
                          styles.repeatPill,
                          {
                            backgroundColor: active ? colors.primary : "#10141a",
                            borderColor: active ? colors.primary : colors.border,
                          },
                        ]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={`Export ${rep}x loop repetitions`}
                        testID={`export-repeat-${rep}x`}
                      >
                        <Text
                          style={[
                            styles.repeatPillTxt,
                            {
                              fontFamily: font.mono,
                              color: active ? colors.primaryForeground : colors.foreground,
                            },
                          ]}
                        >
                          {rep}×
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </View>
          )}

          {/* ── Composite: one video with all layers (Web + Native when video set) ── */}
          {(Platform.OS === "web" ? isVideoSet : isVideoSet) && (
            <View style={[styles.compositeCard, { backgroundColor: colors.cardAlt, borderColor: colors.border }]}>
              <View style={styles.compositeInfo}>
                <Text style={[styles.compositeTitle, { fontFamily: font.thin, color: colors.foreground, letterSpacing: tracking.wide }]}>
                  video · all layers ({loopRepeat}×)
                </Text>
                <Text style={[styles.compositeSub, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                  {loops.length} layer{loops.length !== 1 ? "s" : ""} composited · {fmt((masterDuration ?? 0) * loopRepeat)} reels / shorts ready
                </Text>
                {compositeError && (
                  <Text style={[styles.errText, { fontFamily: font.thin, color: colors.accent }]}>
                    {compositeError}
                  </Text>
                )}
              </View>
              {composite ? (
                <TouchableOpacity
                  onPress={() => handleSaveComposite(composite)}
                  style={[styles.compositeBtn, { backgroundColor: colors.primary }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Save ${composite.fileName}`}
                >
                  <Ionicons
                    name={Platform.OS === "web" ? "download-outline" : "share-outline"}
                    size={15}
                    color={colors.primaryForeground}
                  />
                  <Text style={[styles.compositeBtnTxt, { fontFamily: font.thin, color: colors.primaryForeground }]}>
                    {Platform.OS === "web" ? "Save Video" : "Share Video"}
                  </Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  onPress={handleCompositeExport}
                  disabled={compositeRunning}
                  style={[styles.compositeBtn, { backgroundColor: compositeRunning ? colors.muted : colors.primary }]}
                  accessibilityRole="button"
                  accessibilityLabel="Export video with all layers"
                >
                  <Ionicons
                    name="videocam-outline"
                    size={15}
                    color={compositeRunning ? colors.mutedForeground : colors.primaryForeground}
                  />
                  <Text style={[styles.compositeBtnTxt, { fontFamily: font.thin, color: compositeRunning ? colors.mutedForeground : colors.primaryForeground }]}>
                    {compositeRunning ? "Rendering…" : "Export"}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* ── Audio mix: one wav/m4a with all layers (Web + Native) ── */}
          {(Platform.OS === "web" || !isVideoSet) && (
            <View style={[styles.compositeCard, { backgroundColor: colors.cardAlt, borderColor: colors.border }]}>
              <View style={styles.compositeInfo}>
                <Text style={[styles.compositeTitle, { fontFamily: font.thin, color: colors.foreground, letterSpacing: tracking.wide }]}>
                  audio · all layers ({loopRepeat}×)
                </Text>
                <Text style={[styles.compositeSub, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                  {loops.length} layer{loops.length !== 1 ? "s" : ""} mixed · {fmt((masterDuration ?? 0) * loopRepeat)} · {Platform.OS === "web" ? "48kHz stereo wav (fx wrapped)" : "m4a mixdown"}
                </Text>
                {wavError && (
                  <Text style={[styles.errText, { fontFamily: font.thin, color: colors.accent }]}>
                    {wavError}
                  </Text>
                )}
              </View>
              {wav ? (
                <TouchableOpacity
                  onPress={() => handleSaveComposite(wav)}
                  style={[styles.compositeBtn, { backgroundColor: colors.primary }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Save ${wav.fileName}`}
                >
                  <Ionicons
                    name={Platform.OS === "web" ? "download-outline" : "share-outline"}
                    size={15}
                    color={colors.primaryForeground}
                  />
                  <Text style={[styles.compositeBtnTxt, { fontFamily: font.thin, color: colors.primaryForeground }]}>
                    {Platform.OS === "web" ? "Save Audio" : "Share Audio"}
                  </Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  onPress={handleWavExport}
                  disabled={wavRunning}
                  style={[styles.compositeBtn, { backgroundColor: wavRunning ? colors.muted : colors.primary }]}
                  accessibilityRole="button"
                  accessibilityLabel="Export audio mix as WAV"
                >
                  <Ionicons
                    name="musical-notes-outline"
                    size={15}
                    color={wavRunning ? colors.mutedForeground : colors.primaryForeground}
                  />
                  <Text style={[styles.compositeBtnTxt, { fontFamily: font.thin, color: wavRunning ? colors.mutedForeground : colors.primaryForeground }]}>
                    {wavRunning ? "Rendering…" : "Export"}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* ── Status line ── */}
          {running && (
            <View style={styles.statusRow}>
              <Text style={[styles.statusText, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                materializing layer {Math.min(progress.done + 1, progress.total)} / {progress.total}…
              </Text>
            </View>
          )}
          {errors["-1"] && (
            <Text style={[styles.errText, { fontFamily: font.thin, color: colors.accent }]}>
              {errors["-1"]}
            </Text>
          )}

          {Platform.OS !== "web" && (
            <View style={[styles.nativeHint, { backgroundColor: `${colors.muted}22`, borderColor: colors.border }]}>
              <Ionicons name="information-circle-outline" size={14} color={colors.mutedForeground} />
              <Text style={[styles.nativeHintText, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                native export copies the full take with sound — trimming and the wav mix need a native module not included in Expo Go. web export trims precisely and renders the wav.
              </Text>
            </View>
          )}

          {/* ── Layer list ── */}
          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
            {ordered.length === 0 ? (
              <View style={[styles.emptyState, { backgroundColor: colors.cardAlt, borderColor: colors.border }]}>
                <Ionicons name="videocam-outline" size={24} color={colors.mutedForeground} />
                <Text style={[styles.emptyTitle, { fontFamily: font.thin, color: colors.foreground }]}>
                  no layers yet
                </Text>
                <Text style={[styles.emptySub, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                  record a layer in the studio first, then come back to export
                </Text>
              </View>
            ) : (
              ordered.map((loop) => {
              const clip = clipByIndex.get(loop.layerIndex);
              const err = errors[loop.layerIndex];
              const startMs = clip?.windowMs[0] ?? loop.startTrim;
              const endMs = clip?.windowMs[1] ?? loop.endTrim;
              return (
                <View
                  key={loop.id}
                  style={[styles.row, { backgroundColor: colors.cardAlt, borderColor: colors.border }]}
                >
                  <View style={styles.rowInfo}>
                    <View style={styles.rowTop}>
                      <Text style={[styles.layerLabel, { fontFamily: font.thin, color: colors.foreground, letterSpacing: tracking.wide }]}>
                        LAYER {loop.layerIndex + 1}
                      </Text>
                      {clip?.untrimmed && (
                        <Text style={[styles.untrimmedTag, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                          FULL TAKE
                        </Text>
                      )}
                    </View>
                    <Text style={[styles.window, { fontFamily: font.mono, color: colors.mutedForeground }]}>
                      {fmt(startMs)} → {fmt(endMs)}
                      {clip ? ` · ${clip.fileName}` : ""}
                    </Text>
                    {err && <Text style={[styles.errText, { fontFamily: font.thin, color: colors.accent }]}>{err}</Text>}
                  </View>

                  {clip ? (
                    <TouchableOpacity
                      onPress={() =>
                        Platform.OS === "web" ? handleSaveWeb(clip) : handleShareNative(clip)
                      }
                      style={[styles.saveBtn, { backgroundColor: colors.primary }]}
                      accessibilityRole="button"
                      accessibilityLabel={`Save ${clip.fileName}`}
                    >
                      <Ionicons
                        name={Platform.OS === "web" ? "download-outline" : "share-outline"}
                        size={15}
                        color={colors.primaryForeground}
                      />
                      <Text style={[styles.saveTxt, { fontFamily: font.thin, color: colors.primaryForeground }]}>
                        {Platform.OS === "web" ? "Save" : "Share"}
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <View style={styles.pendingSlot}>
                      <Text style={[styles.pending, { fontFamily: font.thin, color: colors.mutedForeground }]}>
                        {running ? "…" : "waiting"}
                      </Text>
                    </View>
                  )}
                </View>
              );
            })
            )}
          </ScrollView>

          {/* ── Footer ── */}
          <View style={{ gap: 8 }}>
            <TouchableOpacity
              onPress={handleExportBundle}
              disabled={bundleRunning || running || ordered.length === 0}
              style={[
                styles.exportBtn,
                {
                  backgroundColor: bundleRunning ? colors.muted : colors.cardAlt,
                  borderColor: colors.border,
                  borderWidth: 1,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Export Project Bundle"
            >
              <Ionicons
                name="folder-outline"
                size={17}
                color={bundleRunning ? colors.mutedForeground : colors.foreground}
              />
              <Text
                style={[
                  styles.exportTxt,
                  { fontFamily: font.thin, color: bundleRunning ? colors.mutedForeground : colors.foreground },
                ]}
              >
                {bundleRunning ? "Packaging Bundle…" : "Export Project Bundle (Stems + Manifest)"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleExportAll}
              disabled={running || bundleRunning || ordered.length === 0}
              style={[
                styles.exportBtn,
                {
                  backgroundColor: running ? colors.muted : colors.primary,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Export all layer clips"
            >
              <Ionicons
                name="videocam-outline"
                size={17}
                color={running ? colors.mutedForeground : colors.primaryForeground}
              />
              <Text
                style={[
                  styles.exportTxt,
                  { fontFamily: font.thin, color: running ? colors.mutedForeground : colors.primaryForeground },
                ]}
              >
                {running
                  ? `Exporting ${progress.done}/${progress.total}…`
                  : allDone
                    ? "Export Again"
                    : "Export All Clips"}
              </Text>
            </TouchableOpacity>
          </View>

          {Platform.OS !== "web" && (
            <Text style={[styles.nativeNote, { fontFamily: font.thin, color: colors.mutedForeground }]}>
              Composite video is exported by the web build. On device, layer takes are shared untrimmed.
            </Text>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(7,9,13,0.78)", justifyContent: "flex-end" },
  sheet: {
    position: "relative",
    zIndex: 1,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 10,
    maxHeight: "92%",
  },
  grabber: {
    width: 36,
    height: 3,
    borderRadius: 2,
    backgroundColor: "rgba(111,180,206,0.35)",
    alignSelf: "center",
    marginBottom: 8,
  },
  header: { flexDirection: "row", alignItems: "center", marginBottom: 10 },
  headerCenter: { flex: 1, gap: 3 },
  title: { fontSize: 18 },
  subtitle: { fontSize: 13 },
  closeBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  statusRow: { paddingBottom: 8 },
  statusText: { fontSize: 14 },
  errText: { fontSize: 13, marginTop: 2 },
  repeatCard: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 10,
  },
  repeatTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  repeatMeta: {
    flex: 1,
    gap: 3,
  },
  repeatLabel: {
    fontSize: 15,
  },
  repeatSub: {
    fontSize: 13,
  },
  repeatPills: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  repeatPill: {
    minWidth: 44,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 9,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  repeatPillTxt: {
    fontSize: 14,
  },
  compositeCard: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 10,
    gap: 10,
  },
  compositeInfo: { flex: 1, gap: 3 },
  compositeTitle: { fontSize: 15 },
  compositeSub: { fontSize: 13 },
  compositeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 10,
  },
  compositeBtnTxt: { fontSize: 14 },
  list: { flexGrow: 0, marginTop: 4 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
    gap: 10,
  },
  rowInfo: { flex: 1, gap: 3 },
  rowTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  layerLabel: { fontSize: 11 },
  untrimmedTag: { fontSize: 9, letterSpacing: 1 },
  window: { fontSize: 11 },
  saveBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
  saveTxt: { fontSize: 12 },
  pendingSlot: { minWidth: 64, alignItems: "center" },
  pending: { fontSize: 11 },
  exportBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: 8,
  },
  exportTxt: { fontSize: 14 },
  nativeNote: { fontSize: 10, textAlign: "center", marginTop: 10 },
  nativeHint: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
  },
  nativeHintText: { fontSize: 10, lineHeight: 14, flex: 1 },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 32,
    paddingHorizontal: 24,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  emptyTitle: { fontSize: 14 },
  emptySub: { fontSize: 12, textAlign: "center", lineHeight: 18 },
});
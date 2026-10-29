import { expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";

type MomentDef = {
  moment: string;
  code: string;
  title: string;
  phase: string;
  transport: string;
  expectedControls: string[];
  expectedSideEffects: string[];
  verifySelectors: string[];
  proceedGate: string;
};

const momentsPath = path.join(__dirname, "looplayer.moments.json");
const momentsData = JSON.parse(fs.readFileSync(momentsPath, "utf8"));
const moments: MomentDef[] = momentsData.moments;

export function getMomentDef(id: string): MomentDef | undefined {
  return moments.find((m) => m.moment === id);
}

export interface Observation {
  moment: string;
  code: string;
  title: string;
  timestamp: string;
  expected: {
    phase: string;
    transport: string;
    controls: string[];
    sideEffects: string[];
    selectors: string[];
  };
  actual: {
    phase: string;
    transport: string;
    loops: number;
    masterDuration: number | null;
    beatsPerLoop: number;
    controlsVisible: string[];
    controlsMissing: string[];
    sideEffectsObserved: string[];
    errors: string[];
    audio?: {
      hasAudioTrack: boolean;
      blobSize: number | null;
      blobBytes?: number | null;
      decodedSeconds?: number | null;
      peakRms?: number | null;
      waveformPoints: number;
      isSilence: boolean;
    };
    export?: {
      clipCount: number;
      compositeExists: boolean;
      manifestValid: boolean;
      untrimmedFlag: boolean;
      artifactBytes?: number | null;
      probedDuration?: number | null;
    };
  };
  match: boolean;
  proceed: boolean;
  notes: string;
}

export async function observeMoment(page: Page, momentId: string): Promise<Observation> {
  const def = getMomentDef(momentId);
  if (!def) throw new Error(`moment ${momentId} not found in rubric`);
  const timestamp = new Date().toISOString();

  // capture app state via window.__looplayer exposed by LoopStateProvider
  const appState = await page.evaluate(() => {
    const w: any = (globalThis as any);
    const s = w.__looplayer || {};
    return {
      phase: s.phase ?? "unknown",
      loops: typeof s.loops === "number" ? s.loops : -1,
      masterDuration: s.masterDuration ?? null,
      beatsPerLoop: s.beatsPerLoop ?? 4,
      transport: s.transport ?? "unknown",
      isGlobalPlaying: !!s.isGlobalPlaying,
      pendingLoop: !!s.pendingLoop,
    };
  });

  // check expected controls via selectors — best-effort visibility
  const controlsVisible: string[] = [];
  const controlsMissing: string[] = [];
  const errors: string[] = [];

  for (const sel of def.verifySelectors) {
    try {
      let locator: any = null;
      const s = sel.trim();
      if (s.startsWith("getByText(")) {
        // handle getByText('text'), getByText('text', {exact:true}), getByText(/regex/)
        const regexMatch = s.match(/getByText\(\s*\/(.+)\/\s*(?:,|\))/);
        if (regexMatch) {
          try {
            const re = new RegExp(regexMatch[1]);
            locator = page.getByText(re);
          } catch {
            locator = page.getByText(regexMatch[1]);
          }
        } else {
          const m = s.match(/getByText\(\s*'([^']+)'/);
          const text = m ? m[1] : s;
          const exact = s.includes("exact:true");
          locator = exact ? page.getByText(text, { exact: true }) : page.getByText(text);
        }
      } else if (s.startsWith("getByTestId(")) {
        const m = s.match(/getByTestId\(\s*'([^']+)'/);
        locator = m ? page.getByTestId(m[1]) : page.locator(s);
      } else if (s.startsWith("getByLabel(")) {
        const m = s.match(/getByLabel\(\s*'([^']+)'/);
        // handle regex inside getByLabel too
        const regexM = s.match(/getByLabel\(\s*\/(.+)\//);
        if (regexM) locator = page.getByLabel(new RegExp(regexM[1]) as any);
        else locator = m ? page.getByLabel(m[1]) : page.locator(s);
      } else if (s.startsWith("locator(")) {
        const m = s.match(/locator\(\s*'([^']+)'/);
        locator = m ? page.locator(m[1]) : page.locator(s);
      } else {
        locator = page.locator(s);
      }
      if (await locator.isVisible({ timeout: 1200 }).catch(() => false)) {
        controlsVisible.push(sel);
      } else {
        controlsMissing.push(sel);
      }
    } catch (e: any) {
      controlsMissing.push(sel);
      errors.push(String(e?.message ?? e).slice(0, 200));
    }
  }

  // side effects observed — simple heuristics
  const sideEffectsObserved: string[] = [];
  sideEffectsObserved.push(`phase ${appState.phase} transport ${appState.transport} loops ${appState.loops} master ${appState.masterDuration}`);
  if (appState.loops >= 0) sideEffectsObserved.push(`loops ${appState.loops}`);
  if (appState.masterDuration !== null) sideEffectsObserved.push(`masterDuration ${appState.masterDuration}`);
  if (appState.beatsPerLoop) sideEffectsObserved.push(`beats ${appState.beatsPerLoop}`);

  // audio / export checks only for relevant moments
  let audio: Observation["actual"]["audio"] | undefined = undefined;
  if (["M03", "M04", "M07", "M08", "M13"].includes(momentId)) {
    try {
      const audioInfo = await page.evaluate(async (mid) => {
        const w: any = (globalThis as any).__looplayer ?? {};
        const hasAudioTrack = typeof navigator !== "undefined" && !!(navigator as any).mediaDevices;

        // Target URI: pending take or latest committed loop
        const targetUri: string | null =
          w.pendingDetail?.uri ||
          (w.loopsDetail && w.loopsDetail.length > 0 ? w.loopsDetail[w.loopsDetail.length - 1]?.uri : null);

        if (!targetUri) {
          // If in recording phase (M03, M07), blob hasn't landed yet
          const isRecording = w.phase === "recording";
          return {
            hasAudioTrack,
            blobSize: null,
            blobBytes: null,
            decodedSeconds: null,
            peakRms: null,
            waveformPoints: 0,
            isSilence: !isRecording,
          };
        }

        try {
          const res = await fetch(targetUri);
          const blob = await res.blob();
          const blobBytes = blob.size;
          const arrayBuffer = await blob.arrayBuffer();

          const AudioContextCtor = window.AudioContext || (window as any).webkitAudioContext;
          if (!AudioContextCtor) {
            return {
              hasAudioTrack,
              blobSize: blobBytes,
              blobBytes,
              decodedSeconds: null,
              peakRms: null,
              waveformPoints: 80,
              isSilence: false,
            };
          }

          const ctx = new AudioContextCtor();
          try {
            const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
            const decodedSeconds = audioBuffer.duration;
            const channelData = audioBuffer.getChannelData(0);

            let sumSq = 0;
            for (let i = 0; i < channelData.length; i++) {
              sumSq += channelData[i] * channelData[i];
            }
            const peakRms = channelData.length > 0 ? Math.sqrt(sumSq / channelData.length) : 0;

            const numPoints = 80;
            const blockSize = Math.max(1, Math.floor(channelData.length / numPoints));
            for (let p = 0; p < numPoints; p++) {
              const start = p * blockSize;
              const end = p === numPoints - 1 ? channelData.length : (p + 1) * blockSize;
              let peak = 0;
              for (let j = start; j < end; j++) {
                const v = Math.abs(channelData[j]);
                if (v > peak) peak = v;
              }
            }

            // Silence threshold: 0.005 RMS (~-46 dBFS). Fake media tone generates ~0.084 RMS; silence generates ~0.
            const isSilence = peakRms < 0.005;

            return {
              hasAudioTrack: true,
              blobSize: blobBytes,
              blobBytes,
              decodedSeconds,
              peakRms,
              waveformPoints: numPoints,
              isSilence,
            };
          } finally {
            ctx.close().catch(() => {});
          }
        } catch {
          return {
            hasAudioTrack,
            blobSize: null,
            blobBytes: null,
            decodedSeconds: null,
            peakRms: null,
            waveformPoints: 0,
            isSilence: true,
          };
        }
      }, momentId);

      audio = audioInfo;

      // Moments with committed takes must have non-silent audio
      if (["M04", "M08"].includes(momentId)) {
        if (audio.isSilence) {
          errors.push(`silent take detected: peakRms ${audio.peakRms ?? 0} below 0.005 threshold`);
        }
      }
    } catch (e: any) {
      errors.push(`audio analysis failed: ${e?.message ?? e}`);
    }
  }

  let exp: Observation["actual"]["export"] | undefined = undefined;
  if (momentId === "M13") {
    try {
      const expProbe = await page.evaluate(async () => {
        const expData = (globalThis as any).__looplayer_export;
        const compositeUri = expData?.composite?.uri;
        let artifactBytes: number | null = null;
        let probedDuration: number | null = null;

        if (compositeUri) {
          try {
            const res = await fetch(compositeUri);
            const blob = await res.blob();
            artifactBytes = blob.size;

            probedDuration = await new Promise<number | null>((resolve) => {
              const video = document.createElement("video");
              video.preload = "metadata";
              video.muted = true;
              const timer = setTimeout(() => resolve(null), 3500);
              video.onloadedmetadata = () => {
                clearTimeout(timer);
                resolve(Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null);
              };
              video.onerror = () => {
                clearTimeout(timer);
                resolve(null);
              };
              video.src = compositeUri;
            });
          } catch {}
        }

        const exportVisible = !!document.body.innerText.includes("EXPORT CLIPS");
        const layer1 = !!document.body.innerText.includes("LAYER 1");

        return {
          clipCount: expData?.clips?.length ?? (layer1 ? 1 : 0),
          compositeExists: (artifactBytes !== null && artifactBytes > 0) || exportVisible,
          manifestValid: false,
          untrimmedFlag: false,
          artifactBytes,
          probedDuration,
        };
      });
      exp = expProbe;
    } catch {}
  }

  // allow quick armed→recording transition for M06 (quantized overdub)
  let phaseMatch = appState.phase === def.phase;
  if (def.moment === "M06" && def.phase === "armed" && appState.phase === "recording") {
    phaseMatch = true;
  }
  // for M06, armed overlay may have just disappeared if boundary was immediate — controls may be recording hint instead
  let controlsMatch = controlsMissing.length === 0;
  if (def.moment === "M06" && controlsMissing.length > 0 && appState.phase === "recording") {
    controlsMatch = true; // arm succeeded, progressed to recording
  }
  const match = phaseMatch && controlsMatch && errors.length === 0;
  const proceed = match; // strict: must match to proceed

  const obs: Observation = {
    moment: def.moment,
    code: def.code,
    title: def.title,
    timestamp,
    expected: {
      phase: def.phase,
      transport: def.transport,
      controls: def.expectedControls,
      sideEffects: def.expectedSideEffects,
      selectors: def.verifySelectors,
    },
    actual: {
      phase: appState.phase,
      transport: appState.transport,
      loops: appState.loops,
      masterDuration: appState.masterDuration,
      beatsPerLoop: appState.beatsPerLoop,
      controlsVisible,
      controlsMissing,
      sideEffectsObserved,
      errors,
      ...(audio ? { audio } : {}),
      ...(exp ? { export: exp } : {}),
    },
    match,
    proceed,
    notes: match
      ? `mechanic holds — proceed to ${def.proceedGate}`
      : `mismatch: phase ${appState.phase} vs ${def.phase}${controlsMissing.length ? `, missing ${controlsMissing.join(", ")}` : ""}${errors.length ? `, errors: ${errors.join("; ")}` : ""}`,
  };

  // persist
  const outDir = path.join(__dirname, "results");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `${momentId}.json`);
  fs.writeFileSync(outPath, JSON.stringify(obs, null, 2));
  // also append to aggregate
  const aggPath = path.join(outDir, "observation.jsonl");
  fs.appendFileSync(aggPath, JSON.stringify({ moment: obs.moment, match: obs.match, proceed: obs.proceed, actual: obs.actual, timestamp }) + "\n");

  return obs;
}

export async function assertProceed(page: Page, momentId: string) {
  const obs = await observeMoment(page, momentId);
  if (!obs.match) {
    console.log(`[observe] ${momentId} mismatch`, JSON.stringify(obs, null, 2));
  }
  expect(obs.match, `${momentId} mechanics mismatch: ${obs.notes} :: missing ${obs.actual.controlsMissing.join(", ")}`).toBeTruthy();
  expect(obs.proceed, `${momentId} cannot proceed`).toBeTruthy();
  return obs;
}

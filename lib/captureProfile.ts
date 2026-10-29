/**
 * Capture profile — the high-fidelity audio-only capture contract.
 *
 * The video product records every layer through the camera
 * (`cameraRef.recordAsync`), which traps the performance inside an HEVC
 * container and forces the OS camera pipeline between the musician and the
 * take. This module is the seam that lets a layer be pure audio: it states,
 * in one testable place, exactly what "highest-fidelity microphone capture"
 * means on each platform.
 *
 * Two fidelity decisions carry the whole profile:
 *
 * 1. **48 kHz, stereo.** 48 kHz is the hardware clock a USB guitar interface
 *    and the OS audio unit already run at — capturing at the device's native
 *    rate removes a resample stage from the signal path. Stereo preserves an
 *    interface's two DI channels; a mono source simply arrives duplicated.
 *
 * 2. **Speech DSP off on web.** `getUserMedia({ audio: true })` enables
 *    echoCancellation, noiseSuppression, and autoGainControl by default.
 *    Those filters are tuned for voice calls: they duck, band-limit, and
 *    gate the signal. For guitar and singing they are audible damage. The
 *    audio-only path turns all three off so the take is the performance.
 *
 * This module stays pure (no expo/react imports) so it is unit-testable in a
 * plain node jest environment and safe to import from any layer. Native
 * option objects are built from literal values that match expo-audio's
 * `RecordingOptions` shape rather than importing its runtime enums, keeping
 * the module free of a native dependency at load time.
 */

/** Capture modes the looper can record a layer in. */
export type CaptureMode = "video" | "audio";

/**
 * The device-native sample rate for high-fidelity capture. 48 kHz matches
 * USB audio interfaces and the OS audio unit, avoiding a resample stage.
 */
export const HIGH_FIDELITY_SAMPLE_RATE = 48_000;

/** Stereo — preserves a guitar interface's two DI channels. */
export const HIGH_FIDELITY_CHANNELS = 2;

/** Bits per second for the compressed high-fidelity paths (AAC / Opus).
 *  256 kbps is transparent for instrument material while keeping takes
 *  an order of magnitude smaller than linear PCM. */
export const HIGH_FIDELITY_BIT_RATE = 256_000;

/** Web capture constraints for the audio-only path.
 *
 *  Every speech-oriented DSP stage is explicitly disabled: these filters
 *  are designed to clean up voice calls and audibly degrade instrument and
 *  vocal material. The sample rate and channel count are pinned so the
 *  browser does not silently resample or downmix.
 */
export interface WebAudioCaptureConstraints {
  audio: {
    sampleRate: number;
    channelCount: number;
    echoCancellation: boolean;
    noiseSuppression: boolean;
    autoGainControl: boolean;
  };
  video: false;
}

/** Build the audio-only getUserMedia constraints for the high-fidelity path. */
export function buildWebAudioConstraints(): WebAudioCaptureConstraints {
  return {
    audio: {
      sampleRate: HIGH_FIDELITY_SAMPLE_RATE,
      channelCount: HIGH_FIDELITY_CHANNELS,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
    video: false,
  };
}

/**
 * Native recording options, shaped to expo-audio's `RecordingOptions`.
 *
 * Values are literals matching expo-audio's enums so this module stays pure:
 * - iOS  `outputFormat: "aac "`  == IOSOutputFormat.MPEG4AAC
 *   `audioQuality: 127`        == AudioQuality.MAX
 * - Android `outputFormat: "mpeg4"`, `audioEncoder: "aac"`
 *
 * AAC at MAX quality is chosen over linear PCM deliberately: it is decodable
 * by every playback path the looper already uses (video players, the offline
 * renderer, web decode) while 256 kbps stays transparent for instruments.
 * Linear PCM remains available for an archival capture mode later.
 */
export interface NativeRecordingOptions {
  directory: "cache" | "document";
  isMeteringEnabled: boolean;
  extension: string;
  sampleRate: number;
  numberOfChannels: number;
  bitRate: number;
  android: {
    extension: string;
    // Literal union matching expo-audio's AndroidOutputFormat.
    outputFormat: "mpeg4";
    // Literal union matching expo-audio's AndroidAudioEncoder.
    audioEncoder: "aac";
    // 'unprocessed' bypasses Android's voice-call DSP — the analogue of
    // disabling echoCancellation/noiseSuppression on web. Without it the
    // OS gates and band-limits the instrument as if it were speech.
    audioSource: "unprocessed";
  };
  ios: {
    extension: string;
    sampleRate: number;
    // "aac " (trailing space) matches IOSOutputFormat.MPEG4AAC.
    outputFormat: "aac ";
    // 127 matches AudioQuality.MAX.
    audioQuality: 127;
    linearPCMBitDepth: number;
    linearPCMIsBigEndian: boolean;
    linearPCMIsFloat: boolean;
  };
  web: {
    mimeType: string;
    bitsPerSecond: number;
  };
}

/** Build the high-fidelity native recording options for the audio-only path. */
export function buildNativeRecordingOptions(): NativeRecordingOptions {
  return {
    directory: "document",
    isMeteringEnabled: true,
    extension: ".m4a",
    sampleRate: HIGH_FIDELITY_SAMPLE_RATE,
    numberOfChannels: HIGH_FIDELITY_CHANNELS,
    bitRate: HIGH_FIDELITY_BIT_RATE,
    android: {
      extension: ".m4a",
      outputFormat: "mpeg4",
      audioEncoder: "aac",
      audioSource: "unprocessed",
    },
    ios: {
      extension: ".m4a",
      sampleRate: HIGH_FIDELITY_SAMPLE_RATE,
      outputFormat: "aac ",
      audioQuality: 127, // AudioQuality.MAX
      linearPCMBitDepth: 16,
      linearPCMIsBigEndian: false,
      linearPCMIsFloat: false,
    },
    web: {
      mimeType: "audio/webm",
      bitsPerSecond: HIGH_FIDELITY_BIT_RATE,
    },
  };
}

/**
 * Pick the highest-fidelity audio-only container the current browser
 * supports. Opus-in-webm is preferred: Opus natively encodes at 48 kHz and is
 * transparent for instruments at this bitrate. AAC-in-mp4 is the fallback for
 * Safari, which does not ship Opus in MediaRecorder. Returns "audio/webm" as
 * a final default so a recorder always has a usable type.
 */
export function pickAudioOnlyMimeType(
  isTypeSupported: (type: string) => boolean
): string {
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4;codecs=mp4a.40.2",
    "audio/mp4",
  ];
  for (const type of candidates) {
    if (isTypeSupported(type)) return type;
  }
  return "audio/webm";
}

/** Web MediaRecorder options for the audio-only path (no video track, high
 *  bitrate audio). Composes the picked mime with the profile bitrate. */
export function buildWebAudioRecorderOptions(
  mimeType: string
): { mimeType: string; audioBitsPerSecond: number } {
  return { mimeType, audioBitsPerSecond: HIGH_FIDELITY_BIT_RATE };
}

/** True when a layer should be treated as audio-only (no video container). */
export function isAudioOnly(captureMode: CaptureMode): boolean {
  return captureMode === "audio";
}

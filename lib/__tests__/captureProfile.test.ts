import {
  HIGH_FIDELITY_SAMPLE_RATE,
  HIGH_FIDELITY_CHANNELS,
  HIGH_FIDELITY_BIT_RATE,
  buildWebAudioConstraints,
  buildNativeRecordingOptions,
  pickAudioOnlyMimeType,
  buildWebAudioRecorderOptions,
  isAudioOnly,
} from "@/lib/captureProfile";

describe("captureProfile — the high-fidelity audio-only contract", () => {
  describe("profile constants", () => {
    it("pins 48 kHz stereo at a transparent bitrate", () => {
      expect(HIGH_FIDELITY_SAMPLE_RATE).toBe(48000);
      expect(HIGH_FIDELITY_CHANNELS).toBe(2);
      expect(HIGH_FIDELITY_BIT_RATE).toBe(256000);
    });
  });

  describe("buildWebAudioConstraints", () => {
    const c = buildWebAudioConstraints();

    it("disables every speech-DSP stage (the instrument-fidelity decision)", () => {
      expect(c.audio.echoCancellation).toBe(false);
      expect(c.audio.noiseSuppression).toBe(false);
      expect(c.audio.autoGainControl).toBe(false);
    });

    it("pins the sample rate and channel count so the browser does not resample/downmix", () => {
      expect(c.audio.sampleRate).toBe(48000);
      expect(c.audio.channelCount).toBe(2);
    });

    it("requests no video track", () => {
      expect(c.video).toBe(false);
    });

    it("is audio-only by definition", () => {
      expect(isAudioOnly("audio")).toBe(true);
      expect(isAudioOnly("video")).toBe(false);
    });
  });

  describe("buildNativeRecordingOptions", () => {
    const o = buildNativeRecordingOptions();

    it("matches expo-audio's Android union literals exactly", () => {
      // 'mpeg4' ∈ AndroidOutputFormat, 'aac' ∈ AndroidAudioEncoder,
      // 'unprocessed' ∈ RecordingSource (bypasses the voice-call DSP).
      expect(o.android.outputFormat).toBe("mpeg4");
      expect(o.android.audioEncoder).toBe("aac");
      expect(o.android.audioSource).toBe("unprocessed");
    });

    it("matches expo-audio's iOS MPEG4AAC + MAX quality literals", () => {
      // "aac " (trailing space) is IOSOutputFormat.MPEG4AAC; 127 is
      // AudioQuality.MAX. The trailing space is load-bearing — a trimmed
      // "aac" would not be a valid AVAudioRecorder format.
      expect(o.ios.outputFormat).toBe("aac ");
      expect(o.ios.outputFormat.trim()).toBe("aac");
      expect(o.ios.outputFormat).toHaveLength(4);
      expect(o.ios.audioQuality).toBe(127);
    });

    it("records at the high-fidelity rate/channels/bitrate on every platform field", () => {
      expect(o.sampleRate).toBe(HIGH_FIDELITY_SAMPLE_RATE);
      expect(o.numberOfChannels).toBe(HIGH_FIDELITY_CHANNELS);
      expect(o.bitRate).toBe(HIGH_FIDELITY_BIT_RATE);
      expect(o.ios.sampleRate).toBe(HIGH_FIDELITY_SAMPLE_RATE);
      expect(o.web.bitsPerSecond).toBe(HIGH_FIDELITY_BIT_RATE);
    });

    it("enables metering and stores in the durable document directory", () => {
      expect(o.isMeteringEnabled).toBe(true);
      expect(o.directory).toBe("document");
    });
  });

  describe("pickAudioOnlyMimeType", () => {
    it("prefers Opus-in-webm when supported (native 48 kHz, transparent)", () => {
      const pick = pickAudioOnlyMimeType(() => true);
      expect(pick).toBe("audio/webm;codecs=opus");
    });

    it("falls back to plain webm when codecs are unsupported", () => {
      const pick = pickAudioOnlyMimeType((t) => t === "audio/webm");
      expect(pick).toBe("audio/webm");
    });

    it("falls back to AAC-in-mp4 on Safari (no Opus in MediaRecorder)", () => {
      const pick = pickAudioOnlyMimeType((t) => t.startsWith("audio/mp4"));
      expect(pick).toBe("audio/mp4;codecs=mp4a.40.2");
    });

    it("returns a usable default when nothing is supported", () => {
      const pick = pickAudioOnlyMimeType(() => false);
      expect(pick).toBe("audio/webm");
    });

    it("never returns a video container", () => {
      const pick = pickAudioOnlyMimeType(() => true);
      expect(pick.startsWith("audio/")).toBe(true);
    });
  });

  describe("buildWebAudioRecorderOptions", () => {
    it("composes the picked mime with the high-fidelity bitrate and no video rate", () => {
      const opts = buildWebAudioRecorderOptions("audio/webm;codecs=opus");
      expect(opts.mimeType).toBe("audio/webm;codecs=opus");
      expect(opts.audioBitsPerSecond).toBe(256000);
      expect("videoBitsPerSecond" in opts).toBe(false);
    });
  });
});

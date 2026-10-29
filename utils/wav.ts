/**
 * Shared PCM WAV builders — one home for the hand-rolled encoders
 * (click synth, monitor tone, composition mix). No deps, unit-testable.
 */

/** 44-byte RIFF header writer shared by all PCM encoders. */
function writeHeader(
  v: DataView,
  dataBytes: number,
  sampleRate: number,
  numCh: number
): void {
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  v.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, numCh, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * numCh * 2, true);
  v.setUint16(32, numCh * 2, true);
  v.setUint16(34, 16, true);
  writeStr(36, "data");
  v.setUint32(40, dataBytes, true);
}

/** 16-bit mono PCM encode of raw samples — click and test-tone path. */
export function encodeWavPcm16(samples: Int16Array, sampleRate: number): Uint8Array {
  const dataSize = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  writeHeader(view, dataSize, sampleRate, 1);
  for (let i = 0; i < samples.length; i++) {
    view.setInt16(44 + i * 2, samples[i], true);
  }
  return new Uint8Array(buffer);
}

/** 16-bit PCM encode of a rendered AudioBuffer — composition mix path. */
export function encodeAudioBufferWav(buffer: AudioBuffer): Blob {
  const numCh = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const len = buffer.length;
  const dataBytes = len * numCh * 2;
  const v = new DataView(new ArrayBuffer(44 + dataBytes));
  writeHeader(v, dataBytes, sampleRate, numCh);
  const chans: Float32Array[] = [];
  for (let c = 0; c < numCh; c++) chans.push(buffer.getChannelData(c));
  let off = 44;
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < numCh; c++) {
      const s = Math.max(-1, Math.min(1, chans[c][i]));
      v.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      off += 2;
    }
  }
  return new Blob([v.buffer], { type: "audio/wav" });
}

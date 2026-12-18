import type { NoiseColor, NotchWidthOctaves } from '../types/audio';

export type ActiveNoiseColor = Exclude<NoiseColor, 'off'>;

/**
 * Maps active NoiseColor names to the integer `colorIndex` AudioParam
 * consumed by `purehz-noise-processor` in `public/worklets/noise-worklet.js`.
 */
export const NOISE_COLOR_INDEX: Record<ActiveNoiseColor, number> = {
  white: 0,
  pink: 1,
  brown: 2,
  green: 3,
  blue: 4,
  violet: 5,
};

/**
 * Clamps the carrier frequency to the safe entrainment band [80, 1200] Hz
 * and flags carriers above 1000 Hz (where binaural phase perception degrades).
 */
export function clampCarrierHz(hz: number): { hz: number; warningHigh: boolean } {
  const safeInput = Number.isFinite(hz) ? hz : 200;
  const clamped = Math.min(1200, Math.max(80, safeInput));
  return {
    hz: clamped,
    warningHigh: clamped > 1000,
  };
}

/**
 * Clamps the beat frequency to [0.5, 40] Hz and flags beats above 30 Hz
 * where monaural or isochronic modulation is clearer than binaural beats.
 */
export function clampBeatHz(hz: number): {
  hz: number;
  recommendMonauralOrIsochronic: boolean;
} {
  const safeInput = Number.isFinite(hz) ? hz : 10;
  const clamped = Math.min(40, Math.max(0.5, safeInput));
  return {
    hz: clamped,
    recommendMonauralOrIsochronic: clamped > 30,
  };
}

/**
 * Computes symmetric left/right ear frequencies around the carrier so
 * perceived pitch stays anchored at `carrierHz` while producing `beatHz`.
 */
export function computeBinauralPair(
  carrierHz: number,
  beatHz: number
): { leftHz: number; rightHz: number } {
  const halfBeat = beatHz / 2;
  return {
    leftHz: carrierHz - halfBeat,
    rightHz: carrierHz + halfBeat,
  };
}

/**
 * Exact acoustic Q-factor for a bandpass/notch filter spanning N octaves:
 * Q = sqrt(2^N) / (2^N - 1)
 */
export function computeNotchQ(widthOctaves: NotchWidthOctaves): number {
  const twoPowN = Math.pow(2, widthOctaves);
  return Math.sqrt(twoPowN) / (twoPowN - 1);
}

/**
 * Smooth high-frequency comfort attenuation curve inspired by equal-loudness
 * contours for safe headphone listening:
 * - <= 4000 Hz: 1.0
 * - 8000 Hz: ~0.45
 * - 16000–20000 Hz: ~0.27–0.29
 */
export function fletcherMunsonAttenuationGain(freqHz: number): number {
  if (!Number.isFinite(freqHz) || freqHz <= 4000) {
    return 1.0;
  }
  const octavesAbove4k = Math.log2(freqHz / 4000);
  return Math.max(0.2, Math.min(1.0, 0.22 + 0.78 * Math.exp(-1.21 * octavesAbove4k)));
}

/**
 * Converts a normalized [0, 1] slider position into a logarithmic frequency.
 */
export function sliderToLogHz(norm: number, minHz: number, maxHz: number): number {
  const safeNorm = Number.isFinite(norm) ? Math.min(1, Math.max(0, norm)) : 0;
  return minHz * Math.pow(maxHz / minHz, safeNorm);
}

/**
 * Converts a frequency in [minHz, maxHz] into a normalized [0, 1] slider position.
 */
export function logHzToSlider(hz: number, minHz: number, maxHz: number): number {
  if (!Number.isFinite(hz) || hz <= minHz) {
    return 0;
  }
  if (hz >= maxHz) {
    return 1;
  }
  return Math.log(hz / minHz) / Math.log(maxHz / minHz);
}

/**
 * Encodes stereo Float32Array PCM channels into a standard 44-byte RIFF/WAVE
 * 16-bit signed PCM ArrayBuffer, clamping samples strictly to [-1, 1].
 */
export function encodeWav16BitStereo(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number
): ArrayBuffer {
  const frameCount = Math.min(left.length, right.length);
  const numChannels = 2;
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataByteLength = frameCount * blockAlign;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(view, 8, 'WAVE');

  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM subchunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);

  writeAscii(view, 36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < frameCount; i++) {
    const lSample = Math.max(-1, Math.min(1, left[i]));
    const rSample = Math.max(-1, Math.min(1, right[i]));

    const lInt = lSample < 0 ? Math.round(lSample * 32768) : Math.round(lSample * 32767);
    const rInt = rSample < 0 ? Math.round(rSample * 32768) : Math.round(rSample * 32767);

    view.setInt16(offset, Math.max(-32768, Math.min(32767, lInt)), true);
    view.setInt16(offset + 2, Math.max(-32768, Math.min(32767, rInt)), true);
    offset += 4;
  }

  return buffer;
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

/**
 * Generates uncorrelated stereo Float32Array noise buffers mirroring the exact
 * DSP math in `public/worklets/noise-worklet.js` for OfflineAudioContext
 * WAV rendering and deterministic unit testing.
 */
export function generateColoredNoiseBuffers(
  color: ActiveNoiseColor,
  sampleCount: number
): { left: Float32Array; right: Float32Array } {
  const count = Math.max(0, Math.floor(sampleCount));
  const left = new Float32Array(count);
  const right = new Float32Array(count);
  const colorIndex = NOISE_COLOR_INDEX[color];

  fillChannelNoise(left, colorIndex, 0x13579bdf);
  fillChannelNoise(right, colorIndex, 0x9e3779b9);

  return { left, right };
}

function fillChannelNoise(
  out: Float32Array,
  colorIndex: number,
  initialSeed: number
): void {
  let seed = initialSeed >>> 0;
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  let brown = 0;
  let brownPrevIn = 0;
  let brownDcOut = 0;
  let prevPink = 0;
  let prevWhite = 0;
  let prevDiff1 = 0;

  for (let i = 0; i < out.length; i++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    const white = (seed >>> 0) / 2147483648 - 1;

    if (colorIndex === 0) {
      out[i] = white * 0.28;
    } else if (colorIndex === 1 || colorIndex === 3) {
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      out[i] = pink * 0.11;
    } else if (colorIndex === 2) {
      brown = (brown + 0.02 * white) / 1.02;
      brownDcOut = brown - brownPrevIn + 0.995 * brownDcOut;
      brownPrevIn = brown;
      out[i] = Math.tanh(brownDcOut * 1.6);
    } else if (colorIndex === 4) {
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      const blueRaw = pink - prevPink;
      prevPink = pink;
      out[i] = 0.14 * Math.tanh(blueRaw * 0.9);
    } else {
      const diff1 = white - prevWhite;
      prevWhite = white;
      const violetRaw = diff1 - 0.35 * prevDiff1;
      prevDiff1 = diff1;
      out[i] = 0.10 * Math.tanh(violetRaw * 0.85);
    }
  }
}

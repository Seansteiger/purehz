import { describe, expect, it } from 'vitest';
import {
  clampBeatHz,
  clampCarrierHz,
  computeBinauralPair,
  computeNotchQ,
  encodeWav16BitStereo,
  fletcherMunsonAttenuationGain,
  generateColoredNoiseBuffers,
  logHzToSlider,
  NOISE_COLOR_INDEX,
  sliderToLogHz,
} from '../dspMath';

function computeRms(samples: Float32Array): number {
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    sumSq += samples[i] * samples[i];
  }
  return Math.sqrt(sumSq / samples.length);
}

function computeMean(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i];
  }
  return sum / samples.length;
}

function computeMaxAbs(samples: Float32Array): number {
  let max = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > max) {
      max = a;
    }
  }
  return max;
}

/**
 * Simple first-order difference RMS ratio: measures high-frequency energy
 * relative to total RMS. Higher values indicate brighter/steeper upward tilt.
 */
function highFreqBrightnessRatio(samples: Float32Array): number {
  let diffSq = 0;
  let totalSq = 0;
  for (let i = 1; i < samples.length; i++) {
    const d = samples[i] - samples[i - 1];
    diffSq += d * d;
    totalSq += samples[i] * samples[i];
  }
  return Math.sqrt(diffSq / totalSq);
}

function pearsonCorrelation(a: Float32Array, b: Float32Array): number {
  const n = Math.min(a.length, b.length);
  let sumA = 0;
  let sumB = 0;
  for (let i = 0; i < n; i++) {
    sumA += a[i];
    sumB += b[i];
  }
  const meanA = sumA / n;
  const meanB = sumB / n;

  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  return num / Math.sqrt(denA * denB);
}

describe('PureHz DSP Math', () => {
  it('maps noise color names to expected worklet colorIndex values', () => {
    expect(NOISE_COLOR_INDEX).toEqual({
      white: 0,
      pink: 1,
      brown: 2,
      green: 3,
      blue: 4,
      violet: 5,
    });
  });

  it('splits binaural carrier symmetrically and enforces carrier/beat guardrails', () => {
    const pair = computeBinauralPair(200, 10);
    expect(pair.leftHz).toBe(195);
    expect(pair.rightHz).toBe(205);
    expect(pair.rightHz - pair.leftHz).toBe(10);
    expect((pair.leftHz + pair.rightHz) / 2).toBe(200);

    expect(clampCarrierHz(40)).toEqual({ hz: 80, warningHigh: false });
    expect(clampCarrierHz(432)).toEqual({ hz: 432, warningHigh: false });
    expect(clampCarrierHz(1000)).toEqual({ hz: 1000, warningHigh: false });
    expect(clampCarrierHz(1100)).toEqual({ hz: 1100, warningHigh: true });
    expect(clampCarrierHz(2000)).toEqual({ hz: 1200, warningHigh: true });

    expect(clampBeatHz(0.1)).toEqual({
      hz: 0.5,
      recommendMonauralOrIsochronic: false,
    });
    expect(clampBeatHz(30)).toEqual({
      hz: 30,
      recommendMonauralOrIsochronic: false,
    });
    expect(clampBeatHz(35)).toEqual({
      hz: 35,
      recommendMonauralOrIsochronic: true,
    });
    expect(clampBeatHz(60)).toEqual({
      hz: 40,
      recommendMonauralOrIsochronic: true,
    });
  });

  it('computes exact acoustic notch Q factors for 0.5 and 1 octave widths', () => {
    expect(computeNotchQ(0.5)).toBeCloseTo(2.871, 3);
    expect(computeNotchQ(1)).toBeCloseTo(1.414, 3);
  });

  it('applies Fletcher-Munson comfort attenuation above 4000 Hz', () => {
    expect(fletcherMunsonAttenuationGain(250)).toBe(1.0);
    expect(fletcherMunsonAttenuationGain(4000)).toBe(1.0);

    const gain8k = fletcherMunsonAttenuationGain(8000);
    const gain16k = fletcherMunsonAttenuationGain(16000);
    const gain20k = fletcherMunsonAttenuationGain(20000);

    expect(gain8k).toBeLessThan(0.6);
    expect(gain8k).toBeGreaterThan(0.35);
    expect(gain16k).toBeLessThan(0.4);
    expect(gain16k).toBeGreaterThan(0.2);
    expect(gain20k).toBeLessThan(gain16k);
  });

  it('round-trips logarithmic slider conversions accurately', () => {
    const testHz = [20, 60, 200, 1000, 4000, 12500, 20000];
    for (const hz of testHz) {
      const norm = logHzToSlider(hz, 20, 20000);
      const back = sliderToLogHz(norm, 20, 20000);
      expect(back).toBeCloseTo(hz, 6);
    }

    expect(sliderToLogHz(0, 20, 20000)).toBeCloseTo(20, 6);
    expect(sliderToLogHz(0.5, 20, 20000)).toBeCloseTo(Math.sqrt(20 * 20000), 4);
    expect(sliderToLogHz(1, 20, 20000)).toBeCloseTo(20000, 6);
  });
});

describe('Colored Noise DSP Generator', () => {
  const sampleCount = 32768;

  it('produces finite, non-silent, uncorrelated L/R samples within [-1, 1] for all colors', () => {
    const colors = ['white', 'pink', 'brown', 'green', 'blue', 'violet'] as const;

    for (const color of colors) {
      const { left, right } = generateColoredNoiseBuffers(color, sampleCount);
      expect(left.length).toBe(sampleCount);
      expect(right.length).toBe(sampleCount);

      let allFinite = true;
      let allInRange = true;
      for (let i = 0; i < sampleCount; i++) {
        if (!Number.isFinite(left[i]) || !Number.isFinite(right[i])) {
          allFinite = false;
          break;
        }
        if (Math.abs(left[i]) > 1 || Math.abs(right[i]) > 1) {
          allInRange = false;
          break;
        }
      }
      expect(allFinite).toBe(true);
      expect(allInRange).toBe(true);

      const rmsL = computeRms(left);
      const rmsR = computeRms(right);
      expect(rmsL).toBeGreaterThan(0.02);
      expect(rmsR).toBeGreaterThan(0.02);

      // L and R channels must be uncorrelated for stereo width
      const corr = Math.abs(pearsonCorrelation(left, right));
      expect(corr).toBeLessThan(0.05);
    }
  });

  it('keeps Brown DC offset near zero and exhibits monotonic spectral brightness across colors', () => {
    const brown = generateColoredNoiseBuffers('brown', sampleCount);
    const pink = generateColoredNoiseBuffers('pink', sampleCount);
    const white = generateColoredNoiseBuffers('white', sampleCount);
    const blue = generateColoredNoiseBuffers('blue', sampleCount);
    const violet = generateColoredNoiseBuffers('violet', sampleCount);

    // Brown DC blocker prevents drift
    expect(Math.abs(computeMean(brown.left))).toBeLessThan(0.02);
    expect(Math.abs(computeMean(brown.right))).toBeLessThan(0.02);

    // Strict ear-comfort safety caps on Blue (~0.14) and Violet (~0.10)
    expect(computeMaxAbs(blue.left)).toBeLessThanOrEqual(0.14001);
    expect(computeMaxAbs(blue.right)).toBeLessThanOrEqual(0.14001);
    expect(computeMaxAbs(violet.left)).toBeLessThanOrEqual(0.10001);
    expect(computeMaxAbs(violet.right)).toBeLessThanOrEqual(0.10001);

    // Spectral tilt progression: Brown < Pink < White < Blue < Violet
    const bRatio = highFreqBrightnessRatio(brown.left);
    const pRatio = highFreqBrightnessRatio(pink.left);
    const wRatio = highFreqBrightnessRatio(white.left);
    const blRatio = highFreqBrightnessRatio(blue.left);
    const vRatio = highFreqBrightnessRatio(violet.left);

    expect(bRatio).toBeLessThan(pRatio);
    expect(pRatio).toBeLessThan(wRatio);
    expect(wRatio).toBeLessThan(blRatio);
    expect(blRatio).toBeLessThan(vRatio);
  });
});

describe('16-bit Stereo WAV Encoder', () => {
  it('writes valid RIFF/WAVE/fmt/data headers and exact byte length', () => {
    const frames = 256;
    const sampleRate = 44100;
    const left = new Float32Array(frames);
    const right = new Float32Array(frames);

    left[0] = 1.5; // should clamp to +1.0 (32767)
    right[0] = -1.5; // should clamp to -1.0 (-32768)
    left[1] = 0.5;
    right[1] = -0.5;

    const wavBuffer = encodeWav16BitStereo(left, right, sampleRate);
    expect(wavBuffer.byteLength).toBe(44 + frames * 4);

    const view = new DataView(wavBuffer);
    const readTag = (offset: number) =>
      String.fromCharCode(
        view.getUint8(offset),
        view.getUint8(offset + 1),
        view.getUint8(offset + 2),
        view.getUint8(offset + 3)
      );

    expect(readTag(0)).toBe('RIFF');
    expect(view.getUint32(4, true)).toBe(36 + frames * 4);
    expect(readTag(8)).toBe('WAVE');
    expect(readTag(12)).toBe('fmt ');
    expect(view.getUint32(16, true)).toBe(16);
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(2); // Stereo
    expect(view.getUint32(24, true)).toBe(sampleRate);
    expect(view.getUint32(28, true)).toBe(sampleRate * 4);
    expect(view.getUint16(32, true)).toBe(4);
    expect(view.getUint16(34, true)).toBe(16);
    expect(readTag(36)).toBe('data');
    expect(view.getUint32(40, true)).toBe(frames * 4);

    // Check interleaved clamped 16-bit PCM sample values
    expect(view.getInt16(44, true)).toBe(32767);
    expect(view.getInt16(46, true)).toBe(-32768);
    expect(view.getInt16(48, true)).toBe(16384);
    expect(view.getInt16(50, true)).toBe(-16384);
  });
});

import type { FrequencyConfig, NoiseConfig } from '../types/audio';
import {
  clampBeatHz,
  clampCarrierHz,
  computeBinauralPair,
  computeNotchQ,
  encodeWav16BitStereo,
  generateColoredNoiseBuffers,
} from './dspMath';

export interface WavExportOptions {
  frequency: FrequencyConfig;
  noise: NoiseConfig;
  tinnitusHz: number;
  durationSeconds: number;
  masterVolume: number;
  sampleRate?: number;
  onProgress?: (progress: number) => void;
}

export async function exportMixToWav(options: WavExportOptions): Promise<Blob> {
  const {
    frequency,
    noise,
    tinnitusHz,
    durationSeconds,
    masterVolume,
    sampleRate = 44100,
    onProgress,
  } = options;

  const report = (p: number) => {
    onProgress?.(Math.min(1, Math.max(0, p)));
  };

  report(0.05);

  const safeDuration = Math.max(0.1, durationSeconds);
  const totalFrames = Math.max(1, Math.round(safeDuration * sampleRate));
  const offlineCtx = new OfflineAudioContext(2, totalFrames, sampleRate);

  // Master bus chain: mixBus -> limiter -> masterGain -> destination
  const mixBus = offlineCtx.createGain();
  mixBus.gain.value = 1.0;

  const limiter = offlineCtx.createDynamicsCompressor();
  limiter.threshold.value = -3;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.15;

  const masterGain = offlineCtx.createGain();
  const clampedMaster = Math.min(1, Math.max(0, masterVolume));
  const fadeSec = Math.min(2, safeDuration / 4);

  masterGain.gain.setValueAtTime(0, 0);
  masterGain.gain.linearRampToValueAtTime(clampedMaster, fadeSec);
  masterGain.gain.setValueAtTime(
    clampedMaster,
    Math.max(fadeSec, safeDuration - fadeSec)
  );
  masterGain.gain.linearRampToValueAtTime(0, safeDuration);

  mixBus.connect(limiter);
  limiter.connect(masterGain);
  masterGain.connect(offlineCtx.destination);

  // 1. Frequency / Entrainment graph
  buildOfflineFrequencyGraph(offlineCtx, mixBus, frequency, safeDuration);

  report(0.2);

  // 2. Colored Noise graph
  if (noise.color !== 'off' && noise.gain > 0) {
    const { left, right } = generateColoredNoiseBuffers(noise.color, totalFrames);
    const noiseBuffer = offlineCtx.createBuffer(2, totalFrames, sampleRate);
    noiseBuffer.copyToChannel(left as Float32Array<ArrayBuffer>, 0);
    noiseBuffer.copyToChannel(right as Float32Array<ArrayBuffer>, 1);

    const noiseSource = offlineCtx.createBufferSource();
    noiseSource.buffer = noiseBuffer;

    const greenFilter = offlineCtx.createBiquadFilter();
    if (noise.color === 'green') {
      greenFilter.type = 'bandpass';
      greenFilter.frequency.value = 500;
      greenFilter.Q.value = 0.8;
    } else {
      greenFilter.type = 'allpass';
    }

    const safeTinnitusHz = Number.isFinite(tinnitusHz)
      ? Math.min(16000, Math.max(200, tinnitusHz))
      : 4000;
    const useNotch =
      noise.notchEnabled && (noise.color === 'pink' || noise.color === 'white');
    const notchQ = computeNotchQ(noise.notchWidth);

    const notch1 = offlineCtx.createBiquadFilter();
    const notch2 = offlineCtx.createBiquadFilter();
    if (useNotch) {
      notch1.type = 'notch';
      notch2.type = 'notch';
      notch1.frequency.value = safeTinnitusHz;
      notch2.frequency.value = safeTinnitusHz;
      notch1.Q.value = notchQ;
      notch2.Q.value = notchQ;
    } else {
      notch1.type = 'allpass';
      notch2.type = 'allpass';
    }

    const noiseGain = offlineCtx.createGain();
    noiseGain.gain.value = Math.min(1, Math.max(0, noise.gain));

    noiseSource.connect(greenFilter);
    greenFilter.connect(notch1);
    notch1.connect(notch2);
    notch2.connect(noiseGain);
    noiseGain.connect(mixBus);

    noiseSource.start(0);
    noiseSource.stop(safeDuration);
  }

  report(0.35);

  // Smooth progress estimation during native offline render
  let progressEstimate = 0.35;
  const progressTimer =
    typeof window !== 'undefined'
      ? window.setInterval(() => {
          progressEstimate = Math.min(0.85, progressEstimate + 0.05);
          report(progressEstimate);
        }, 120)
      : null;

  let rendered: AudioBuffer;
  try {
    rendered = await offlineCtx.startRendering();
  } finally {
    if (progressTimer !== null) {
      window.clearInterval(progressTimer);
    }
  }

  report(0.9);

  const wavBuffer = encodeWav16BitStereo(
    rendered.getChannelData(0),
    rendered.getChannelData(1),
    sampleRate
  );

  report(1.0);

  return new Blob([wavBuffer], { type: 'audio/wav' });
}

function buildOfflineFrequencyGraph(
  ctx: OfflineAudioContext,
  destination: AudioNode,
  config: FrequencyConfig,
  durationSec: number
): void {
  if (config.mode === 'off' || config.gain <= 0) {
    return;
  }

  const { hz: fc } = clampCarrierHz(config.carrierHz);
  const { hz: fb } = clampBeatHz(config.beatHz);
  const freqGain = ctx.createGain();
  freqGain.gain.value = Math.min(1, Math.max(0, config.gain));
  freqGain.connect(destination);

  if (config.mode === 'binaural') {
    const { leftHz, rightHz } = computeBinauralPair(fc, fb);
    const oscL = ctx.createOscillator();
    const oscR = ctx.createOscillator();
    oscL.type = 'sine';
    oscR.type = 'sine';
    oscL.frequency.value = leftHz;
    oscR.frequency.value = rightHz;

    const merger = ctx.createChannelMerger(2);
    oscL.connect(merger, 0, 0);
    oscR.connect(merger, 0, 1);
    merger.connect(freqGain);

    oscL.start(0);
    oscR.start(0);
    oscL.stop(durationSec);
    oscR.stop(durationSec);
    return;
  }

  if (config.mode === 'monaural') {
    const { leftHz, rightHz } = computeBinauralPair(fc, fb);
    const oscL = ctx.createOscillator();
    const oscR = ctx.createOscillator();
    oscL.type = 'sine';
    oscR.type = 'sine';
    oscL.frequency.value = leftHz;
    oscR.frequency.value = rightHz;

    const sumGain = ctx.createGain();
    sumGain.gain.value = 0.5;
    oscL.connect(sumGain);
    oscR.connect(sumGain);
    sumGain.connect(freqGain);

    oscL.start(0);
    oscR.start(0);
    oscL.stop(durationSec);
    oscR.stop(durationSec);
    return;
  }

  if (config.mode === 'isochronic') {
    const carrierOsc = ctx.createOscillator();
    carrierOsc.type = 'sine';
    carrierOsc.frequency.value = fc;

    const amGain = ctx.createGain();
    amGain.gain.value = 0.52;

    const lfoOsc = ctx.createOscillator();
    lfoOsc.type = 'sine';
    lfoOsc.frequency.value = fb;

    const lfoDepthGain = ctx.createGain();
    lfoDepthGain.gain.value = 0.48;

    lfoOsc.connect(lfoDepthGain);
    lfoDepthGain.connect(amGain.gain);
    carrierOsc.connect(amGain);
    amGain.connect(freqGain);

    carrierOsc.start(0);
    lfoOsc.start(0);
    carrierOsc.stop(durationSec);
    lfoOsc.stop(durationSec);
    return;
  }

  if (config.mode === 'warm-drone') {
    const fundOsc = ctx.createOscillator();
    const subOsc = ctx.createOscillator();
    const shimLowOsc = ctx.createOscillator();
    const shimHighOsc = ctx.createOscillator();

    fundOsc.type = 'sine';
    subOsc.type = 'sine';
    shimLowOsc.type = 'sine';
    shimHighOsc.type = 'sine';

    fundOsc.frequency.value = fc;
    subOsc.frequency.value = fc / 2;
    shimLowOsc.frequency.value = Math.max(20, fc - 0.5);
    shimHighOsc.frequency.value = fc + 0.5;

    const fundGain = ctx.createGain();
    fundGain.gain.value = 0.52;

    const subScale =
      config.droneSubLevel !== undefined
        ? Math.min(1.5, Math.max(0, config.droneSubLevel * 2))
        : 1;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.13 * subScale;

    const shimLowGain = ctx.createGain();
    shimLowGain.gain.value = 0.16;

    const shimHighGain = ctx.createGain();
    shimHighGain.gain.value = 0.16;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 1800;
    lowpass.Q.value = 0.7;

    fundOsc.connect(fundGain);
    subOsc.connect(subGain);
    shimLowOsc.connect(shimLowGain);
    shimHighOsc.connect(shimHighGain);

    fundGain.connect(lowpass);
    subGain.connect(lowpass);
    shimLowGain.connect(lowpass);
    shimHighGain.connect(lowpass);
    lowpass.connect(freqGain);

    fundOsc.start(0);
    subOsc.start(0);
    shimLowOsc.start(0);
    shimHighOsc.start(0);
    fundOsc.stop(durationSec);
    subOsc.stop(durationSec);
    shimLowOsc.stop(durationSec);
    shimHighOsc.stop(durationSec);
    return;
  }

  // 'pure-sine'
  const pureOsc = ctx.createOscillator();
  pureOsc.type = 'sine';
  pureOsc.frequency.value = fc;
  pureOsc.connect(freqGain);
  pureOsc.start(0);
  pureOsc.stop(durationSec);
}

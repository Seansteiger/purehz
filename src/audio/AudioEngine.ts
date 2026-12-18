import type {
  AmbientTrackMeta,
  FrequencyConfig,
  FrequencyMode,
  NoiseConfig,
  StereoCheckMode,
} from '../types/audio';
import {
  clampBeatHz,
  clampCarrierHz,
  computeBinauralPair,
  computeNotchQ,
  fletcherMunsonAttenuationGain,
  logHzToSlider,
  NOISE_COLOR_INDEX,
} from './dspMath';

const TAU_FAST = 0.015; // ~50ms settle time for live parameter changes
const SESSION_FADE_SEC = 1.8;
const MODE_CROSSFADE_SEC = 0.25;
const AMBIENT_RAMP_SEC = 0.5;
const SWEEP_MIN_HZ = 20;
const SWEEP_MAX_HZ = 20000;
const SWEEP_TOTAL_DURATION_SEC = 22;

interface ActiveFrequencyGraph {
  mode: Exclude<FrequencyMode, 'off'>;
  gainNode: GainNode;
  update: (config: FrequencyConfig, now: number) => void;
  dispose: () => void;
  cleanupTimer: number | null;
}

interface ActiveAmbientLayer {
  id: string;
  source: AudioBufferSourceNode;
  gainNode: GainNode;
  targetVolume: number;
  stopTimer: number | null;
}

interface ActiveLabGraph {
  tool: 'iso' | 'sweep' | 'seal' | 'stereo' | 'tuner';
  gainNode: GainNode;
  dispose: () => void;
  updateIso?: (freqHz: number, volume: number, now: number) => void;
  updateStereo?: (mode: StereoCheckMode, now: number) => void;
  sweepOsc?: OscillatorNode;
  sweepGain?: GainNode;
  sweepTimer?: number | null;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private initPromise: Promise<void> | null = null;

  // Core bus nodes
  private mixBus: GainNode | null = null;
  private sessionFadeGain: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private previewBus: GainNode | null = null;
  private labBus: GainNode | null = null;

  // Playback / lifecycle state
  private playing = false;
  private masterVolume = 0.8;
  private suspendTimer: number | null = null;
  private fadeOutResolve: (() => void) | null = null;

  // Frequency engine state
  private lastFrequencyConfig: FrequencyConfig = {
    mode: 'off',
    carrierHz: 200,
    beatHz: 10,
    gain: 0,
  };
  private activeFreq: ActiveFrequencyGraph | null = null;
  private fadingOutFreqs = new Set<ActiveFrequencyGraph>();

  // Noise engine state
  private workletLoaded = false;
  private noiseWorkletNode: AudioWorkletNode | null = null;
  private greenFilter: BiquadFilterNode | null = null;
  private notch1: BiquadFilterNode | null = null;
  private notch2: BiquadFilterNode | null = null;
  private noiseGain: GainNode | null = null;
  private lastNoiseConfig: NoiseConfig = {
    color: 'off',
    gain: 0,
    notchEnabled: false,
    notchWidth: 1,
  };
  private lastTinnitusHz = 4000;

  // Ambient soundscape state
  private ambientFetcher: ((url: string) => Promise<ArrayBuffer>) | null = null;
  private decodedAmbientCache = new Map<string, AudioBuffer>();
  private decodingInFlight = new Map<string, Promise<AudioBuffer>>();
  private activeAmbientLayers = new Map<string, ActiveAmbientLayer>();
  private lastAmbientVolumes: Record<string, number> = {};
  private lastAmbientTracks: AmbientTrackMeta[] = [];

  // Tinnitus preview state
  private previewOsc: OscillatorNode | null = null;
  private previewActive = false;

  // Audio Lab state
  private activeLab: ActiveLabGraph | null = null;
  private labSweepHz = SWEEP_MIN_HZ;
  private labSweepStartHz = SWEEP_MIN_HZ;
  private labSweepStartTime = 0;
  private labSweepDuration = SWEEP_TOTAL_DURATION_SEC;
  private labSweepRunning = false;

  public async init(): Promise<void> {
    if (this.ctx && this.workletLoaded) {
      return;
    }
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = this.initializeInternal();
    try {
      await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  }

  private async initializeInternal(): Promise<void> {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx({ latencyHint: 'playback' });

      const mixBus = ctx.createGain();
      mixBus.gain.value = 1.0;

      const sessionFadeGain = ctx.createGain();
      sessionFadeGain.gain.value = 0.0;

      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -3;
      limiter.knee.value = 6;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.15;

      const masterGain = ctx.createGain();
      masterGain.gain.value = this.masterVolume;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.8;

      const previewBus = ctx.createGain();
      previewBus.gain.value = 0.0;

      const labBus = ctx.createGain();
      labBus.gain.value = 1.0;

      mixBus.connect(sessionFadeGain);
      sessionFadeGain.connect(limiter);
      previewBus.connect(limiter);
      labBus.connect(limiter);

      limiter.connect(masterGain);
      masterGain.connect(analyser);
      analyser.connect(ctx.destination);

      this.ctx = ctx;
      this.mixBus = mixBus;
      this.sessionFadeGain = sessionFadeGain;
      this.masterGain = masterGain;
      this.analyser = analyser;
      this.previewBus = previewBus;
      this.labBus = labBus;
    }

    if (!this.workletLoaded && this.ctx) {
      const baseUrl = import.meta.env.BASE_URL || '/';
      const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
      const workletUrl = `${normalizedBase}worklets/noise-worklet.js`;

      await this.ctx.audioWorklet.addModule(workletUrl);

      const workletNode = new AudioWorkletNode(this.ctx, 'purehz-noise-processor', {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });

      const greenFilter = this.ctx.createBiquadFilter();
      greenFilter.type = 'allpass';
      greenFilter.frequency.value = 500;
      greenFilter.Q.value = 0.8;

      const notch1 = this.ctx.createBiquadFilter();
      notch1.type = 'allpass';
      notch1.frequency.value = this.lastTinnitusHz;
      notch1.Q.value = 1.414;

      const notch2 = this.ctx.createBiquadFilter();
      notch2.type = 'allpass';
      notch2.frequency.value = this.lastTinnitusHz;
      notch2.Q.value = 1.414;

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.value = 0;

      workletNode.connect(greenFilter);
      greenFilter.connect(notch1);
      notch1.connect(notch2);
      notch2.connect(noiseGain);
      noiseGain.connect(this.mixBus!);

      this.noiseWorkletNode = workletNode;
      this.greenFilter = greenFilter;
      this.notch1 = notch1;
      this.notch2 = notch2;
      this.noiseGain = noiseGain;
      this.workletLoaded = true;
    }

    // Apply any configs staged before initialization
    this.updateFrequency(this.lastFrequencyConfig);
    this.updateNoise(this.lastNoiseConfig, this.lastTinnitusHz);
    if (this.lastAmbientTracks.length > 0) {
      void this.syncAmbientLayers(this.lastAmbientVolumes, this.lastAmbientTracks);
    }
  }

  private async ensureContextRunning(): Promise<AudioContext> {
    await this.init();
    const ctx = this.ctx!;
    this.cancelPendingSuspend();
    if (ctx.state !== 'running' && ctx.state !== 'closed') {
      await ctx.resume();
    }
    return ctx;
  }

  private cancelPendingSuspend(): void {
    if (this.suspendTimer !== null) {
      window.clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }
    if (this.fadeOutResolve) {
      const resolve = this.fadeOutResolve;
      this.fadeOutResolve = null;
      resolve();
    }
  }

  private scheduleSuspendIfIdle(delayMs: number): Promise<void> {
    this.cancelPendingSuspend();
    return new Promise<void>((resolve) => {
      this.fadeOutResolve = resolve;
      this.suspendTimer = window.setTimeout(() => {
        this.suspendTimer = null;
        const done = this.fadeOutResolve;
        this.fadeOutResolve = null;

        const canSuspend =
          this.ctx !== null &&
          !this.playing &&
          !this.previewActive &&
          this.activeLab === null &&
          this.ctx.state === 'running';

        if (canSuspend) {
          void this.ctx!.suspend().finally(() => done?.());
        } else {
          done?.();
        }
      }, delayMs);
    });
  }

  public async start(masterVolume?: number): Promise<void> {
    if (typeof masterVolume === 'number') {
      this.setMasterVolume(masterVolume);
    }

    this.playing = true;
    let ctx: AudioContext;
    try {
      ctx = await this.ensureContextRunning();
    } catch (err) {
      this.playing = false;
      throw err;
    }

    if (!this.playing) {
      return;
    }

    const now = ctx.currentTime;
    const sessionGain = this.sessionFadeGain!.gain;
    sessionGain.cancelScheduledValues(now);
    sessionGain.setValueAtTime(sessionGain.value, now);
    sessionGain.linearRampToValueAtTime(1.0, now + SESSION_FADE_SEC);

    if (this.masterGain) {
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.masterVolume, now, TAU_FAST);
    }
  }

  public async pause(): Promise<void> {
    this.playing = false;
    if (!this.ctx || !this.sessionFadeGain) {
      return;
    }

    const now = this.ctx.currentTime;
    const sessionGain = this.sessionFadeGain.gain;
    sessionGain.cancelScheduledValues(now);
    sessionGain.setValueAtTime(sessionGain.value, now);
    sessionGain.linearRampToValueAtTime(0, now + SESSION_FADE_SEC);

    await this.scheduleSuspendIfIdle(SESSION_FADE_SEC * 1000 + 80);
  }

  public async fadeOutAndStop(durationSec: number): Promise<void> {
    this.playing = false;
    if (!this.ctx || !this.sessionFadeGain) {
      return;
    }

    const fadeSec = Math.max(0.06, durationSec);
    const now = this.ctx.currentTime;
    const sessionGain = this.sessionFadeGain.gain;
    sessionGain.cancelScheduledValues(now);
    sessionGain.setValueAtTime(sessionGain.value, now);
    sessionGain.linearRampToValueAtTime(0, now + fadeSec);

    await this.scheduleSuspendIfIdle(fadeSec * 1000 + 80);
  }

  public setMasterVolume(volume: number): void {
    const clamped = Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 0.8;
    this.masterVolume = clamped;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(clamped, now, TAU_FAST);
    }
  }

  public async resumeIfNeeded(): Promise<void> {
    if (!this.ctx) {
      return;
    }
    const needsAudio = this.playing || this.previewActive || this.activeLab !== null;
    if (needsAudio && this.ctx.state !== 'running' && this.ctx.state !== 'closed') {
      await this.ctx.resume();
    }
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  // ---------------------------------------------------------------------------
  // Frequency / Entrainment Engine
  // ---------------------------------------------------------------------------

  public updateFrequency(config: FrequencyConfig): void {
    this.lastFrequencyConfig = { ...config };
    if (!this.ctx || !this.mixBus) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;

    if (config.mode === 'off') {
      if (this.activeFreq) {
        this.fadeOutAndDisposeFreq(this.activeFreq, now);
        this.activeFreq = null;
      }
      return;
    }

    if (this.activeFreq && this.activeFreq.mode === config.mode) {
      this.activeFreq.update(config, now);
      return;
    }

    if (this.activeFreq) {
      this.fadeOutAndDisposeFreq(this.activeFreq, now);
      this.activeFreq = null;
    }

    const nextGraph = this.createFrequencyGraph(ctx, config, now);
    nextGraph.gainNode.connect(this.mixBus);
    const targetGain = Math.min(1, Math.max(0, config.gain));
    nextGraph.gainNode.gain.setValueAtTime(0, now);
    nextGraph.gainNode.gain.linearRampToValueAtTime(
      targetGain,
      now + MODE_CROSSFADE_SEC
    );
    this.activeFreq = nextGraph;
  }

  private fadeOutAndDisposeFreq(graph: ActiveFrequencyGraph, now: number): void {
    this.fadingOutFreqs.add(graph);
    const g = graph.gainNode.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(0, now + MODE_CROSSFADE_SEC);

    graph.cleanupTimer = window.setTimeout(() => {
      graph.cleanupTimer = null;
      this.fadingOutFreqs.delete(graph);
      graph.dispose();
    }, MODE_CROSSFADE_SEC * 1000 + 60);
  }

  private createFrequencyGraph(
    ctx: AudioContext,
    config: FrequencyConfig,
    now: number
  ): ActiveFrequencyGraph {
    const mode = config.mode as Exclude<FrequencyMode, 'off'>;
    const gainNode = ctx.createGain();
    gainNode.gain.value = 0;

    const { hz: fc } = clampCarrierHz(config.carrierHz);
    const { hz: fb } = clampBeatHz(config.beatHz);

    if (mode === 'binaural') {
      const { leftHz, rightHz } = computeBinauralPair(fc, fb);
      const oscL = ctx.createOscillator();
      const oscR = ctx.createOscillator();
      oscL.type = 'sine';
      oscR.type = 'sine';
      oscL.frequency.setValueAtTime(leftHz, now);
      oscR.frequency.setValueAtTime(rightHz, now);

      const merger = ctx.createChannelMerger(2);
      oscL.connect(merger, 0, 0);
      oscR.connect(merger, 0, 1);
      merger.connect(gainNode);

      oscL.start(now);
      oscR.start(now);

      return {
        mode,
        gainNode,
        cleanupTimer: null,
        update: (next, t) => {
          const nextFc = clampCarrierHz(next.carrierHz).hz;
          const nextFb = clampBeatHz(next.beatHz).hz;
          const pair = computeBinauralPair(nextFc, nextFb);
          oscL.frequency.setTargetAtTime(pair.leftHz, t, TAU_FAST);
          oscR.frequency.setTargetAtTime(pair.rightHz, t, TAU_FAST);
          gainNode.gain.setTargetAtTime(
            Math.min(1, Math.max(0, next.gain)),
            t,
            TAU_FAST
          );
        },
        dispose: () => {
          safeStopAndDisconnect(oscL);
          safeStopAndDisconnect(oscR);
          safeDisconnect(merger);
          safeDisconnect(gainNode);
        },
      };
    }

    if (mode === 'monaural') {
      const { leftHz, rightHz } = computeBinauralPair(fc, fb);
      const oscL = ctx.createOscillator();
      const oscR = ctx.createOscillator();
      oscL.type = 'sine';
      oscR.type = 'sine';
      oscL.frequency.setValueAtTime(leftHz, now);
      oscR.frequency.setValueAtTime(rightHz, now);

      const sumGain = ctx.createGain();
      sumGain.gain.value = 0.5;
      oscL.connect(sumGain);
      oscR.connect(sumGain);
      sumGain.connect(gainNode);

      oscL.start(now);
      oscR.start(now);

      return {
        mode,
        gainNode,
        cleanupTimer: null,
        update: (next, t) => {
          const nextFc = clampCarrierHz(next.carrierHz).hz;
          const nextFb = clampBeatHz(next.beatHz).hz;
          const pair = computeBinauralPair(nextFc, nextFb);
          oscL.frequency.setTargetAtTime(pair.leftHz, t, TAU_FAST);
          oscR.frequency.setTargetAtTime(pair.rightHz, t, TAU_FAST);
          gainNode.gain.setTargetAtTime(
            Math.min(1, Math.max(0, next.gain)),
            t,
            TAU_FAST
          );
        },
        dispose: () => {
          safeStopAndDisconnect(oscL);
          safeStopAndDisconnect(oscR);
          safeDisconnect(sumGain);
          safeDisconnect(gainNode);
        },
      };
    }

    if (mode === 'isochronic') {
      const carrierOsc = ctx.createOscillator();
      carrierOsc.type = 'sine';
      carrierOsc.frequency.setValueAtTime(fc, now);

      const amGain = ctx.createGain();
      amGain.gain.value = 0.52;

      const lfoOsc = ctx.createOscillator();
      lfoOsc.type = 'sine';
      lfoOsc.frequency.setValueAtTime(fb, now);

      const lfoDepthGain = ctx.createGain();
      lfoDepthGain.gain.value = 0.48;

      lfoOsc.connect(lfoDepthGain);
      lfoDepthGain.connect(amGain.gain);
      carrierOsc.connect(amGain);
      amGain.connect(gainNode);

      carrierOsc.start(now);
      lfoOsc.start(now);

      return {
        mode,
        gainNode,
        cleanupTimer: null,
        update: (next, t) => {
          const nextFc = clampCarrierHz(next.carrierHz).hz;
          const nextFb = clampBeatHz(next.beatHz).hz;
          carrierOsc.frequency.setTargetAtTime(nextFc, t, TAU_FAST);
          lfoOsc.frequency.setTargetAtTime(nextFb, t, TAU_FAST);
          gainNode.gain.setTargetAtTime(
            Math.min(1, Math.max(0, next.gain)),
            t,
            TAU_FAST
          );
        },
        dispose: () => {
          safeStopAndDisconnect(carrierOsc);
          safeStopAndDisconnect(lfoOsc);
          safeDisconnect(lfoDepthGain);
          safeDisconnect(amGain);
          safeDisconnect(gainNode);
        },
      };
    }

    if (mode === 'warm-drone') {
      const fundOsc = ctx.createOscillator();
      const subOsc = ctx.createOscillator();
      const shimLowOsc = ctx.createOscillator();
      const shimHighOsc = ctx.createOscillator();

      fundOsc.type = 'sine';
      subOsc.type = 'sine';
      shimLowOsc.type = 'sine';
      shimHighOsc.type = 'sine';

      fundOsc.frequency.setValueAtTime(fc, now);
      subOsc.frequency.setValueAtTime(fc / 2, now);
      shimLowOsc.frequency.setValueAtTime(Math.max(20, fc - 0.5), now);
      shimHighOsc.frequency.setValueAtTime(fc + 0.5, now);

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
      lowpass.connect(gainNode);

      fundOsc.start(now);
      subOsc.start(now);
      shimLowOsc.start(now);
      shimHighOsc.start(now);

      return {
        mode,
        gainNode,
        cleanupTimer: null,
        update: (next, t) => {
          const nextFc = clampCarrierHz(next.carrierHz).hz;
          const nextSubScale =
            next.droneSubLevel !== undefined
              ? Math.min(1.5, Math.max(0, next.droneSubLevel * 2))
              : 1;
          fundOsc.frequency.setTargetAtTime(nextFc, t, TAU_FAST);
          subOsc.frequency.setTargetAtTime(nextFc / 2, t, TAU_FAST);
          shimLowOsc.frequency.setTargetAtTime(
            Math.max(20, nextFc - 0.5),
            t,
            TAU_FAST
          );
          shimHighOsc.frequency.setTargetAtTime(nextFc + 0.5, t, TAU_FAST);
          subGain.gain.setTargetAtTime(0.13 * nextSubScale, t, TAU_FAST);
          gainNode.gain.setTargetAtTime(
            Math.min(1, Math.max(0, next.gain)),
            t,
            TAU_FAST
          );
        },
        dispose: () => {
          safeStopAndDisconnect(fundOsc);
          safeStopAndDisconnect(subOsc);
          safeStopAndDisconnect(shimLowOsc);
          safeStopAndDisconnect(shimHighOsc);
          safeDisconnect(fundGain);
          safeDisconnect(subGain);
          safeDisconnect(shimLowGain);
          safeDisconnect(shimHighGain);
          safeDisconnect(lowpass);
          safeDisconnect(gainNode);
        },
      };
    }

    // 'pure-sine'
    const pureOsc = ctx.createOscillator();
    pureOsc.type = 'sine';
    pureOsc.frequency.setValueAtTime(fc, now);
    pureOsc.connect(gainNode);
    pureOsc.start(now);

    return {
      mode,
      gainNode,
      cleanupTimer: null,
      update: (next, t) => {
        const nextFc = clampCarrierHz(next.carrierHz).hz;
        pureOsc.frequency.setTargetAtTime(nextFc, t, TAU_FAST);
        gainNode.gain.setTargetAtTime(
          Math.min(1, Math.max(0, next.gain)),
          t,
          TAU_FAST
        );
      },
      dispose: () => {
        safeStopAndDisconnect(pureOsc);
        safeDisconnect(gainNode);
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Colored Noise Engine
  // ---------------------------------------------------------------------------

  public updateNoise(config: NoiseConfig, tinnitusHz: number): void {
    this.lastNoiseConfig = { ...config };
    const safeTinnitusHz = Number.isFinite(tinnitusHz)
      ? Math.min(16000, Math.max(200, tinnitusHz))
      : 4000;
    this.lastTinnitusHz = safeTinnitusHz;

    if (
      !this.ctx ||
      !this.noiseWorkletNode ||
      !this.greenFilter ||
      !this.notch1 ||
      !this.notch2 ||
      !this.noiseGain
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const colorParam = this.noiseWorkletNode.parameters.get('colorIndex');

    if (config.color === 'off') {
      this.noiseGain.gain.setTargetAtTime(0, now, TAU_FAST);
      return;
    }

    if (colorParam) {
      colorParam.setValueAtTime(NOISE_COLOR_INDEX[config.color], now);
    }

    if (config.color === 'green') {
      this.greenFilter.type = 'bandpass';
      this.greenFilter.frequency.setTargetAtTime(500, now, TAU_FAST);
      this.greenFilter.Q.setTargetAtTime(0.8, now, TAU_FAST);
    } else {
      this.greenFilter.type = 'allpass';
    }

    const useNotch =
      config.notchEnabled &&
      (config.color === 'pink' || config.color === 'white');

    if (useNotch) {
      const q = computeNotchQ(config.notchWidth);
      this.notch1.type = 'notch';
      this.notch2.type = 'notch';
      this.notch1.frequency.setTargetAtTime(safeTinnitusHz, now, TAU_FAST);
      this.notch2.frequency.setTargetAtTime(safeTinnitusHz, now, TAU_FAST);
      this.notch1.Q.setTargetAtTime(q, now, TAU_FAST);
      this.notch2.Q.setTargetAtTime(q, now, TAU_FAST);
    } else {
      this.notch1.type = 'allpass';
      this.notch2.type = 'allpass';
    }

    const targetGain = Math.min(1, Math.max(0, config.gain));
    this.noiseGain.gain.setTargetAtTime(targetGain, now, TAU_FAST);
  }

  // ---------------------------------------------------------------------------
  // Ambient Soundscape Layer Engine
  // ---------------------------------------------------------------------------

  public setAmbientFetcher(fn: (url: string) => Promise<ArrayBuffer>): void {
    this.ambientFetcher = fn;
  }

  public async syncAmbientLayers(
    volumes: Record<string, number>,
    tracks: AmbientTrackMeta[]
  ): Promise<void> {
    this.lastAmbientVolumes = { ...volumes };
    this.lastAmbientTracks = [...tracks];

    if (!this.ctx || !this.mixBus) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const trackById = new Map(tracks.map((t) => [t.id, t]));

    // Fade out & stop layers removed or set to 0
    for (const [id, layer] of this.activeAmbientLayers.entries()) {
      const vol = Math.min(1, Math.max(0, volumes[id] ?? 0));
      if (vol <= 0 || !trackById.has(id)) {
        layer.targetVolume = 0;
        layer.gainNode.gain.cancelScheduledValues(now);
        layer.gainNode.gain.setValueAtTime(layer.gainNode.gain.value, now);
        layer.gainNode.gain.linearRampToValueAtTime(0, now + AMBIENT_RAMP_SEC);

        if (layer.stopTimer === null) {
          layer.stopTimer = window.setTimeout(() => {
            const current = this.activeAmbientLayers.get(id);
            if (current === layer && current.targetVolume <= 0) {
              this.activeAmbientLayers.delete(id);
              safeStopAndDisconnect(layer.source);
              safeDisconnect(layer.gainNode);
            }
          }, AMBIENT_RAMP_SEC * 1000 + 60);
        }
      }
    }

    // Start or update active layers
    const loadPromises: Promise<void>[] = [];
    for (const track of tracks) {
      const vol = Math.min(1, Math.max(0, volumes[track.id] ?? 0));
      if (vol <= 0) {
        continue;
      }

      const existing = this.activeAmbientLayers.get(track.id);
      if (existing) {
        if (existing.stopTimer !== null) {
          window.clearTimeout(existing.stopTimer);
          existing.stopTimer = null;
        }
        existing.targetVolume = vol;
        const t = ctx.currentTime;
        existing.gainNode.gain.cancelScheduledValues(t);
        existing.gainNode.gain.setValueAtTime(existing.gainNode.gain.value, t);
        existing.gainNode.gain.linearRampToValueAtTime(vol, t + AMBIENT_RAMP_SEC);
        continue;
      }

      loadPromises.push(this.startAmbientTrack(track, vol));
    }

    await Promise.all(loadPromises);
  }

  private async startAmbientTrack(
    track: AmbientTrackMeta,
    initialVolume: number
  ): Promise<void> {
    if (!this.ctx || !this.mixBus) {
      return;
    }

    try {
      const buffer = await this.getOrDecodeAmbientBuffer(track.url);
      // Re-check desired volume after async fetch/decode
      const latestVol = Math.min(
        1,
        Math.max(0, this.lastAmbientVolumes[track.id] ?? initialVolume)
      );
      if (latestVol <= 0 || !this.ctx || !this.mixBus) {
        return;
      }
      if (this.activeAmbientLayers.has(track.id)) {
        return;
      }

      const now = this.ctx.currentTime;
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const gainNode = this.ctx.createGain();
      gainNode.gain.setValueAtTime(0, now);
      gainNode.gain.linearRampToValueAtTime(latestVol, now + AMBIENT_RAMP_SEC);

      source.connect(gainNode);
      gainNode.connect(this.mixBus);
      source.start(now);

      this.activeAmbientLayers.set(track.id, {
        id: track.id,
        source,
        gainNode,
        targetVolume: latestVol,
        stopTimer: null,
      });
    } catch {
      // Fail gracefully if offline and track wasn't cached
    }
  }

  private async getOrDecodeAmbientBuffer(url: string): Promise<AudioBuffer> {
    const cached = this.decodedAmbientCache.get(url);
    if (cached) {
      return cached;
    }

    const inFlight = this.decodingInFlight.get(url);
    if (inFlight) {
      return inFlight;
    }

    const promise = (async () => {
      const fetcher =
        this.ambientFetcher ??
        (async (targetUrl: string) => {
          const res = await fetch(targetUrl);
          if (!res.ok) {
            throw new Error(`Failed to fetch ambient audio: ${res.status}`);
          }
          return res.arrayBuffer();
        });

      const arrayBuffer = await fetcher(url);
      const audioBuffer = await this.ctx!.decodeAudioData(arrayBuffer.slice(0));
      this.decodedAmbientCache.set(url, audioBuffer);
      return audioBuffer;
    })();

    this.decodingInFlight.set(url, promise);
    try {
      return await promise;
    } finally {
      this.decodingInFlight.delete(url);
    }
  }

  // ---------------------------------------------------------------------------
  // Tinnitus Pitch Matcher Preview (bypasses sessionFadeGain)
  // ---------------------------------------------------------------------------

  public async startTinnitusPreview(freqHz: number): Promise<void> {
    const ctx = await this.ensureContextRunning();
    const safeHz = Math.min(16000, Math.max(200, freqHz));
    const safeGain = fletcherMunsonAttenuationGain(safeHz) * 0.14;
    const now = ctx.currentTime;

    this.previewActive = true;

    if (this.previewOsc && this.previewBus) {
      this.previewOsc.frequency.setTargetAtTime(safeHz, now, TAU_FAST);
      this.previewBus.gain.setTargetAtTime(safeGain, now, TAU_FAST);
      return;
    }

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(safeHz, now);

    this.previewBus!.gain.cancelScheduledValues(now);
    this.previewBus!.gain.setValueAtTime(0, now);
    this.previewBus!.gain.linearRampToValueAtTime(safeGain, now + 0.06);

    osc.connect(this.previewBus!);
    osc.start(now);
    this.previewOsc = osc;
  }

  public updateTinnitusPreview(freqHz: number): void {
    if (!this.ctx || !this.previewOsc || !this.previewBus) {
      return;
    }
    const safeHz = Math.min(16000, Math.max(200, freqHz));
    const safeGain = fletcherMunsonAttenuationGain(safeHz) * 0.14;
    const now = this.ctx.currentTime;

    this.previewOsc.frequency.setTargetAtTime(safeHz, now, TAU_FAST);
    this.previewBus.gain.setTargetAtTime(safeGain, now, TAU_FAST);
  }

  public stopTinnitusPreview(): void {
    this.previewActive = false;
    if (!this.ctx || !this.previewBus) {
      return;
    }

    const osc = this.previewOsc;
    this.previewOsc = null;
    const now = this.ctx.currentTime;

    this.previewBus.gain.cancelScheduledValues(now);
    this.previewBus.gain.setValueAtTime(this.previewBus.gain.value, now);
    this.previewBus.gain.linearRampToValueAtTime(0, now + 0.06);

    if (osc) {
      window.setTimeout(() => {
        safeStopAndDisconnect(osc);
      }, 80);
    }

    if (!this.playing && this.activeLab === null) {
      void this.scheduleSuspendIfIdle(120);
    }
  }

  // ---------------------------------------------------------------------------
  // Audio Lab Diagnostic Engine (independent labBus -> limiter -> analyser)
  // ---------------------------------------------------------------------------

  private duckMixBusForLab(duck: boolean): void {
    if (!this.ctx || !this.mixBus) {
      return;
    }
    const now = this.ctx.currentTime;
    this.mixBus.gain.cancelScheduledValues(now);
    this.mixBus.gain.setTargetAtTime(duck ? 0 : 1, now, 0.04);
  }

  private teardownActiveLab(): void {
    if (!this.activeLab || !this.ctx) {
      this.activeLab = null;
      return;
    }

    const prev = this.activeLab;
    this.activeLab = null;
    if (prev.sweepTimer !== null && prev.sweepTimer !== undefined) {
      window.clearTimeout(prev.sweepTimer);
      prev.sweepTimer = null;
    }
    this.labSweepRunning = false;

    const now = this.ctx.currentTime;
    const g = prev.gainNode.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(0, now + 0.06);

    window.setTimeout(() => {
      prev.dispose();
    }, 80);
  }

  public async startLabIsoTone(
    freqHz: number,
    volume = 0.25
  ): Promise<void> {
    const ctx = await this.ensureContextRunning();
    const safeHz = Math.min(20000, Math.max(20, freqHz));
    const safeVol =
      Math.min(1, Math.max(0, volume)) * fletcherMunsonAttenuationGain(safeHz);
    const now = ctx.currentTime;

    this.duckMixBusForLab(true);

    if (this.activeLab?.tool === 'iso' && this.activeLab.updateIso) {
      this.activeLab.updateIso(safeHz, safeVol, now);
      return;
    }

    this.teardownActiveLab();

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(safeHz, now);

    const toolGain = ctx.createGain();
    toolGain.gain.setValueAtTime(0, now);
    toolGain.gain.linearRampToValueAtTime(safeVol, now + 0.05);

    osc.connect(toolGain);
    toolGain.connect(this.labBus!);
    osc.start(now);

    this.activeLab = {
      tool: 'iso',
      gainNode: toolGain,
      updateIso: (hz, vol, t) => {
        osc.frequency.setTargetAtTime(hz, t, TAU_FAST);
        toolGain.gain.setTargetAtTime(vol, t, TAU_FAST);
      },
      dispose: () => {
        safeStopAndDisconnect(osc);
        safeDisconnect(toolGain);
      },
    };
  }

  public async startLabSweep(startHz?: number): Promise<void> {
    const ctx = await this.ensureContextRunning();
    const targetStartHz = Math.min(
      SWEEP_MAX_HZ,
      Math.max(SWEEP_MIN_HZ, startHz ?? this.labSweepHz)
    );
    const effectiveStart =
      targetStartHz >= SWEEP_MAX_HZ ? SWEEP_MIN_HZ : targetStartHz;

    this.duckMixBusForLab(true);
    this.teardownActiveLab();

    const now = ctx.currentTime;
    const normStart = logHzToSlider(effectiveStart, SWEEP_MIN_HZ, SWEEP_MAX_HZ);
    const remainingSec = Math.max(
      0.1,
      (1 - normStart) * SWEEP_TOTAL_DURATION_SEC
    );

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(effectiveStart, now);
    osc.frequency.exponentialRampToValueAtTime(
      SWEEP_MAX_HZ,
      now + remainingSec
    );

    const toolGain = ctx.createGain();
    const curvePoints = 128;
    const gainCurve = new Float32Array(curvePoints);
    const baseLevel = 0.24;
    for (let i = 0; i < curvePoints; i++) {
      const p = i / (curvePoints - 1);
      const f = effectiveStart * Math.pow(SWEEP_MAX_HZ / effectiveStart, p);
      gainCurve[i] = baseLevel * fletcherMunsonAttenuationGain(f);
    }
    // Smooth 40ms fade-in on first point(s)
    gainCurve[0] = 0;
    toolGain.gain.setValueCurveAtTime(gainCurve, now, remainingSec);

    osc.connect(toolGain);
    toolGain.connect(this.labBus!);
    osc.start(now);

    this.labSweepHz = effectiveStart;
    this.labSweepStartHz = effectiveStart;
    this.labSweepStartTime = now;
    this.labSweepDuration = remainingSec;
    this.labSweepRunning = true;

    const sweepTimer = window.setTimeout(() => {
      if (this.activeLab?.tool === 'sweep' && this.labSweepRunning) {
        this.labSweepHz = SWEEP_MAX_HZ;
        this.labSweepRunning = false;
        this.stopLabTool();
      }
    }, remainingSec * 1000 + 40);

    this.activeLab = {
      tool: 'sweep',
      gainNode: toolGain,
      sweepOsc: osc,
      sweepGain: toolGain,
      sweepTimer,
      dispose: () => {
        safeStopAndDisconnect(osc);
        safeDisconnect(toolGain);
      },
    };
  }

  public pauseLabSweep(): void {
    if (!this.ctx || this.activeLab?.tool !== 'sweep') {
      this.labSweepRunning = false;
      return;
    }

    const currentHz = this.getLabSweepHz();
    this.labSweepHz = currentHz;
    this.labSweepRunning = false;

    if (
      this.activeLab.sweepTimer !== null &&
      this.activeLab.sweepTimer !== undefined
    ) {
      window.clearTimeout(this.activeLab.sweepTimer);
      this.activeLab.sweepTimer = null;
    }

    const now = this.ctx.currentTime;
    const osc = this.activeLab.sweepOsc;
    const gain = this.activeLab.sweepGain;

    if (osc) {
      osc.frequency.cancelScheduledValues(now);
      osc.frequency.setValueAtTime(currentHz, now);
    }
    if (gain) {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0, now + 0.04);
    }
  }

  public scrubLabSweep(freqHz: number): void {
    const clamped = Math.min(SWEEP_MAX_HZ, Math.max(SWEEP_MIN_HZ, freqHz));
    this.labSweepHz = clamped;

    if (!this.ctx || this.activeLab?.tool !== 'sweep') {
      return;
    }

    if (this.labSweepRunning) {
      void this.startLabSweep(clamped);
    } else if (this.activeLab.sweepOsc) {
      const now = this.ctx.currentTime;
      this.activeLab.sweepOsc.frequency.cancelScheduledValues(now);
      this.activeLab.sweepOsc.frequency.setTargetAtTime(clamped, now, TAU_FAST);
    }
  }

  public getLabSweepHz(): number {
    if (!this.labSweepRunning || !this.ctx) {
      return this.labSweepHz;
    }
    const elapsed = Math.max(0, this.ctx.currentTime - this.labSweepStartTime);
    const progress = Math.min(1, elapsed / this.labSweepDuration);
    return (
      this.labSweepStartHz *
      Math.pow(SWEEP_MAX_HZ / this.labSweepStartHz, progress)
    );
  }

  public async startLabEarSeal(mode: 'pulse' | 'sweep'): Promise<void> {
    const ctx = await this.ensureContextRunning();
    const now = ctx.currentTime;

    this.duckMixBusForLab(true);
    this.teardownActiveLab();

    const osc = ctx.createOscillator();
    osc.type = 'sine';

    const toolGain = ctx.createGain();
    toolGain.gain.setValueAtTime(0, now);
    toolGain.gain.linearRampToValueAtTime(0.4, now + 0.06);

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    const lfoDepth = ctx.createGain();

    if (mode === 'pulse') {
      // Smooth raised-cosine 38 Hz sub-bass pulses at 1.5 Hz rhythm
      osc.frequency.setValueAtTime(38, now);
      const pulseGain = ctx.createGain();
      pulseGain.gain.value = 0.5;
      lfo.frequency.setValueAtTime(1.5, now);
      lfoDepth.gain.value = 0.5;

      lfo.connect(lfoDepth);
      lfoDepth.connect(pulseGain.gain);
      osc.connect(pulseGain);
      pulseGain.connect(toolGain);
      toolGain.connect(this.labBus!);

      osc.start(now);
      lfo.start(now);

      this.activeLab = {
        tool: 'seal',
        gainNode: toolGain,
        dispose: () => {
          safeStopAndDisconnect(osc);
          safeStopAndDisconnect(lfo);
          safeDisconnect(lfoDepth);
          safeDisconnect(pulseGain);
          safeDisconnect(toolGain);
        },
      };
    } else {
      // Continuous smooth 20 Hz <-> 60 Hz sub-bass sweep
      osc.frequency.setValueAtTime(40, now);
      lfo.frequency.setValueAtTime(0.25, now);
      lfoDepth.gain.value = 20;

      lfo.connect(lfoDepth);
      lfoDepth.connect(osc.frequency);
      osc.connect(toolGain);
      toolGain.connect(this.labBus!);

      osc.start(now);
      lfo.start(now);

      this.activeLab = {
        tool: 'seal',
        gainNode: toolGain,
        dispose: () => {
          safeStopAndDisconnect(osc);
          safeStopAndDisconnect(lfo);
          safeDisconnect(lfoDepth);
          safeDisconnect(toolGain);
        },
      };
    }
  }

  public async startLabStereoCheck(mode: StereoCheckMode): Promise<void> {
    const ctx = await this.ensureContextRunning();
    const now = ctx.currentTime;

    this.duckMixBusForLab(true);

    if (this.activeLab?.tool === 'stereo' && this.activeLab.updateStereo) {
      this.activeLab.updateStereo(mode, now);
      return;
    }

    this.teardownActiveLab();

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(250, now);

    const leftGain = ctx.createGain();
    const rightGain = ctx.createGain();
    const merger = ctx.createChannelMerger(2);
    const toolGain = ctx.createGain();

    const applyModeGains = (targetMode: StereoCheckMode, t: number, immediate: boolean) => {
      let l = 0;
      let r = 0;
      if (targetMode === 'left') {
        l = 1;
        r = 0;
      } else if (targetMode === 'right') {
        l = 0;
        r = 1;
      } else if (targetMode === 'in-phase') {
        l = 0.707;
        r = 0.707;
      } else {
        // out-of-phase: 180 deg inverted right channel
        l = 0.707;
        r = -0.707;
      }

      if (immediate) {
        leftGain.gain.setValueAtTime(l, t);
        rightGain.gain.setValueAtTime(r, t);
      } else {
        leftGain.gain.setTargetAtTime(l, t, 0.012);
        rightGain.gain.setTargetAtTime(r, t, 0.012);
      }
    };

    applyModeGains(mode, now, true);

    osc.connect(leftGain);
    osc.connect(rightGain);
    leftGain.connect(merger, 0, 0);
    rightGain.connect(merger, 0, 1);
    merger.connect(toolGain);
    toolGain.connect(this.labBus!);

    toolGain.gain.setValueAtTime(0, now);
    toolGain.gain.linearRampToValueAtTime(0.24, now + 0.05);

    osc.start(now);

    this.activeLab = {
      tool: 'stereo',
      gainNode: toolGain,
      updateStereo: (nextMode, t) => applyModeGains(nextMode, t, false),
      dispose: () => {
        safeStopAndDisconnect(osc);
        safeDisconnect(leftGain);
        safeDisconnect(rightGain);
        safeDisconnect(merger);
        safeDisconnect(toolGain);
      },
    };
  }

  public async startLabTuner(refHz: 440 | 432): Promise<void> {
    const ctx = await this.ensureContextRunning();
    const now = ctx.currentTime;

    this.duckMixBusForLab(true);

    if (this.activeLab?.tool === 'tuner' && this.activeLab.updateIso) {
      this.activeLab.updateIso(refHz, 0.2, now);
      return;
    }

    this.teardownActiveLab();

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(refHz, now);

    const toolGain = ctx.createGain();
    toolGain.gain.setValueAtTime(0, now);
    toolGain.gain.linearRampToValueAtTime(0.2, now + 0.05);

    osc.connect(toolGain);
    toolGain.connect(this.labBus!);
    osc.start(now);

    this.activeLab = {
      tool: 'tuner',
      gainNode: toolGain,
      updateIso: (hz, vol, t) => {
        osc.frequency.setTargetAtTime(hz, t, TAU_FAST);
        toolGain.gain.setTargetAtTime(vol, t, TAU_FAST);
      },
      dispose: () => {
        safeStopAndDisconnect(osc);
        safeDisconnect(toolGain);
      },
    };
  }

  public stopLabTool(): void {
    this.teardownActiveLab();
    this.duckMixBusForLab(false);

    if (!this.playing && !this.previewActive) {
      void this.scheduleSuspendIfIdle(120);
    }
  }

  // ---------------------------------------------------------------------------
  // Diagnostics & Cleanup
  // ---------------------------------------------------------------------------

  public getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  public getSampleRate(): number {
    return this.ctx?.sampleRate ?? 44100;
  }

  public getContextState(): AudioContextState | 'uninitialized' {
    return this.ctx ? this.ctx.state : 'uninitialized';
  }

  public async dispose(): Promise<void> {
    this.cancelPendingSuspend();
    this.playing = false;
    this.stopTinnitusPreview();
    this.stopLabTool();

    if (this.activeFreq) {
      this.activeFreq.dispose();
      this.activeFreq = null;
    }
    for (const f of this.fadingOutFreqs) {
      if (f.cleanupTimer !== null) {
        window.clearTimeout(f.cleanupTimer);
      }
      f.dispose();
    }
    this.fadingOutFreqs.clear();

    for (const layer of this.activeAmbientLayers.values()) {
      if (layer.stopTimer !== null) {
        window.clearTimeout(layer.stopTimer);
      }
      safeStopAndDisconnect(layer.source);
      safeDisconnect(layer.gainNode);
    }
    this.activeAmbientLayers.clear();

    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      this.workletLoaded = false;
      await ctx.close();
    }
  }
}

function safeStopAndDisconnect(node: OscillatorNode | AudioBufferSourceNode): void {
  try {
    node.stop();
  } catch {
    // Node may already be stopped
  }
  safeDisconnect(node);
}

function safeDisconnect(node: AudioNode): void {
  try {
    node.disconnect();
  } catch {
    // Node may already be disconnected
  }
}

export const audioEngine = new AudioEngine();

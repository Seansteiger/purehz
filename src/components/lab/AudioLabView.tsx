import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AudioWaveform,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Square,
} from 'lucide-react';
import { audioEngine } from '../../audio/AudioEngine';
import {
  fletcherMunsonAttenuationGain,
  logHzToSlider,
  sliderToLogHz,
} from '../../audio/dspMath';
import { ISO_HEARING_FREQUENCIES } from '../../data/presets';
import { usePureHzStore } from '../../store/usePureHzStore';
import type { LabTool, StereoCheckMode } from '../../types/audio';
import { SpectrumCanvas } from './SpectrumCanvas';

const SWEEP_MIN_HZ = 20;
const SWEEP_MAX_HZ = 20000;

const STEREO_OPTIONS: Array<{ mode: StereoCheckMode; label: string }> = [
  { mode: 'left', label: 'Left Only' },
  { mode: 'right', label: 'Right Only' },
  { mode: 'in-phase', label: 'In-Phase' },
  { mode: 'out-of-phase', label: 'Out-of-Phase' },
];

function formatHz(hz: number): string {
  if (hz >= 10000) {
    return `${(hz / 1000).toFixed(1)} kHz`;
  }
  if (hz >= 1000) {
    return `${Math.round(hz).toLocaleString()} Hz`;
  }
  return `${Math.round(hz)} Hz`;
}

export function AudioLabView() {
  const isPlaying = usePureHzStore((s) => s.isPlaying);
  const activeLabTool = usePureHzStore((s) => s.activeLabTool);
  const isLabPlaying = usePureHzStore((s) => s.isLabPlaying);
  const pause = usePureHzStore((s) => s.pause);
  const setLabState = usePureHzStore((s) => s.setLabState);

  const [vizMode, setVizMode] = useState<'oscilloscope' | 'fft'>('oscilloscope');
  const [activeIsoHz, setActiveIsoHz] = useState<number | null>(null);
  const [labVolume, setLabVolume] = useState<number>(0.35);
  const [sweepHz, setSweepHz] = useState<number>(SWEEP_MIN_HZ);
  const [isSweeping, setIsSweeping] = useState<boolean>(false);
  const [activeSealMode, setActiveSealMode] = useState<'pulse' | 'sweep' | null>(null);
  const [activeStereoMode, setActiveStereoMode] = useState<StereoCheckMode | null>(null);
  const [activeTunerHz, setActiveTunerHz] = useState<440 | 432 | null>(null);

  const sweepRafRef = useRef<number | null>(null);

  const clearLocalToolSelections = useCallback((exceptTool?: LabTool) => {
    if (exceptTool !== 'iso') setActiveIsoHz(null);
    if (exceptTool !== 'sweep') setIsSweeping(false);
    if (exceptTool !== 'seal') setActiveSealMode(null);
    if (exceptTool !== 'stereo') setActiveStereoMode(null);
    if (exceptTool !== 'tuner') setActiveTunerHz(null);
  }, []);

  const pauseMainSessionIfNeeded = useCallback(() => {
    if (usePureHzStore.getState().isPlaying) {
      pause();
      void audioEngine.pause();
    }
  }, [pause]);

  const stopAllLab = useCallback(() => {
    audioEngine.stopLabTool();
    setLabState(null, false);
    clearLocalToolSelections();
  }, [clearLocalToolSelections, setLabState]);

  // Clean up Audio Lab diagnostics on unmount
  useEffect(() => {
    return () => {
      audioEngine.stopLabTool();
      usePureHzStore.getState().setLabState(null, false);
    };
  }, []);

  // If main session resumes externally, clear local active lab state
  useEffect(() => {
    if (isPlaying && isLabPlaying) {
      stopAllLab();
    }
  }, [isPlaying, isLabPlaying, stopAllLab]);

  // Poll live sweep Hz via rAF only while actively sweeping
  useEffect(() => {
    if (!isSweeping) {
      if (sweepRafRef.current !== null) {
        window.cancelAnimationFrame(sweepRafRef.current);
        sweepRafRef.current = null;
      }
      return;
    }

    const tick = () => {
      const current = audioEngine.getLabSweepHz();
      setSweepHz(current);
      if (current >= SWEEP_MAX_HZ - 0.5) {
        setSweepHz(SWEEP_MAX_HZ);
        setIsSweeping(false);
        setLabState(null, false);
        sweepRafRef.current = null;
        return;
      }
      sweepRafRef.current = window.requestAnimationFrame(tick);
    };

    sweepRafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (sweepRafRef.current !== null) {
        window.cancelAnimationFrame(sweepRafRef.current);
        sweepRafRef.current = null;
      }
    };
  }, [isSweeping, setLabState]);

  // Tool 1: ISO Hearing Check
  const handleIsoClick = (hz: number) => {
    if (activeLabTool === 'iso' && isLabPlaying && activeIsoHz === hz) {
      stopAllLab();
      return;
    }
    pauseMainSessionIfNeeded();
    clearLocalToolSelections('iso');
    setActiveIsoHz(hz);
    setLabState('iso', true);
    void audioEngine.startLabIsoTone(hz, labVolume);
  };

  const handleLabVolumeChange = (nextVol: number) => {
    setLabVolume(nextVol);
    if (activeLabTool === 'iso' && isLabPlaying && activeIsoHz !== null) {
      void audioEngine.startLabIsoTone(activeIsoHz, nextVol);
    }
  };

  const isoAttenuationPct = useMemo(() => {
    if (activeIsoHz === null || activeIsoHz <= 4000) return 0;
    const gain = fletcherMunsonAttenuationGain(activeIsoHz);
    return Math.round((1 - gain) * 100);
  }, [activeIsoHz]);

  // Tool 2: Logarithmic Frequency Sweep
  const handleToggleSweep = () => {
    if (isSweeping) {
      audioEngine.pauseLabSweep();
      const pausedAt = audioEngine.getLabSweepHz();
      setSweepHz(pausedAt);
      setIsSweeping(false);
      setLabState('sweep', false);
      return;
    }

    pauseMainSessionIfNeeded();
    clearLocalToolSelections('sweep');
    const startFrom = sweepHz >= SWEEP_MAX_HZ - 1 ? SWEEP_MIN_HZ : sweepHz;
    setSweepHz(startFrom);
    setIsSweeping(true);
    setLabState('sweep', true);
    void audioEngine.startLabSweep(startFrom);
  };

  const handleResetSweep = () => {
    if (isSweeping || activeLabTool === 'sweep') {
      audioEngine.pauseLabSweep();
    }
    audioEngine.scrubLabSweep(SWEEP_MIN_HZ);
    setSweepHz(SWEEP_MIN_HZ);
    setIsSweeping(false);
    if (activeLabTool === 'sweep') {
      audioEngine.stopLabTool();
      setLabState(null, false);
    }
  };

  const handleScrubSweep = (normVal: number) => {
    const nextHz = sliderToLogHz(normVal, SWEEP_MIN_HZ, SWEEP_MAX_HZ);
    setSweepHz(nextHz);
    audioEngine.scrubLabSweep(nextHz);
  };

  // Tool 3: Ear-Tip Seal & Sub-Bass Check
  const handleSealClick = (mode: 'pulse' | 'sweep') => {
    if (activeLabTool === 'seal' && isLabPlaying && activeSealMode === mode) {
      stopAllLab();
      return;
    }
    pauseMainSessionIfNeeded();
    clearLocalToolSelections('seal');
    setActiveSealMode(mode);
    setLabState('seal', true);
    void audioEngine.startLabEarSeal(mode);
  };

  // Tool 4: L / R Stereo & Phase Check
  const handleStereoClick = (mode: StereoCheckMode) => {
    if (activeLabTool === 'stereo' && isLabPlaying && activeStereoMode === mode) {
      stopAllLab();
      return;
    }
    pauseMainSessionIfNeeded();
    clearLocalToolSelections('stereo');
    setActiveStereoMode(mode);
    setLabState('stereo', true);
    void audioEngine.startLabStereoCheck(mode);
  };

  // Tool 5: Reference Tuner
  const handleTunerClick = (refHz: 440 | 432) => {
    if (activeLabTool === 'tuner' && isLabPlaying && activeTunerHz === refHz) {
      stopAllLab();
      return;
    }
    pauseMainSessionIfNeeded();
    clearLocalToolSelections('tuner');
    setActiveTunerHz(refHz);
    setLabState('tuner', true);
    void audioEngine.startLabTuner(refHz);
  };

  // Live readout string
  const readoutLabel = useMemo(() => {
    if (isLabPlaying) {
      if (activeLabTool === 'iso' && activeIsoHz !== null) {
        return `ISO Check · ${formatHz(activeIsoHz)}`;
      }
      if (activeLabTool === 'sweep') {
        return `Log Sweep · ${formatHz(sweepHz)}`;
      }
      if (activeLabTool === 'seal') {
        return activeSealMode === 'pulse'
          ? 'Ear-Tip Seal · 38 Hz Pulse'
          : 'Ear-Tip Seal · 20–60 Hz';
      }
      if (activeLabTool === 'stereo') {
        const label =
          STEREO_OPTIONS.find((o) => o.mode === activeStereoMode)?.label ?? 'Stereo';
        return `Stereo · ${label} · 250 Hz`;
      }
      if (activeLabTool === 'tuner' && activeTunerHz !== null) {
        return `Tuner · ${activeTunerHz} Hz`;
      }
    }
    if (isPlaying) {
      return 'Session · Live';
    }
    return 'Standby · 0 Hz';
  }, [
    activeIsoHz,
    activeLabTool,
    activeSealMode,
    activeStereoMode,
    activeTunerHz,
    isLabPlaying,
    isPlaying,
    sweepHz,
  ]);

  const sweepSliderNorm = logHzToSlider(sweepHz, SWEEP_MIN_HZ, SWEEP_MAX_HZ);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
      {/* Editorial Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif-display text-balance text-3xl tracking-tight text-[var(--text-primary)] sm:text-4xl">
          Audio Lab
        </h1>

        {isLabPlaying && (
          <button
            type="button"
            onClick={stopAllLab}
            className="inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-on,var(--bg-surface))] transition-[transform,opacity] duration-150 ease-out hover:opacity-90 active:scale-[0.98]"
          >
            <Square className="h-3 w-3 fill-current" />
            Stop Test
          </button>
        )}
      </header>

      {/* Visualizer Stage Card */}
      <section className="sanctuary-card rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 sm:p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5 px-1">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
            <span
              className={`h-1.5 w-1.5 rounded-full transition-colors ${
                isLabPlaying || isPlaying
                  ? 'bg-[var(--accent)]'
                  : 'bg-[var(--text-muted)]/40'
              }`}
            />
            <span className="font-mono-tech tabular-nums">{readoutLabel}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)]">
              <ShieldCheck className="h-3 w-3 text-[var(--accent)]" />
              Limiter + &gt;4 kHz trim
            </span>

            <div className="inline-flex items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5">
              <button
                type="button"
                onClick={() => setVizMode('oscilloscope')}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.98] ${
                  vizMode === 'oscilloscope'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Activity className="h-3.5 w-3.5" />
                Oscilloscope
              </button>
              <button
                type="button"
                onClick={() => setVizMode('fft')}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.98] ${
                  vizMode === 'fft'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <AudioWaveform className="h-3.5 w-3.5" />
                Log FFT
              </button>
            </div>
          </div>
        </div>

        <SpectrumCanvas active={isLabPlaying || isPlaying} mode={vizMode} />
      </section>

      {/* Asymmetric 60 / 40 Instrument Layout */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Column (60%) */}
        <div className="flex flex-col gap-5 lg:col-span-7">
          {/* ISO Hearing Check */}
          <section className="sanctuary-card rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <h2 className="font-serif-display text-balance text-xl text-[var(--text-primary)]">
                  ISO Hearing Check
                </h2>
                <span className="font-mono-tech text-xs text-[var(--text-muted)] tabular-nums">
                  125 Hz – 8 kHz
                </span>
              </div>

              {activeLabTool === 'iso' && isLabPlaying && isoAttenuationPct > 0 && (
                <span className="font-mono-tech rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent)] tabular-nums">
                  -{isoAttenuationPct}% comfort trim
                </span>
              )}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {ISO_HEARING_FREQUENCIES.map((hz) => {
                const isSelected = activeLabTool === 'iso' && isLabPlaying && activeIsoHz === hz;
                const attenPct =
                  hz > 4000
                    ? Math.round((1 - fletcherMunsonAttenuationGain(hz)) * 100)
                    : 0;
                return (
                  <button
                    key={hz}
                    type="button"
                    onClick={() => handleIsoClick(hz)}
                    aria-pressed={isSelected}
                    className={`flex flex-col items-start rounded-[14px] border px-3.5 py-2.5 text-left transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.98] ${
                      isSelected
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-on,var(--bg-surface))]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <span className="font-mono-tech text-sm font-medium tabular-nums">
                      {hz >= 1000 ? `${hz / 1000} kHz` : `${hz} Hz`}
                    </span>
                    <span
                      className={`font-mono-tech mt-0.5 text-[11px] tabular-nums ${
                        isSelected ? 'opacity-85' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {attenPct > 0 ? `-${attenPct}% trim` : 'Flat'}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 border-t border-[var(--border-hairline)] pt-4">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
                  <Sliders className="h-3.5 w-3.5" />
                  Test Level
                </span>
                <span className="font-mono-tech font-medium text-[var(--text-primary)] tabular-nums">
                  {Math.round(labVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.05}
                max={0.55}
                step={0.01}
                value={labVolume}
                onChange={(e) => handleLabVolumeChange(parseFloat(e.target.value))}
                aria-label="Test Level"
                className="purehz-slider mt-1.5"
              />
            </div>
          </section>

          {/* Logarithmic Sweep */}
          <section className="sanctuary-card rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <h2 className="font-serif-display text-balance text-xl text-[var(--text-primary)]">
                  Logarithmic Sweep
                </h2>
                <span className="font-mono-tech text-xs text-[var(--text-muted)] tabular-nums">
                  20 Hz – 20 kHz
                </span>
              </div>
              <div className="font-mono-tech text-2xl font-medium tracking-tight text-[var(--text-primary)] tabular-nums">
                {formatHz(sweepHz)}
              </div>
            </div>

            <div className="mt-4">
              <input
                type="range"
                min={0}
                max={1}
                step={0.001}
                value={sweepSliderNorm}
                onChange={(e) => handleScrubSweep(parseFloat(e.target.value))}
                aria-label="Logarithmic frequency sweep position"
                className="purehz-slider"
              />
              <div className="font-mono-tech mt-1 flex justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
                <span>20 Hz</span>
                <span>200 Hz</span>
                <span>2 kHz</span>
                <span>20 kHz</span>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleToggleSweep}
                className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.98] ${
                  isSweeping
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-on,var(--bg-surface))]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--accent-soft)]'
                }`}
              >
                {isSweeping ? (
                  <>
                    <Pause className="h-3.5 w-3.5" />
                    Pause Sweep
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 translate-x-[1px]" />
                    Play Sweep
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleResetSweep}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-transparent px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] transition-[transform,background-color,color] duration-150 ease-out hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:scale-[0.98]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>
          </section>
        </div>

        {/* Right Column (40%) */}
        <div className="flex flex-col gap-5 lg:col-span-5">
          {/* Ear-Tip Seal Check */}
          <section className="sanctuary-card rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-serif-display text-balance text-xl text-[var(--text-primary)]">
                Ear-Tip Seal Check
              </h2>
              <span className="font-mono-tech text-xs text-[var(--text-muted)] tabular-nums">
                20 – 60 Hz
              </span>
            </div>

            <div className="mt-3.5 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => handleSealClick('pulse')}
                aria-pressed={activeLabTool === 'seal' && isLabPlaying && activeSealMode === 'pulse'}
                className={`flex items-center justify-between rounded-full border px-4 py-2.5 text-xs font-medium transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.98] ${
                  activeLabTool === 'seal' && isLabPlaying && activeSealMode === 'pulse'
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-on,var(--bg-surface))]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <span>Sub-Bass Pulse</span>
                <span className="font-mono-tech opacity-85 tabular-nums">38 Hz</span>
              </button>

              <button
                type="button"
                onClick={() => handleSealClick('sweep')}
                aria-pressed={activeLabTool === 'seal' && isLabPlaying && activeSealMode === 'sweep'}
                className={`flex items-center justify-between rounded-full border px-4 py-2.5 text-xs font-medium transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.98] ${
                  activeLabTool === 'seal' && isLabPlaying && activeSealMode === 'sweep'
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-on,var(--bg-surface))]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <span>Sub-Bass Sweep</span>
                <span className="font-mono-tech opacity-85 tabular-nums">20–60 Hz</span>
              </button>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-pretty text-[var(--text-muted)]">
              Firm, even pressure down to 30 Hz confirms a tight seal; a loose fit sounds thin.
            </p>
          </section>

          {/* Stereo & Phase Check */}
          <section className="sanctuary-card rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-serif-display text-balance text-xl text-[var(--text-primary)]">
                Stereo &amp; Phase Check
              </h2>
              <span className="font-mono-tech text-xs text-[var(--text-muted)] tabular-nums">
                250 Hz
              </span>
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2">
              {STEREO_OPTIONS.map((opt) => {
                const isSelected =
                  activeLabTool === 'stereo' && isLabPlaying && activeStereoMode === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    onClick={() => handleStereoClick(opt.mode)}
                    aria-pressed={isSelected}
                    className={`rounded-[14px] border px-3 py-2.5 text-xs font-medium transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.98] ${
                      isSelected
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-on,var(--bg-surface))]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <p className="mt-3 text-xs leading-relaxed text-pretty text-[var(--text-muted)]">
              In-Phase images dead-center; Out-of-Phase sounds wide and hollow.
            </p>
          </section>

          {/* Reference Tuner */}
          <section className="sanctuary-card rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-serif-display text-balance text-xl text-[var(--text-primary)]">
                Reference Tuner
              </h2>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleTunerClick(440)}
                  aria-pressed={activeLabTool === 'tuner' && isLabPlaying && activeTunerHz === 440}
                  className={`font-mono-tech rounded-full border px-4 py-1.5 text-xs font-medium tabular-nums transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.98] ${
                    activeLabTool === 'tuner' && isLabPlaying && activeTunerHz === 440
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-on,var(--bg-surface))]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  440 Hz
                </button>
                <button
                  type="button"
                  onClick={() => handleTunerClick(432)}
                  aria-pressed={activeLabTool === 'tuner' && isLabPlaying && activeTunerHz === 432}
                  className={`font-mono-tech rounded-full border px-4 py-1.5 text-xs font-medium tabular-nums transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.98] ${
                    activeLabTool === 'tuner' && isLabPlaying && activeTunerHz === 432
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-on,var(--bg-surface))]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  432 Hz
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

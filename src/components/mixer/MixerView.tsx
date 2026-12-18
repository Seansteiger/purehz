import { useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronUp,
  CloudLightning,
  CloudRain,
  Download,
  Droplets,
  Flame,
  Trees,
  Waves,
  WifiOff,
  Wind,
  X,
  FileAudio,
  type LucideIcon,
} from 'lucide-react';
import { audioEngine } from '../../audio/AudioEngine';
import {
  clampBeatHz,
  clampCarrierHz,
  computeBinauralPair,
} from '../../audio/dspMath';
import { exportMixToWav } from '../../audio/wavExporter';
import { AMBIENT_TRACKS } from '../../data/ambientTracks';
import { useOfflinePacks } from '../../hooks/useOfflinePacks';
import { formatBytes } from '../../offline/cacheManager';
import { usePureHzStore } from '../../store/usePureHzStore';
import type { FrequencyMode, NoiseColor } from '../../types/audio';
import { AirPodsTip } from '../common/AirPodsTip';
import { TinnitusCalibrator } from './TinnitusCalibrator';

const FREQUENCY_MODES: { id: FrequencyMode; label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'binaural', label: 'Binaural' },
  { id: 'monaural', label: 'Monaural' },
  { id: 'isochronic', label: 'Isochronic' },
  { id: 'warm-drone', label: 'Warm Drone' },
  { id: 'pure-sine', label: 'Pure Sine' },
];

const NOISE_OPTIONS: { id: NoiseColor; label: string; slope: string }[] = [
  { id: 'off', label: 'Off', slope: 'Muted' },
  { id: 'white', label: 'White', slope: 'Flat' },
  { id: 'pink', label: 'Pink', slope: '−3 dB/oct' },
  { id: 'brown', label: 'Brown', slope: '−6 dB/oct' },
  { id: 'green', label: 'Green', slope: '~500 Hz' },
  { id: 'blue', label: 'Blue', slope: '+3 dB/oct' },
  { id: 'violet', label: 'Violet', slope: '+6 dB/oct' },
];

const SOLFEGGIO_CHIPS = [174, 285, 396, 417, 432, 528, 639, 741, 852, 963] as const;

const AMBIENT_ICON_MAP: Record<string, LucideIcon> = {
  CloudRain,
  Waves,
  Wind,
  Flame,
  Trees,
  CloudLightning,
  Droplets,
  Bell,
};

function getBrainwaveBand(beatHz: number): string {
  if (beatHz < 4) return 'Delta';
  if (beatHz < 8) return 'Theta';
  if (beatHz < 13) return 'Alpha';
  if (beatHz < 30) return 'Beta';
  return 'Gamma';
}

export function MixerView() {
  const frequency = usePureHzStore((s) => s.frequency);
  const noise = usePureHzStore((s) => s.noise);
  const ambientVolumes = usePureHzStore((s) => s.ambientVolumes);
  const masterVolume = usePureHzStore((s) => s.masterVolume);
  const tinnitusHz = usePureHzStore((s) => s.tinnitusHz);
  const packStatus = usePureHzStore((s) => s.packStatus);
  const isOnline = usePureHzStore((s) => s.isOnline);

  const updateFrequency = usePureHzStore((s) => s.updateFrequency);
  const updateNoise = usePureHzStore((s) => s.updateNoise);
  const setAmbientVolume = usePureHzStore((s) => s.setAmbientVolume);
  const toggleAmbientTrack = usePureHzStore((s) => s.toggleAmbientTrack);
  const saveCustomMix = usePureHzStore((s) => s.saveCustomMix);

  const { downloadPack } = useOfflinePacks();

  // Channel 1 UI state
  const [expandCarrierRange, setExpandCarrierRange] = useState(
    frequency.carrierHz > 900
  );
  // Channel 2 UI state
  const [calibratorExpanded, setCalibratorExpanded] = useState(
    noise.notchEnabled
  );

  // Save Custom Preset state
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [mixName, setMixName] = useState('');
  const [saveToast, setSaveToast] = useState<string | null>(null);

  // Export WAV modal state
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportMinutes, setExportMinutes] = useState<1 | 5 | 10>(5);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);

  const carrierCheck = clampCarrierHz(frequency.carrierHz);
  const beatCheck = clampBeatHz(frequency.beatHz);
  const isBeatMode =
    frequency.mode === 'binaural' ||
    frequency.mode === 'monaural' ||
    frequency.mode === 'isochronic';
  const isDroneOrSine =
    frequency.mode === 'warm-drone' || frequency.mode === 'pure-sine';
  const binauralPair = computeBinauralPair(carrierCheck.hz, beatCheck.hz);

  const isNotchActive =
    noise.notchEnabled && (noise.color === 'pink' || noise.color === 'white');

  const activeAmbientCount = Object.keys(ambientVolumes).length;

  const sampleRate = audioEngine.getSampleRate();
  const estimatedWavBytes = 44 + exportMinutes * 60 * sampleRate * 2 * 2;

  const handleFrequencyModeChange = (mode: FrequencyMode) => {
    const nextGain =
      mode !== 'off' && frequency.gain <= 0.01 ? 0.28 : frequency.gain;
    updateFrequency({
      mode,
      gain: nextGain,
      droneSubLevel:
        mode === 'warm-drone' ? (frequency.droneSubLevel ?? 0.5) : frequency.droneSubLevel,
    });
  };

  const handleCarrierChange = (rawHz: number) => {
    if (!Number.isFinite(rawHz)) return;
    const { hz } = clampCarrierHz(rawHz);
    if (hz > 900) {
      setExpandCarrierRange(true);
    }
    updateFrequency({ carrierHz: hz });
  };

  const handleNoiseColorChange = (color: NoiseColor) => {
    const nextGain = color !== 'off' && noise.gain <= 0.01 ? 0.52 : noise.gain;
    updateNoise({ color, gain: nextGain });
  };

  const handleSaveCustomMix = (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = mixName.trim() || 'Custom Mix';
    saveCustomMix(finalName);
    setMixName('');
    setSaveModalOpen(false);
    setSaveToast(`Saved "${finalName}" to Sessions`);
    window.setTimeout(() => {
      setSaveToast(null);
    }, 3000);
  };

  const handleExportWav = async () => {
    setIsExporting(true);
    setExportProgress(0);
    setExportError(null);

    try {
      const blob = await exportMixToWav({
        frequency,
        noise,
        tinnitusHz,
        durationSeconds: exportMinutes * 60,
        masterVolume,
        sampleRate,
        onProgress: (p) => setExportProgress(p),
      });

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `purehz-mix-${exportMinutes}min.wav`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportModalOpen(false);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Unable to render WAV export.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Editorial Header */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-serif-display text-3xl sm:text-4xl text-[var(--text-primary)] text-balance">
          Mixer
        </h1>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setSaveModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-full bg-[var(--bg-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] transition-[transform,background-color] duration-150 hover:bg-[var(--accent-soft)] active:scale-[0.98]"
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
            Save Mix
          </button>

          <button
            type="button"
            onClick={() => {
              setExportError(null);
              setExportProgress(0);
              setExportModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-on)] transition-[transform,opacity] duration-150 hover:opacity-92 active:scale-[0.98]"
          >
            <FileAudio className="h-3.5 w-3.5" />
            Export WAV
          </button>
        </div>
      </header>

      {/* Save Confirmation Toast */}
      {saveToast && (
        <div
          role="status"
          className="flex items-center justify-between rounded-[16px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3 text-xs font-medium text-[var(--text-primary)]"
        >
          <span className="inline-flex items-center gap-2">
            <Check className="h-3.5 w-3.5 text-[var(--accent)]" />
            {saveToast}
          </span>
          <button
            type="button"
            onClick={() => setSaveToast(null)}
            aria-label="Dismiss notification"
            className="rounded-full p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:scale-[0.98]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* AirPods / Headphone tip when Binaural is active */}
      {frequency.mode === 'binaural' && <AirPodsTip />}

      {/* 1. Frequency & Entrainment */}
      <section className="rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <span className="font-mono-tech text-[11px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
              01 · Frequency
            </span>
            <h2 className="font-serif-display text-2xl text-[var(--text-primary)] mt-0.5 text-balance">
              Frequency &amp; Entrainment
            </h2>
          </div>

          <span className="font-mono-tech text-xs text-[var(--text-muted)] tabular-nums">
            {frequency.mode === 'off'
              ? 'Muted'
              : `${Math.round(frequency.gain * 100)}%`}
          </span>
        </div>

        {/* Mode Segmented Pills */}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1 rounded-2xl sm:rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-1">
          {FREQUENCY_MODES.map((m) => {
            const active = frequency.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => handleFrequencyModeChange(m.id)}
                aria-pressed={active}
                className={`rounded-xl sm:rounded-full px-2.5 py-2 text-xs font-medium transition-[transform,background-color,color] duration-150 active:scale-[0.98] ${
                  active
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        {/* Contextual Acoustic Readout */}
        {frequency.mode !== 'off' && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-y border-[var(--border-hairline)] py-2.5 text-xs">
            {frequency.mode === 'binaural' && (
              <>
                <span className="text-[var(--text-secondary)]">
                  Stereo headphones · L/R split
                </span>
                <span className="font-mono-tech font-medium text-[var(--text-primary)] tabular-nums">
                  L {binauralPair.leftHz.toFixed(1)} Hz · R {binauralPair.rightHz.toFixed(1)} Hz
                </span>
              </>
            )}

            {frequency.mode === 'monaural' && (
              <span className="text-[var(--text-secondary)]">
                Amplitude pulse · Headphones or speakers
              </span>
            )}

            {frequency.mode === 'isochronic' && (
              <span className="text-[var(--text-secondary)]">
                Smooth rhythmic pulses · Headphones or speakers
              </span>
            )}

            {frequency.mode === 'warm-drone' && (
              <>
                <span className="text-[var(--text-secondary)]">
                  Warm sub-octave pad with soft high-frequency rolloff
                </span>
                <button
                  type="button"
                  onClick={() => handleFrequencyModeChange('pure-sine')}
                  className="rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-[11px] font-medium text-[var(--text-primary)] transition-[transform,background-color] duration-150 hover:bg-[var(--accent-soft)] active:scale-[0.98]"
                >
                  Pure Sine
                </button>
              </>
            )}

            {frequency.mode === 'pure-sine' && (
              <>
                <span className="text-[var(--text-secondary)]">
                  Clean uncolored sine wave
                </span>
                <button
                  type="button"
                  onClick={() => handleFrequencyModeChange('warm-drone')}
                  className="rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-[11px] font-medium text-[var(--text-primary)] transition-[transform,background-color] duration-150 hover:bg-[var(--accent-soft)] active:scale-[0.98]"
                >
                  Warm Drone
                </button>
              </>
            )}
          </div>
        )}

        {frequency.mode !== 'off' && (
          <div className="space-y-4">
            {/* Carrier Frequency Well */}
            <div className="rounded-xl bg-[var(--bg-subtle)]/70 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="carrier-hz-slider"
                  className="text-xs font-medium text-[var(--text-primary)]"
                >
                  Carrier Pitch
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setExpandCarrierRange((v) => !v)}
                    className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono-tech text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] tabular-nums active:scale-[0.98]"
                  >
                    {expandCarrierRange ? '80–1200 Hz' : 'Expand 1200 Hz'}
                  </button>

                  <div className="flex items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1">
                    <input
                      type="number"
                      min={80}
                      max={1200}
                      step={1}
                      value={Math.round(frequency.carrierHz)}
                      onChange={(e) => handleCarrierChange(Number(e.target.value))}
                      aria-label="Carrier frequency numeric input in Hz"
                      className="w-12 bg-transparent text-right font-mono-tech text-xs font-semibold text-[var(--text-primary)] tabular-nums focus:outline-none"
                    />
                    <span className="ml-1 font-mono-tech text-[11px] text-[var(--text-muted)]">
                      Hz
                    </span>
                  </div>
                </div>
              </div>

              <input
                id="carrier-hz-slider"
                type="range"
                min={80}
                max={expandCarrierRange ? 1200 : 900}
                step={1}
                value={Math.min(
                  expandCarrierRange ? 1200 : 900,
                  Math.max(80, frequency.carrierHz)
                )}
                onChange={(e) => handleCarrierChange(parseFloat(e.target.value))}
                className="purehz-slider"
              />

              {carrierCheck.warningHigh && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span className="text-pretty">
                    Above 1,000 Hz ({Math.round(carrierCheck.hz)} Hz), binaural phase cues fade. Lower the pitch or switch to Monaural / Isochronic.
                  </span>
                </div>
              )}
            </div>

            {/* Solfeggio Chips (Warm Drone / Pure Sine) */}
            {isDroneOrSine && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  Solfeggio Tones
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {SOLFEGGIO_CHIPS.map((hz) => {
                    const active = Math.round(frequency.carrierHz) === hz;
                    return (
                      <button
                        key={hz}
                        type="button"
                        onClick={() => handleCarrierChange(hz)}
                        aria-pressed={active}
                        className={`rounded-full px-3 py-1.5 font-mono-tech text-xs font-medium tabular-nums transition-[transform,background-color,color] duration-150 active:scale-[0.98] ${
                          active
                            ? 'bg-[var(--accent)] text-[var(--accent-on)]'
                            : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--accent-soft)]'
                        }`}
                      >
                        {hz} Hz
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Beat Frequency Well (Binaural / Monaural / Isochronic) */}
            {isBeatMode && (
              <div className="rounded-xl bg-[var(--bg-subtle)]/70 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="beat-hz-slider"
                      className="text-xs font-medium text-[var(--text-primary)]"
                    >
                      Pulse Rate
                    </label>
                    <span className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono-tech text-[11px] font-medium text-[var(--text-secondary)]">
                      {getBrainwaveBand(beatCheck.hz)}
                    </span>
                  </div>

                  <span className="font-mono-tech text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                    {beatCheck.hz.toFixed(1)} Hz
                  </span>
                </div>

                <input
                  id="beat-hz-slider"
                  type="range"
                  min={0.5}
                  max={40}
                  step={0.1}
                  value={beatCheck.hz}
                  onChange={(e) =>
                    updateFrequency({
                      beatHz: clampBeatHz(parseFloat(e.target.value)).hz,
                    })
                  }
                  className="purehz-slider"
                />

                {beatCheck.recommendMonauralOrIsochronic &&
                  frequency.mode === 'binaural' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                      <span className="text-pretty">
                        Above 30 Hz, Monaural or Isochronic modulation tracks more reliably than Binaural offset.
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateFrequency({ mode: 'monaural' })}
                          className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] active:scale-[0.98]"
                        >
                          Use Monaural
                        </button>
                        <button
                          type="button"
                          onClick={() => updateFrequency({ mode: 'isochronic' })}
                          className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] active:scale-[0.98]"
                        >
                          Use Isochronic
                        </button>
                      </div>
                    </div>
                  )}
              </div>
            )}

            {/* Channel 1 Gain Well */}
            <div className="rounded-xl bg-[var(--bg-subtle)]/70 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="freq-gain-slider"
                  className="font-medium text-[var(--text-secondary)]"
                >
                  Level
                </label>
                <span className="font-mono-tech font-semibold text-[var(--text-primary)] tabular-nums">
                  {Math.round(frequency.gain * 100)}%
                </span>
              </div>
              <input
                id="freq-gain-slider"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={frequency.gain}
                onChange={(e) =>
                  updateFrequency({ gain: parseFloat(e.target.value) })
                }
                className="purehz-slider"
              />
            </div>
          </div>
        )}
      </section>

      {/* 2. Colored Noise & Tinnitus Notch */}
      <section className="rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <span className="font-mono-tech text-[11px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
              02 · Noise
            </span>
            <h2 className="font-serif-display text-2xl text-[var(--text-primary)] mt-0.5 text-balance">
              Colored Noise &amp; Tinnitus Notch
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {isNotchActive && (
              <span className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-0.5 font-mono-tech text-[11px] font-medium text-[var(--text-primary)] tabular-nums">
                Notched {tinnitusHz.toLocaleString()} Hz
              </span>
            )}
            <span className="font-mono-tech text-xs text-[var(--text-muted)] tabular-nums">
              {noise.color === 'off'
                ? 'Muted'
                : `${Math.round(noise.gain * 100)}%`}
            </span>
          </div>
        </div>

        {/* 7-Color Tactile Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {NOISE_OPTIONS.map((opt) => {
            const active = noise.color === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleNoiseColorChange(opt.id)}
                aria-pressed={active}
                className={`flex flex-col items-start rounded-[14px] border p-3 text-left transition-[transform,background-color,border-color,color] duration-150 active:scale-[0.98] ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-on)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <span className="text-xs font-semibold">{opt.label}</span>
                <span
                  className={`mt-0.5 font-mono-tech text-[10px] tabular-nums ${
                    active ? 'opacity-80' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {opt.slope}
                </span>
              </button>
            );
          })}
        </div>

        {/* Noise Gain Well */}
        {noise.color !== 'off' && (
          <div className="rounded-xl bg-[var(--bg-subtle)]/70 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="noise-gain-slider"
                className="font-medium text-[var(--text-secondary)]"
              >
                Level
              </label>
              <span className="font-mono-tech font-semibold text-[var(--text-primary)] tabular-nums">
                {Math.round(noise.gain * 100)}%
              </span>
            </div>
            <input
              id="noise-gain-slider"
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={noise.gain}
              onChange={(e) =>
                updateNoise({ gain: parseFloat(e.target.value) })
              }
              className="purehz-slider"
            />
          </div>
        )}

        {/* Collapsible Tinnitus Notch */}
        <div className="border-t border-[var(--border-hairline)] pt-4 space-y-4">
          <button
            type="button"
            onClick={() => setCalibratorExpanded((v) => !v)}
            aria-expanded={calibratorExpanded}
            className="flex w-full items-center justify-between text-left py-0.5"
          >
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                Tinnitus Notch Calibration
              </span>
              {isNotchActive && (
                <span className="rounded-[8px] bg-[var(--accent)] px-2 py-0.5 font-mono-tech text-[10px] font-medium text-[var(--accent-on)] tabular-nums">
                  {tinnitusHz.toLocaleString()} Hz
                </span>
              )}
            </div>
            <span className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]">
              {calibratorExpanded ? 'Hide' : 'Configure'}
              {calibratorExpanded ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </span>
          </button>

          {calibratorExpanded && <TinnitusCalibrator />}
        </div>
      </section>

      {/* 3. Ambient Soundscapes */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
          <div>
            <span className="font-mono-tech text-[11px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
              03 · Ambience
            </span>
            <h2 className="font-serif-display text-2xl text-[var(--text-primary)] mt-0.5 text-balance">
              Ambient Soundscapes
            </h2>
          </div>

          <span className="font-mono-tech text-xs text-[var(--text-muted)] tabular-nums">
            {activeAmbientCount === 0
              ? 'No layers active'
              : `${activeAmbientCount} active`}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {AMBIENT_TRACKS.map((track) => {
            const Icon = AMBIENT_ICON_MAP[track.icon] ?? Wind;
            const volume = ambientVolumes[track.id] ?? 0;
            const isTrackActive = volume > 0.001;
            const statusEntry = packStatus[track.id];
            const status = statusEntry?.status ?? 'not-downloaded';
            const progress = statusEntry?.progress ?? 0;
            const isCached = status === 'downloaded';
            const isDownloading = status === 'downloading';
            const offlineBlocked = !isOnline && !isCached;

            return (
              <div
                key={track.id}
                className={`rounded-[20px] border p-5 flex flex-col justify-between gap-3.5 transition-colors ${
                  isTrackActive
                    ? 'border-[var(--accent)] bg-[var(--bg-surface)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface)]'
                }`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border ${
                        isTrackActive
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-on)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <Icon className="h-4 w-4" strokeWidth={1.75} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text-primary)] leading-snug">
                        {track.title}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--text-secondary)] leading-relaxed text-pretty">
                        {track.subtitle}
                      </p>
                    </div>
                  </div>

                  {/* One-tap Download / Cached Button */}
                  <button
                    type="button"
                    disabled={isCached || isDownloading || !isOnline}
                    onClick={() => {
                      void downloadPack(track);
                    }}
                    title={
                      isCached
                        ? 'Available offline'
                        : isDownloading
                          ? `Downloading (${progress}%)`
                          : 'Save offline'
                    }
                    aria-label={
                      isCached
                        ? `${track.title} saved offline`
                        : `Download ${track.title} (${formatBytes(track.approxBytes)})`
                    }
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-full border font-mono-tech text-[10px] font-medium tabular-nums shrink-0 transition-[transform,background-color,color] duration-150 active:scale-[0.98] ${
                      isCached
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 cursor-default'
                        : isDownloading
                          ? 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-45 disabled:cursor-not-allowed'
                    }`}
                  >
                    {isCached ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : isDownloading ? (
                      <span>{progress}%</span>
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                {/* Status Pill & On/Off */}
                <div className="flex items-center justify-between gap-2">
                  {offlineBlocked ? (
                    <span className="inline-flex items-center gap-1 font-mono-tech text-[10px] font-medium text-amber-700 dark:text-amber-300">
                      <WifiOff className="h-3 w-3" />
                      Download needed
                    </span>
                  ) : (
                    <span className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono-tech text-[10px] font-medium text-[var(--text-muted)]">
                      {isCached ? 'Offline' : 'Stream'}
                    </span>
                  )}

                  <button
                    type="button"
                    disabled={offlineBlocked}
                    onClick={() => toggleAmbientTrack(track.id)}
                    aria-pressed={isTrackActive}
                    className={`rounded-full px-3 py-1 text-[11px] font-medium transition-[transform,background-color,color] duration-150 active:scale-[0.98] ${
                      isTrackActive
                        ? 'bg-[var(--accent)] text-[var(--accent-on)]'
                        : 'border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-45 disabled:cursor-not-allowed'
                    }`}
                  >
                    {isTrackActive ? 'On' : 'Off'}
                  </button>
                </div>

                {/* Individual Volume Slider */}
                <div className="flex items-center gap-2.5">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    disabled={offlineBlocked}
                    value={volume}
                    onChange={(e) =>
                      setAmbientVolume(track.id, parseFloat(e.target.value))
                    }
                    aria-label={`${track.title} volume`}
                    className="purehz-slider"
                  />
                  <span className="w-8 text-right font-mono-tech text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
                    {Math.round(volume * 100)}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Save Mix Modal */}
      {saveModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="save-mix-title"
        >
          <form
            onSubmit={handleSaveCustomMix}
            className="w-full max-w-sm rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-lg space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3
                id="save-mix-title"
                className="font-serif-display text-2xl text-[var(--text-primary)]"
              >
                Save Mix
              </h3>
              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                aria-label="Close save dialog"
                className="rounded-full p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:scale-[0.98]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="custom-mix-name"
                className="text-xs font-medium text-[var(--text-secondary)]"
              >
                Name
              </label>
              <input
                id="custom-mix-name"
                type="text"
                autoFocus
                maxLength={48}
                placeholder="e.g. Late Night Brown + 174 Hz"
                value={mixName}
                onChange={(e) => setMixName(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                className="rounded-full bg-[var(--bg-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)] active:scale-[0.98]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-[var(--accent)] px-5 py-2 text-xs font-semibold text-[var(--accent-on)] hover:opacity-92 active:scale-[0.98]"
              >
                Save Mix
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Export WAV Modal */}
      {exportModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="export-wav-title"
        >
          <div className="w-full max-w-md rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-lg space-y-5">
            <div className="flex items-center justify-between">
              <h3
                id="export-wav-title"
                className="font-serif-display text-2xl text-[var(--text-primary)]"
              >
                Export WAV
              </h3>
              <button
                type="button"
                disabled={isExporting}
                onClick={() => setExportModalOpen(false)}
                aria-label="Close export dialog"
                className="rounded-full p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-40 active:scale-[0.98]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-[var(--text-secondary)] leading-relaxed text-pretty">
              Renders your current frequency and noise layers offline into a 16-bit stereo{' '}
              <span className="font-mono-tech">.wav</span> file (
              <span className="font-mono-tech tabular-nums">
                {(sampleRate / 1000).toFixed(1)} kHz
              </span>
              ).
            </p>

            {/* Duration Choices */}
            <div className="space-y-2">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                Duration
              </span>
              <div className="grid grid-cols-3 gap-2">
                {([1, 5, 10] as const).map((mins) => {
                  const selected = exportMinutes === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      disabled={isExporting}
                      onClick={() => setExportMinutes(mins)}
                      aria-pressed={selected}
                      className={`rounded-full border py-2 font-mono-tech text-xs font-semibold tabular-nums transition-[transform,background-color,border-color,color] duration-150 active:scale-[0.98] ${
                        selected
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-on)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--accent-soft)]'
                      }`}
                    >
                      {mins} min
                    </button>
                  );
                })}
              </div>
            </div>

            {/* File Size Estimate */}
            <div className="flex items-center justify-between rounded-xl bg-[var(--bg-subtle)]/70 px-4 py-3 text-xs">
              <span className="text-[var(--text-secondary)]">Estimated Size</span>
              <span className="font-mono-tech font-semibold text-[var(--text-primary)] tabular-nums">
                {formatBytes(estimatedWavBytes)}
              </span>
            </div>

            {/* Progress Bar */}
            {isExporting && (
              <div className="space-y-1.5">
                <div className="flex justify-between font-mono-tech text-[11px] font-medium text-[var(--text-secondary)] tabular-nums">
                  <span>Rendering…</span>
                  <span>{Math.round(exportProgress * 100)}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                  <div
                    className="h-full bg-[var(--accent)] transition-all duration-150"
                    style={{ width: `${Math.round(exportProgress * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {exportError && (
              <p className="text-xs text-red-500">{exportError}</p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isExporting}
                onClick={() => setExportModalOpen(false)}
                className="rounded-full bg-[var(--bg-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)] disabled:opacity-45 active:scale-[0.98]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isExporting}
                onClick={() => {
                  void handleExportWav();
                }}
                className="inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-5 py-2 text-xs font-semibold text-[var(--accent-on)] hover:opacity-92 disabled:opacity-50 active:scale-[0.98]"
              >
                <Download className="h-3.5 w-3.5" />
                {isExporting
                  ? 'Rendering…'
                  : `Download ${exportMinutes}m WAV`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { useEffect } from 'react';
import { Volume2, VolumeX, Minus, Plus } from 'lucide-react';
import { audioEngine } from '../../audio/AudioEngine';
import { logHzToSlider, sliderToLogHz } from '../../audio/dspMath';
import { usePureHzStore } from '../../store/usePureHzStore';
import type { NotchWidthOctaves } from '../../types/audio';

const MIN_TINNITUS_HZ = 1000;
const MAX_TINNITUS_HZ = 12000;

export interface TinnitusCalibratorProps {
  className?: string;
}

export function TinnitusCalibrator({ className = '' }: TinnitusCalibratorProps) {
  const tinnitusHz = usePureHzStore((s) => s.tinnitusHz);
  const tinnitusNotchWidth = usePureHzStore((s) => s.tinnitusNotchWidth);
  const tinnitusPreviewActive = usePureHzStore((s) => s.tinnitusPreviewActive);
  const noise = usePureHzStore((s) => s.noise);

  const setTinnitusHz = usePureHzStore((s) => s.setTinnitusHz);
  const setTinnitusNotchWidth = usePureHzStore((s) => s.setTinnitusNotchWidth);
  const setTinnitusPreviewActive = usePureHzStore((s) => s.setTinnitusPreviewActive);
  const updateNoise = usePureHzStore((s) => s.updateNoise);

  useEffect(() => {
    return () => {
      if (usePureHzStore.getState().tinnitusPreviewActive) {
        audioEngine.stopTinnitusPreview();
        usePureHzStore.getState().setTinnitusPreviewActive(false);
      }
    };
  }, []);

  const sliderNorm = logHzToSlider(tinnitusHz, MIN_TINNITUS_HZ, MAX_TINNITUS_HZ);
  const isNotchEffective =
    noise.notchEnabled && (noise.color === 'pink' || noise.color === 'white');

  const applyFrequency = (nextHz: number) => {
    const clamped = Math.min(MAX_TINNITUS_HZ, Math.max(MIN_TINNITUS_HZ, Math.round(nextHz)));
    setTinnitusHz(clamped);
    if (tinnitusPreviewActive) {
      audioEngine.updateTinnitusPreview(clamped);
    }
  };

  const handleSliderChange = (normValue: number) => {
    const nextHz = sliderToLogHz(normValue, MIN_TINNITUS_HZ, MAX_TINNITUS_HZ);
    applyFrequency(nextHz);
  };

  const handleTogglePreview = async () => {
    if (tinnitusPreviewActive) {
      audioEngine.stopTinnitusPreview();
      setTinnitusPreviewActive(false);
      return;
    }

    try {
      await audioEngine.startTinnitusPreview(tinnitusHz);
      setTinnitusPreviewActive(true);
    } catch {
      setTinnitusPreviewActive(false);
    }
  };

  const handleToggleNotch = () => {
    if (isNotchEffective) {
      updateNoise({ notchEnabled: false });
      return;
    }

    const needsPinkOrWhite = noise.color !== 'pink' && noise.color !== 'white';
    updateNoise({
      color: needsPinkOrWhite ? 'pink' : noise.color,
      gain: noise.gain > 0.01 ? noise.gain : 0.55,
      notchEnabled: true,
      notchWidth: tinnitusNotchWidth,
    });
  };

  const handleWidthChange = (width: NotchWidthOctaves) => {
    setTinnitusNotchWidth(width);
    if (noise.notchEnabled) {
      updateNoise({ notchWidth: width });
    }
  };

  return (
    <div className={`space-y-4 ${className}`}>
      {/* Header & Local Status */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-[var(--text-primary)]">
            Pitch Matcher
          </h4>
          <p className="text-xs text-[var(--text-secondary)] text-pretty">
            Sweep smoothly from 1 kHz to 12 kHz to match your ringing pitch.
          </p>
        </div>

        <span className="font-mono-tech text-[11px] text-[var(--text-muted)]">
          Saved on device
        </span>
      </div>

      {/* Pitch Control Well */}
      <div className="rounded-xl bg-[var(--bg-subtle)]/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono-tech text-2xl font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
              {tinnitusHz.toLocaleString()} Hz
            </span>
            <span className="font-mono-tech text-xs text-[var(--text-muted)] tabular-nums">
              ({(tinnitusHz / 1000).toFixed(2)} kHz)
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => applyFrequency(tinnitusHz - 10)}
              disabled={tinnitusHz <= MIN_TINNITUS_HZ}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono-tech text-xs font-medium text-[var(--text-primary)] tabular-nums transition-[transform,background-color] duration-150 hover:bg-[var(--bg-subtle)] active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Minus className="h-3 w-3" />
              10 Hz
            </button>
            <button
              type="button"
              onClick={() => applyFrequency(tinnitusHz + 10)}
              disabled={tinnitusHz >= MAX_TINNITUS_HZ}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono-tech text-xs font-medium text-[var(--text-primary)] tabular-nums transition-[transform,background-color] duration-150 hover:bg-[var(--bg-subtle)] active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Plus className="h-3 w-3" />
              10 Hz
            </button>
          </div>
        </div>

        <div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.001}
            value={sliderNorm}
            onChange={(e) => handleSliderChange(parseFloat(e.target.value))}
            aria-label="Tinnitus pitch frequency in Hertz"
            className="purehz-slider"
          />
          <div className="mt-1 flex justify-between font-mono-tech text-[11px] text-[var(--text-muted)] tabular-nums">
            <span>1,000 Hz</span>
            <span>3,500 Hz</span>
            <span>6,000 Hz</span>
            <span>12,000 Hz</span>
          </div>
        </div>

        <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              void handleTogglePreview();
            }}
            aria-pressed={tinnitusPreviewActive}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium transition-[transform,background-color,color] duration-150 active:scale-[0.98] ${
              tinnitusPreviewActive
                ? 'bg-[var(--accent)] text-[var(--accent-on)]'
                : 'border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--accent-soft)]'
            }`}
          >
            {tinnitusPreviewActive ? (
              <>
                <VolumeX className="h-3.5 w-3.5" />
                Stop Preview
              </>
            ) : (
              <>
                <Volume2 className="h-3.5 w-3.5" />
                Preview Tone
              </>
            )}
          </button>

          <span className="font-mono-tech text-[11px] text-[var(--text-muted)]">
            Softened above 4 kHz for ear comfort
          </span>
        </div>
      </div>

      {/* Notched Noise & Width Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
        <div className="flex items-center justify-between gap-3 py-1">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              Notched Noise
            </p>
            <p className="text-xs text-[var(--text-muted)] leading-snug">
              Carves your matched pitch out of Pink or White noise
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={isNotchEffective}
            onClick={handleToggleNotch}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors active:scale-[0.98] ${
              isNotchEffective
                ? 'border-[var(--accent)] bg-[var(--accent)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)]'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                isNotchEffective
                  ? 'translate-x-5.5 bg-[var(--accent-on)]'
                  : 'translate-x-1 bg-[var(--text-muted)]'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 py-1">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              Notch Width
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              Bandwidth around pitch
            </p>
          </div>

          <div className="inline-flex rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5 shrink-0">
            {([0.5, 1] as const).map((width) => {
              const selected = tinnitusNotchWidth === width;
              return (
                <button
                  key={width}
                  type="button"
                  onClick={() => handleWidthChange(width)}
                  aria-pressed={selected}
                  className={`rounded-full px-3 py-1 font-mono-tech text-xs font-medium tabular-nums transition-colors active:scale-[0.98] ${
                    selected
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {width === 0.5 ? '0.5 Oct' : '1.0 Oct'}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

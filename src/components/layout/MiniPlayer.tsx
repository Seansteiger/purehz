import { useRef } from 'react';
import { Moon, Pause, Play, Volume1, Volume2, VolumeX } from 'lucide-react';
import { usePureHzStore } from '../../store/usePureHzStore';
import type { FrequencyConfig, NoiseColor, NoiseConfig } from '../../types/audio';
import { formatCountdownMMSS } from '../common/SleepTimerModal';

const NOISE_LABELS: Record<Exclude<NoiseColor, 'off'>, string> = {
  white: 'White',
  pink: 'Pink',
  brown: 'Brown',
  green: 'Green',
  blue: 'Blue',
  violet: 'Violet',
};

function formatHz(hz: number): string {
  return Number.isInteger(hz) ? `${hz} Hz` : `${hz.toFixed(1)} Hz`;
}

function buildAcousticReadout(
  frequency: FrequencyConfig,
  noise: NoiseConfig,
  tinnitusHz: number,
  ambientVolumes: Record<string, number>,
): string {
  const parts: string[] = [];

  if (frequency.mode !== 'off') {
    const carrier = formatHz(frequency.carrierHz);
    const beat = formatHz(frequency.beatHz);
    switch (frequency.mode) {
      case 'binaural':
        parts.push(`${beat} Binaural · ${carrier}`);
        break;
      case 'monaural':
        parts.push(`${beat} Monaural · ${carrier}`);
        break;
      case 'isochronic':
        parts.push(`${beat} Isochronic · ${carrier}`);
        break;
      case 'warm-drone':
        parts.push(`Warm Drone · ${carrier}`);
        break;
      case 'pure-sine':
        parts.push(`Pure Sine · ${carrier}`);
        break;
    }
  }

  if (noise.color !== 'off') {
    const label = NOISE_LABELS[noise.color];
    const hasNotch =
      noise.notchEnabled && (noise.color === 'pink' || noise.color === 'white');
    if (hasNotch) {
      parts.push(`${label} · Notched ${(tinnitusHz / 1000).toFixed(1)} kHz`);
    } else {
      parts.push(label);
    }
  }

  const activeAmbientCount = Object.values(ambientVolumes).filter((v) => v > 0.001).length;
  if (activeAmbientCount > 0) {
    parts.push(`${activeAmbientCount} Ambient`);
  }

  return parts.length > 0 ? parts.join(' · ') : 'All channels muted';
}

export interface MiniPlayerProps {
  onOpenSleepTimer: () => void;
}

export function MiniPlayer({ onOpenSleepTimer }: MiniPlayerProps) {
  const isPlaying = usePureHzStore((state) => state.isPlaying);
  const togglePlay = usePureHzStore((state) => state.togglePlay);
  const activeTitle = usePureHzStore((state) => state.activeTitle);
  const frequency = usePureHzStore((state) => state.frequency);
  const noise = usePureHzStore((state) => state.noise);
  const tinnitusHz = usePureHzStore((state) => state.tinnitusHz);
  const ambientVolumes = usePureHzStore((state) => state.ambientVolumes);
  const masterVolume = usePureHzStore((state) => state.masterVolume);
  const setMasterVolume = usePureHzStore((state) => state.setMasterVolume);
  const sleepTimerEndsAt = usePureHzStore((state) => state.sleepTimerEndsAt);
  const sleepTimerRemainingSec = usePureHzStore((state) => state.sleepTimerRemainingSec);
  const isSleepFading = usePureHzStore((state) => state.isSleepFading);

  const lastNonZeroVolumeRef = useRef(0.72);
  if (masterVolume > 0.01) {
    lastNonZeroVolumeRef.current = masterVolume;
  }

  const readout = buildAcousticReadout(frequency, noise, tinnitusHz, ambientVolumes);
  const isTimerActive = sleepTimerEndsAt !== null && sleepTimerRemainingSec !== null;

  const VolumeIcon =
    masterVolume <= 0.005 ? VolumeX : masterVolume < 0.45 ? Volume1 : Volume2;

  const handleToggleMute = () => {
    if (masterVolume > 0.005) {
      setMasterVolume(0);
    } else {
      setMasterVolume(lastNonZeroVolumeRef.current || 0.72);
    }
  };

  return (
    <aside
      aria-label="Now playing bar"
      className="pointer-events-none fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 md:inset-x-0 md:bottom-5 md:pl-60"
    >
      <div className="mx-auto w-full max-w-5xl md:px-8 lg:px-12">
        <div className="pointer-events-auto mx-auto flex w-full max-w-3xl items-center gap-3 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)]/92 px-2.5 py-2 shadow-[0_8px_32px_rgba(28,25,23,0.08),inset_0_1px_0_0_var(--bevel-top)] backdrop-blur-xl dark:shadow-[0_12px_36px_rgba(0,0,0,0.45),inset_0_1px_0_0_var(--bevel-top)] sm:gap-3.5 sm:px-3">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause audio playback' : 'Start audio playback'}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-on)] transition-[background-color,transform] duration-150 hover:bg-[var(--accent-hover)] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)]"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4 translate-x-[1px] fill-current" aria-hidden="true" />
            )}
          </button>

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-[var(--text-primary)]">
              {activeTitle}
            </p>
            <p className="font-mono-tech truncate text-[11px] text-[var(--text-muted)] tabular-nums">
              {readout}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={masterVolume <= 0.005 ? 'Unmute master volume' : 'Mute master volume'}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                <VolumeIcon className="h-4 w-4" aria-hidden="true" />
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={masterVolume}
                onChange={(e) => setMasterVolume(Number.parseFloat(e.target.value))}
                aria-label="Master volume"
                className="purehz-slider !w-14 sm:!w-24 lg:!w-28"
              />
            </div>

            <button
              type="button"
              onClick={onOpenSleepTimer}
              aria-label={
                isTimerActive
                  ? `Sleep timer active: ${formatCountdownMMSS(sleepTimerRemainingSec)}`
                  : 'Open sleep timer'
              }
              className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                isTimerActive
                  ? `bg-[var(--accent-soft)] text-[var(--accent-ink)] ${
                      isSleepFading ? 'animate-pulse' : ''
                    }`
                  : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]/80'
              }`}
            >
              <Moon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {isTimerActive ? (
                <span className="font-mono-tech tabular-nums">
                  {formatCountdownMMSS(sleepTimerRemainingSec)}
                </span>
              ) : (
                <span className="hidden sm:inline">Timer</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}

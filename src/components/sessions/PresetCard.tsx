import { Star } from 'lucide-react';
import type { Preset } from '../../types/audio';
import { CardSpotlight } from '../common/CardSpotlight';
import { EvidenceBadge } from '../common/EvidenceBadge';

export interface PresetCardProps {
  preset: Preset;
  isActive: boolean;
  isPlaying: boolean;
  isFavorite: boolean;
  onSelect: () => void;
  onToggleFavorite: () => void;
}

const NOISE_LABELS: Record<string, string> = {
  white: 'White Noise',
  pink: 'Pink Noise',
  brown: 'Brown Noise',
  green: 'Green Noise',
  blue: 'Blue Noise',
  violet: 'Violet Noise',
};

function formatPresetSpec(preset: Preset): string {
  const parts: string[] = [];
  const { frequency, noise } = preset;

  if (frequency.mode === 'binaural') {
    parts.push(`${frequency.beatHz} Hz Binaural`, `${frequency.carrierHz} Hz`);
  } else if (frequency.mode === 'monaural') {
    parts.push(`${frequency.beatHz} Hz Monaural`, `${frequency.carrierHz} Hz`);
  } else if (frequency.mode === 'isochronic') {
    parts.push(`${frequency.beatHz} Hz Isochronic`, `${frequency.carrierHz} Hz`);
  } else if (frequency.mode === 'warm-drone') {
    parts.push('Warm Drone', `${frequency.carrierHz} Hz`);
  } else if (frequency.mode === 'pure-sine') {
    parts.push('Pure Sine', `${frequency.carrierHz} Hz`);
  }

  if (noise.color !== 'off') {
    const label = NOISE_LABELS[noise.color] ?? `${noise.color} Noise`;
    parts.push(noise.notchEnabled ? `Notched ${label}` : label);
  }

  return parts.join(' · ') || 'Custom Soundscape';
}

export function PresetCard({
  preset,
  isActive,
  isPlaying,
  isFavorite,
  onSelect,
  onToggleFavorite,
}: PresetCardProps) {
  const specLine = formatPresetSpec(preset);

  return (
    <CardSpotlight
      active={isActive}
      className="group cursor-pointer p-5 transition-transform duration-150 active:scale-[0.99]"
    >
      <div
        role="button"
        tabIndex={0}
        onClick={onSelect}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect();
          }
        }}
        aria-pressed={isActive}
        className="flex h-full flex-col justify-between text-left select-none rounded-[12px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      >
        <div>
          <div className="flex items-center justify-between gap-3">
            <EvidenceBadge evidence={preset.evidence} label={preset.badgeLabel} />

            <div className="flex items-center gap-2 shrink-0">
              <span
                className={`inline-flex items-center gap-1.5 font-mono-tech text-[11px] uppercase tracking-[0.06em] tabular-nums ${
                  isPlaying
                    ? 'font-medium text-[var(--accent)]'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                {isPlaying && (
                  <span className="flex items-end gap-[2px] h-2.5" aria-hidden="true">
                    <span className="w-[2px] h-1.5 rounded-full bg-current animate-pulse" />
                    <span className="w-[2px] h-2.5 rounded-full bg-current animate-pulse [animation-delay:150ms]" />
                    <span className="w-[2px] h-1 rounded-full bg-current animate-pulse [animation-delay:300ms]" />
                  </span>
                )}
                {isPlaying ? 'Playing' : 'Listen'}
              </span>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite();
                }}
                aria-label={
                  isFavorite
                    ? `Remove ${preset.name} from saved`
                    : `Save ${preset.name}`
                }
                aria-pressed={isFavorite}
                className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition-[transform,background-color,color] duration-150 hover:scale-105 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                  isFavorite
                    ? 'bg-amber-500/12 text-amber-600 dark:text-amber-400'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Star
                  className="h-3.5 w-3.5"
                  fill={isFavorite ? 'currentColor' : 'none'}
                  strokeWidth={1.75}
                />
              </button>
            </div>
          </div>

          <h3 className="font-serif-display text-[24px] leading-snug text-[var(--text-primary)] mt-2.5 text-balance">
            {preset.name}
          </h3>

          <p className="text-[13px] text-[var(--text-secondary)] mt-1 leading-relaxed text-pretty">
            {preset.subtitle}
          </p>
        </div>

        <p className="font-mono-tech text-[11px] text-[var(--text-muted)] mt-3 tabular-nums">
          {specLine}
        </p>
      </div>
    </CardSpotlight>
  );
}

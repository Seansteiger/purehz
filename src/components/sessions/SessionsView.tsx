import { useState } from 'react';
import {
  Play,
  Pause,
  Trash2,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Star,
} from 'lucide-react';
import { PRESETS } from '../../data/presets';
import { usePureHzStore } from '../../store/usePureHzStore';
import type {
  CustomMix,
  FrequencyConfig,
  NoiseConfig,
  PresetCategory,
} from '../../types/audio';
import { AcousticRings } from '../common/AcousticRings';
import { AirPodsTip } from '../common/AirPodsTip';
import { TinnitusCalibrator } from '../mixer/TinnitusCalibrator';
import { PresetCard } from './PresetCard';

type FilterTab = 'all' | PresetCategory | 'favorites';

const CATEGORY_SECTIONS: { id: PresetCategory; title: string }[] = [
  { id: 'focus', title: 'Focus & Clarity' },
  { id: 'sleep', title: 'Sleep & Rest' },
  { id: 'calm', title: 'Calm & Sound Bath' },
  { id: 'tinnitus', title: 'Tinnitus Relief' },
];

const SOLFEGGIO_CHIPS = [174, 285, 396, 417, 432, 528, 639, 741, 852, 963] as const;

function summarizeCustomMix(mix: CustomMix): string {
  const parts: string[] = [];
  if (mix.frequency.mode !== 'off') {
    if (
      mix.frequency.mode === 'binaural' ||
      mix.frequency.mode === 'monaural' ||
      mix.frequency.mode === 'isochronic'
    ) {
      parts.push(`${mix.frequency.beatHz} Hz ${mix.frequency.mode}`);
    } else {
      parts.push(
        `${mix.frequency.carrierHz} Hz ${mix.frequency.mode === 'warm-drone' ? 'Drone' : 'Sine'}`
      );
    }
  }
  if (mix.noise.color !== 'off') {
    parts.push(`${mix.noise.notchEnabled ? 'Notched ' : ''}${mix.noise.color} noise`);
  }
  const ambientCount = Object.keys(mix.ambientLayers).length;
  if (ambientCount > 0) {
    parts.push(`${ambientCount} ambient`);
  }
  return parts.join(' · ') || 'Custom configuration';
}

function buildHeroEyebrow(
  isPlaying: boolean,
  frequency: FrequencyConfig,
  noise: NoiseConfig,
  ambientCount: number
): string {
  const parts: string[] = [isPlaying ? 'PLAYING' : 'READY TO LISTEN'];

  if (
    frequency.mode === 'binaural' ||
    frequency.mode === 'monaural' ||
    frequency.mode === 'isochronic'
  ) {
    parts.push(
      `${frequency.beatHz} HZ ${frequency.mode.toUpperCase()}`,
      `${Math.round(frequency.carrierHz)} HZ`
    );
  } else if (frequency.mode === 'warm-drone') {
    parts.push('WARM DRONE', `${Math.round(frequency.carrierHz)} HZ`);
  } else if (frequency.mode === 'pure-sine') {
    parts.push('PURE SINE', `${Math.round(frequency.carrierHz)} HZ`);
  }

  if (noise.color !== 'off') {
    parts.push(
      `${noise.notchEnabled ? 'NOTCHED ' : ''}${noise.color.toUpperCase()} NOISE`
    );
  }

  if (frequency.mode === 'off' && noise.color === 'off' && ambientCount > 0) {
    parts.push(`${ambientCount} AMBIENT`);
  }

  return parts.join(' · ');
}

function buildRingsLabel(
  frequency: FrequencyConfig,
  noise: NoiseConfig,
  tinnitusHz: number
): string {
  if (
    frequency.mode === 'binaural' ||
    frequency.mode === 'monaural' ||
    frequency.mode === 'isochronic'
  ) {
    return `${frequency.beatHz} Hz`;
  }
  if (frequency.mode === 'warm-drone' || frequency.mode === 'pure-sine') {
    return `${Math.round(frequency.carrierHz)} Hz`;
  }
  if (noise.notchEnabled && (noise.color === 'pink' || noise.color === 'white')) {
    return `${tinnitusHz} Hz`;
  }
  if (noise.color !== 'off') {
    return `${noise.color.charAt(0).toUpperCase()}${noise.color.slice(1)}`;
  }
  return 'PureHz';
}

export function SessionsView() {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [droneMode, setDroneMode] = useState<'warm-drone' | 'pure-sine'>('warm-drone');
  const [pitchMatcherOpen, setPitchMatcherOpen] = useState(false);

  const activePresetId = usePureHzStore((s) => s.activePresetId);
  const activeTitle = usePureHzStore((s) => s.activeTitle);
  const isPlaying = usePureHzStore((s) => s.isPlaying);
  const frequency = usePureHzStore((s) => s.frequency);
  const noise = usePureHzStore((s) => s.noise);
  const ambientVolumes = usePureHzStore((s) => s.ambientVolumes);
  const favoritePresetIds = usePureHzStore((s) => s.favoritePresetIds);
  const customMixes = usePureHzStore((s) => s.customMixes);
  const tinnitusHz = usePureHzStore((s) => s.tinnitusHz);
  const tinnitusNotchWidth = usePureHzStore((s) => s.tinnitusNotchWidth);

  const selectPreset = usePureHzStore((s) => s.selectPreset);
  const togglePlay = usePureHzStore((s) => s.togglePlay);
  const toggleFavorite = usePureHzStore((s) => s.toggleFavorite);
  const loadCustomMix = usePureHzStore((s) => s.loadCustomMix);
  const deleteCustomMix = usePureHzStore((s) => s.deleteCustomMix);
  const updateFrequency = usePureHzStore((s) => s.updateFrequency);
  const play = usePureHzStore((s) => s.play);
  const setActiveTab = usePureHzStore((s) => s.setActiveTab);

  const handleSelectPreset = (presetId: string) => {
    if (activePresetId === presetId) {
      togglePlay();
    } else {
      selectPreset(presetId, true);
    }
  };

  const handleAuditionSolfeggio = (hz: number) => {
    updateFrequency({
      mode: droneMode,
      carrierHz: hz,
      beatHz: 0,
      gain: frequency.gain > 0.02 ? frequency.gain : 0.28,
      droneSubLevel: droneMode === 'warm-drone' ? 0.5 : undefined,
    });
    play();
  };

  const handleSwitchDroneType = (nextMode: 'warm-drone' | 'pure-sine') => {
    setDroneMode(nextMode);
    if (frequency.mode === 'warm-drone' || frequency.mode === 'pure-sine') {
      updateFrequency({
        mode: nextMode,
        droneSubLevel: nextMode === 'warm-drone' ? 0.5 : undefined,
      });
    }
  };

  const filterPills: { id: FilterTab; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'focus', label: 'Focus' },
    { id: 'sleep', label: 'Sleep' },
    { id: 'calm', label: 'Calm' },
    { id: 'tinnitus', label: 'Tinnitus' },
    { id: 'favorites', label: 'Saved' },
  ];

  const activePreset = PRESETS.find((p) => p.id === activePresetId);
  const ambientCount = Object.keys(ambientVolumes).length;
  const heroEyebrow = buildHeroEyebrow(isPlaying, frequency, noise, ambientCount);
  const heroDescription = activePreset
    ? activePreset.subtitle
    : 'Balanced custom mix shaped in the mixer.';
  const conciseHzLabel = buildRingsLabel(frequency, noise, tinnitusHz);

  const favoritePresets = PRESETS.filter((p) => favoritePresetIds.includes(p.id));
  const visibleSections =
    filter === 'all'
      ? CATEGORY_SECTIONS
      : filter === 'favorites'
        ? []
        : CATEGORY_SECTIONS.filter((sec) => sec.id === filter);

  const showCustomMixes =
    customMixes.length > 0 && (filter === 'all' || filter === 'favorites');

  return (
    <div className="space-y-8">
      {/* Asymmetric 60/40 Sanctuary Hero Stage */}
      <section
        aria-label="Current session"
        className="rounded-[24px] sanctuary-card bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-6 sm:p-8"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 md:gap-8">
          <div className="md:w-[60%] min-w-0 space-y-4">
            <p className="font-mono-tech text-[11px] uppercase tracking-[0.08em] text-[var(--accent)] tabular-nums">
              {heroEyebrow}
            </p>

            <h1 className="font-serif-display text-3xl sm:text-[42px] leading-[1.08] text-[var(--text-primary)] text-balance">
              {activeTitle}
            </h1>

            <p className="text-sm sm:text-[15px] text-[var(--text-secondary)] max-w-lg leading-relaxed text-pretty">
              {heroDescription}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={togglePlay}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--accent)] text-[var(--accent-on)] px-6 py-2.5 text-sm font-semibold transition-[transform,opacity] duration-150 ease-out hover:opacity-92 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2"
              >
                {isPlaying ? (
                  <>
                    <Pause className="h-4 w-4 fill-current" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 fill-current translate-x-[1px]" />
                    Listen
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('mixer')}
                className="inline-flex items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-primary)] px-5 py-2.5 text-sm font-medium transition-[transform,background-color] duration-150 ease-out hover:bg-[var(--accent-soft)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                Customize in Mixer
              </button>
            </div>
          </div>

          <div className="hidden sm:flex md:w-[40%] items-center justify-center shrink-0">
            <AcousticRings label={conciseHzLabel} isPlaying={isPlaying} />
          </div>
        </div>
      </section>

      {/* AirPods / Headphone tip when Binaural is active */}
      {frequency.mode === 'binaural' && <AirPodsTip />}

      {/* Category Filter Pills */}
      <div
        className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1"
        role="tablist"
        aria-label="Session categories"
      >
        {filterPills.map((pill) => {
          const active = filter === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(pill.id)}
              className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-medium transition-[transform,background-color,color] duration-150 active:scale-[0.98] ${
                active
                  ? 'bg-[var(--text-primary)] text-[var(--bg-surface)]'
                  : 'bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              {pill.label}
            </button>
          );
        })}
      </div>

      {/* Saved Custom Mixes */}
      {showCustomMixes && (
        <section className="space-y-3.5">
          <div className="flex items-baseline justify-between">
            <h2 className="font-serif-display text-2xl text-[var(--text-primary)] text-balance">
              Saved Mixes
            </h2>
            <span className="font-mono-tech text-[11px] text-[var(--text-muted)] tabular-nums">
              {customMixes.length}
            </span>
          </div>

          <div className="rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)] overflow-hidden">
            {customMixes.map((mix) => {
              const isMixActive = activePresetId === null && activeTitle === mix.name;
              const isMixPlaying = isMixActive && isPlaying;
              return (
                <div
                  key={mix.id}
                  className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-[var(--bg-subtle)]/40"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                      {mix.name}
                    </p>
                    <p className="mt-0.5 font-mono-tech text-[11px] text-[var(--text-muted)] truncate tabular-nums">
                      {summarizeCustomMix(mix)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        isMixActive ? togglePlay() : loadCustomMix(mix.id)
                      }
                      aria-label={
                        isMixPlaying ? `Pause ${mix.name}` : `Play ${mix.name}`
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-on)] transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98]"
                    >
                      {isMixPlaying ? (
                        <Pause className="h-3.5 w-3.5 fill-current" />
                      ) : (
                        <Play className="h-3.5 w-3.5 fill-current translate-x-[1px]" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteCustomMix(mix.id)}
                      aria-label={`Delete ${mix.name}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] transition-[transform,background-color,color] duration-150 hover:bg-[var(--bg-subtle)] hover:text-red-500 active:scale-[0.98]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Saved / Favorites View */}
      {filter === 'favorites' && (
        <section className="space-y-4">
          {favoritePresets.length === 0 && customMixes.length === 0 ? (
            <div className="rounded-[20px] border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] p-10 text-center space-y-2">
              <div className="mx-auto inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                <Star className="h-4 w-4" />
              </div>
              <p className="font-serif-display text-xl text-[var(--text-primary)]">
                Nothing saved yet
              </p>
              <p className="text-xs text-[var(--text-secondary)] text-pretty">
                Tap the star on any session or save a mix from the mixer.
              </p>
            </div>
          ) : (
            favoritePresets.length > 0 && (
              <div className="space-y-4">
                <h2 className="font-serif-display text-2xl text-[var(--text-primary)] text-balance">
                  Starred Sessions
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {favoritePresets.map((preset) => (
                    <PresetCard
                      key={preset.id}
                      preset={preset}
                      isActive={activePresetId === preset.id}
                      isPlaying={activePresetId === preset.id && isPlaying}
                      isFavorite={true}
                      onSelect={() => handleSelectPreset(preset.id)}
                      onToggleFavorite={() => toggleFavorite(preset.id)}
                    />
                  ))}
                </div>
              </div>
            )
          )}
        </section>
      )}

      {/* Curated Category Sections */}
      {visibleSections.map((section) => {
        const presets = PRESETS.filter((p) => p.category === section.id);
        return (
          <section key={section.id} className="space-y-4">
            <h2 className="font-serif-display text-2xl text-[var(--text-primary)] text-balance">
              {section.title}
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {presets.map((preset) => (
                <PresetCard
                  key={preset.id}
                  preset={preset}
                  isActive={activePresetId === preset.id}
                  isPlaying={activePresetId === preset.id && isPlaying}
                  isFavorite={favoritePresetIds.includes(preset.id)}
                  onSelect={() => handleSelectPreset(preset.id)}
                  onToggleFavorite={() => toggleFavorite(preset.id)}
                />
              ))}
            </div>

            {/* Solfeggio Harmonic Bar under Calm & Sound Bath */}
            {section.id === 'calm' && (
              <div className="rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-serif-display text-xl text-[var(--text-primary)]">
                    Solfeggio Tones
                  </h3>

                  <div className="inline-flex rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-1">
                    {(
                      [
                        { id: 'warm-drone', label: 'Warm Drone' },
                        { id: 'pure-sine', label: 'Pure Sine' },
                      ] as const
                    ).map((opt) => {
                      const active = droneMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleSwitchDroneType(opt.id)}
                          aria-pressed={active}
                          className={`rounded-full px-3.5 py-1 text-xs font-medium transition-[transform,background-color,color] duration-150 active:scale-[0.98] ${
                            active
                              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {SOLFEGGIO_CHIPS.map((hz) => {
                    const isSelected =
                      (frequency.mode === 'warm-drone' ||
                        frequency.mode === 'pure-sine') &&
                      Math.round(frequency.carrierHz) === hz;
                    return (
                      <button
                        key={hz}
                        type="button"
                        onClick={() => handleAuditionSolfeggio(hz)}
                        aria-pressed={isSelected}
                        className={`rounded-full px-3.5 py-1.5 font-mono-tech text-xs font-medium tabular-nums transition-[transform,background-color,color] duration-150 active:scale-[0.98] ${
                          isSelected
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

            {/* Tinnitus Calibration Strip under Tinnitus Relief */}
            {section.id === 'tinnitus' && (
              <div className="rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-baseline gap-2.5">
                    <span className="text-sm font-medium text-[var(--text-primary)]">
                      Saved Calibration
                    </span>
                    <span className="rounded-[8px] bg-[var(--bg-subtle)] px-2.5 py-1 font-mono-tech text-xs text-[var(--text-secondary)] tabular-nums">
                      {tinnitusHz.toLocaleString()} Hz ·{' '}
                      {tinnitusNotchWidth === 0.5 ? '0.5' : '1.0'} oct notch
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPitchMatcherOpen((v) => !v)}
                      aria-expanded={pitchMatcherOpen}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] transition-[transform,background-color] duration-150 hover:bg-[var(--accent-soft)] active:scale-[0.98]"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      Pitch Matcher
                      {pitchMatcherOpen ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('mixer')}
                      className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] transition-[transform,color,background-color] duration-150 hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:scale-[0.98]"
                    >
                      Open Mixer
                    </button>
                  </div>
                </div>

                {pitchMatcherOpen && (
                  <div className="border-t border-[var(--border-hairline)] pt-4">
                    <TinnitusCalibrator />
                  </div>
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

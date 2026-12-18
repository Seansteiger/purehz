import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { PRESETS } from '../data/presets';
import type { StorageEstimateInfo } from '../offline/cacheManager';
import type {
  AppTab,
  CustomMix,
  DownloadStatus,
  FrequencyConfig,
  LabTool,
  NoiseConfig,
  NotchWidthOctaves,
  PresetCategory,
} from '../types/audio';

export type ThemeMode = 'light' | 'dark';

export interface PackStatusEntry {
  status: DownloadStatus;
  progress: number;
  bytes?: number;
  downloadedAt?: number;
}

const CATEGORY_LABELS: Record<PresetCategory, string> = {
  focus: 'Focus',
  sleep: 'Sleep',
  calm: 'Calm & Sound Bath',
  tinnitus: 'Tinnitus Relief',
};

const initialPreset = PRESETS[0];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function toCustomTitle(currentTitle: string, wasPreset: boolean): string {
  if (!wasPreset) return currentTitle;
  return currentTitle.endsWith(' (Custom)') ? currentTitle : `${currentTitle} (Custom)`;
}

function createMixId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `mix-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export interface PureHzState {
  // Persisted state
  theme: ThemeMode;
  masterVolume: number;
  favoritePresetIds: string[];
  customMixes: CustomMix[];
  tinnitusHz: number;
  tinnitusNotchWidth: NotchWidthOctaves;
  airpodsTipDismissed: boolean;
  wakeLockEnabled: boolean;

  // Ephemeral state
  activeTab: AppTab;
  isPlaying: boolean;
  activePresetId: string | null;
  activeTitle: string;
  activeCategoryLabel: string;
  frequency: FrequencyConfig;
  noise: NoiseConfig;
  ambientVolumes: Record<string, number>;
  sleepTimerTotalMin: number | null;
  sleepTimerEndsAt: number | null;
  sleepTimerRemainingSec: number | null;
  isSleepFading: boolean;
  tinnitusPreviewActive: boolean;
  activeLabTool: LabTool | null;
  isLabPlaying: boolean;
  packStatus: Record<string, PackStatusEntry>;
  storageEstimate: StorageEstimateInfo;
  isOnline: boolean;

  // Actions
  setActiveTab: (tab: AppTab) => void;
  toggleTheme: () => void;
  setTheme: (theme: ThemeMode) => void;
  setMasterVolume: (vol: number) => void;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  selectPreset: (presetId: string, autoPlay?: boolean) => void;
  nextPreset: () => void;
  prevPreset: () => void;
  updateFrequency: (patch: Partial<FrequencyConfig>) => void;
  updateNoise: (patch: Partial<NoiseConfig>) => void;
  setAmbientVolume: (trackId: string, volume: number) => void;
  toggleAmbientTrack: (trackId: string) => void;
  toggleFavorite: (presetId: string) => void;
  saveCustomMix: (name: string) => void;
  loadCustomMix: (mixId: string) => void;
  deleteCustomMix: (mixId: string) => void;
  setTinnitusHz: (hz: number) => void;
  setTinnitusNotchWidth: (width: NotchWidthOctaves) => void;
  setTinnitusPreviewActive: (active: boolean) => void;
  dismissAirpodsTip: () => void;
  setWakeLockEnabled: (enabled: boolean) => void;
  startSleepTimer: (minutes: number) => void;
  cancelSleepTimer: () => void;
  setSleepTimerRemaining: (sec: number | null) => void;
  setSleepFading: (fading: boolean) => void;
  setLabState: (tool: LabTool | null, playing: boolean) => void;
  setPackStatus: (id: string, patch: PackStatusEntry) => void;
  setStorageEstimate: (est: StorageEstimateInfo) => void;
  setIsOnline: (online: boolean) => void;
}

export const usePureHzStore = create<PureHzState>()(
  persist(
    (set, get) => ({
      // Persisted defaults
      theme: 'light',
      masterVolume: 0.72,
      favoritePresetIds: [],
      customMixes: [],
      tinnitusHz: 4000,
      tinnitusNotchWidth: 1,
      airpodsTipDismissed: false,
      wakeLockEnabled: false,

      // Ephemeral defaults
      activeTab: 'sessions',
      isPlaying: false,
      activePresetId: initialPreset.id,
      activeTitle: initialPreset.name,
      activeCategoryLabel: CATEGORY_LABELS[initialPreset.category],
      frequency: { ...initialPreset.frequency },
      noise: { ...initialPreset.noise },
      ambientVolumes: {},
      sleepTimerTotalMin: null,
      sleepTimerEndsAt: null,
      sleepTimerRemainingSec: null,
      isSleepFading: false,
      tinnitusPreviewActive: false,
      activeLabTool: null,
      isLabPlaying: false,
      packStatus: {},
      storageEstimate: { usageBytes: 0, quotaBytes: 0, supported: false },
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,

      // Actions
      setActiveTab: (tab) => set({ activeTab: tab }),

      toggleTheme: () =>
        set((state) => ({ theme: state.theme === 'light' ? 'dark' : 'light' })),

      setTheme: (theme) => set({ theme }),

      setMasterVolume: (vol) => set({ masterVolume: clamp(vol, 0, 1) }),

      play: () => set({ isPlaying: true }),

      pause: () => set({ isPlaying: false }),

      togglePlay: () => set((state) => ({ isPlaying: !state.isPlaying })),

      selectPreset: (presetId, autoPlay = true) => {
        const preset = PRESETS.find((p) => p.id === presetId);
        if (!preset) return;

        set({
          activePresetId: preset.id,
          activeTitle: preset.name,
          activeCategoryLabel: CATEGORY_LABELS[preset.category],
          frequency: { ...preset.frequency },
          noise: { ...preset.noise },
          ambientVolumes: {},
          isPlaying: autoPlay,
        });
      },

      nextPreset: () => {
        const { activePresetId, selectPreset } = get();
        if (PRESETS.length === 0) return;
        const currentIndex = activePresetId
          ? PRESETS.findIndex((p) => p.id === activePresetId)
          : -1;
        const nextIndex = (currentIndex + 1) % PRESETS.length;
        selectPreset(PRESETS[nextIndex].id, true);
      },

      prevPreset: () => {
        const { activePresetId, selectPreset } = get();
        if (PRESETS.length === 0) return;
        const currentIndex = activePresetId
          ? PRESETS.findIndex((p) => p.id === activePresetId)
          : 0;
        const prevIndex =
          currentIndex <= 0 ? PRESETS.length - 1 : currentIndex - 1;
        selectPreset(PRESETS[prevIndex].id, true);
      },

      updateFrequency: (patch) =>
        set((state) => {
          const wasPreset = state.activePresetId !== null;
          return {
            frequency: { ...state.frequency, ...patch },
            activePresetId: null,
            activeTitle: toCustomTitle(state.activeTitle, wasPreset),
            activeCategoryLabel: wasPreset ? 'Custom Mix' : state.activeCategoryLabel,
          };
        }),

      updateNoise: (patch) =>
        set((state) => {
          const wasPreset = state.activePresetId !== null;
          return {
            noise: { ...state.noise, ...patch },
            activePresetId: null,
            activeTitle: toCustomTitle(state.activeTitle, wasPreset),
            activeCategoryLabel: wasPreset ? 'Custom Mix' : state.activeCategoryLabel,
          };
        }),

      setAmbientVolume: (trackId, volume) =>
        set((state) => {
          const clamped = clamp(volume, 0, 1);
          const next = { ...state.ambientVolumes };
          if (clamped <= 0.001) {
            delete next[trackId];
          } else {
            next[trackId] = clamped;
          }
          return { ambientVolumes: next };
        }),

      toggleAmbientTrack: (trackId) =>
        set((state) => {
          const current = state.ambientVolumes[trackId] ?? 0;
          const next = { ...state.ambientVolumes };
          if (current > 0.001) {
            delete next[trackId];
          } else {
            next[trackId] = 0.45;
          }
          return { ambientVolumes: next };
        }),

      toggleFavorite: (presetId) =>
        set((state) => {
          const exists = state.favoritePresetIds.includes(presetId);
          return {
            favoritePresetIds: exists
              ? state.favoritePresetIds.filter((id) => id !== presetId)
              : [...state.favoritePresetIds, presetId],
          };
        }),

      saveCustomMix: (name) =>
        set((state) => {
          const cleanName = name.trim() || 'Custom Mix';
          const newMix: CustomMix = {
            id: createMixId(),
            name: cleanName,
            createdAt: Date.now(),
            frequency: { ...state.frequency },
            noise: { ...state.noise },
            ambientLayers: { ...state.ambientVolumes },
          };
          return {
            customMixes: [newMix, ...state.customMixes],
            activePresetId: null,
            activeTitle: cleanName,
            activeCategoryLabel: 'Custom Mix',
          };
        }),

      loadCustomMix: (mixId) => {
        const mix = get().customMixes.find((m) => m.id === mixId);
        if (!mix) return;

        set({
          frequency: { ...mix.frequency },
          noise: { ...mix.noise },
          ambientVolumes: { ...mix.ambientLayers },
          activePresetId: null,
          activeTitle: mix.name,
          activeCategoryLabel: 'Custom Mix',
          isPlaying: true,
        });
      },

      deleteCustomMix: (mixId) =>
        set((state) => ({
          customMixes: state.customMixes.filter((m) => m.id !== mixId),
        })),

      setTinnitusHz: (hz) => set({ tinnitusHz: clamp(hz, 1000, 12000) }),

      setTinnitusNotchWidth: (width) => set({ tinnitusNotchWidth: width }),

      setTinnitusPreviewActive: (active) => set({ tinnitusPreviewActive: active }),

      dismissAirpodsTip: () => set({ airpodsTipDismissed: true }),

      setWakeLockEnabled: (enabled) => set({ wakeLockEnabled: enabled }),

      startSleepTimer: (minutes) => {
        const safeMin = Math.max(1, minutes);
        const totalSec = Math.round(safeMin * 60);
        set({
          sleepTimerTotalMin: safeMin,
          sleepTimerEndsAt: Date.now() + safeMin * 60_000,
          sleepTimerRemainingSec: totalSec,
          isSleepFading: false,
        });
      },

      cancelSleepTimer: () =>
        set({
          sleepTimerTotalMin: null,
          sleepTimerEndsAt: null,
          sleepTimerRemainingSec: null,
          isSleepFading: false,
        }),

      setSleepTimerRemaining: (sec) => set({ sleepTimerRemainingSec: sec }),

      setSleepFading: (fading) => set({ isSleepFading: fading }),

      setLabState: (tool, playing) =>
        set({ activeLabTool: tool, isLabPlaying: playing }),

      setPackStatus: (id, patch) =>
        set((state) => ({
          packStatus: {
            ...state.packStatus,
            [id]: patch,
          },
        })),

      setStorageEstimate: (est) => set({ storageEstimate: est }),

      setIsOnline: (online) => set({ isOnline: online }),
    }),
    {
      name: 'purehz-state-v2',
      partialize: (state) => ({
        theme: state.theme,
        masterVolume: state.masterVolume,
        favoritePresetIds: state.favoritePresetIds,
        customMixes: state.customMixes,
        tinnitusHz: state.tinnitusHz,
        tinnitusNotchWidth: state.tinnitusNotchWidth,
        airpodsTipDismissed: state.airpodsTipDismissed,
        wakeLockEnabled: state.wakeLockEnabled,
      }),
    },
  ),
);

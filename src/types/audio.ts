export type NoiseColor =
  | 'off'
  | 'white'
  | 'pink'
  | 'brown'
  | 'green'
  | 'blue'
  | 'violet';

export type FrequencyMode =
  | 'off'
  | 'binaural'
  | 'monaural'
  | 'isochronic'
  | 'warm-drone'
  | 'pure-sine';

export type EvidenceLevel =
  | 'strong-evidence'
  | 'acoustic-masking'
  | 'entrainment-mixed'
  | 'sound-bath';

export type PresetCategory = 'focus' | 'sleep' | 'calm' | 'tinnitus';

export type NotchWidthOctaves = 0.5 | 1;

export type StereoCheckMode = 'left' | 'right' | 'in-phase' | 'out-of-phase';

export type LabTool = 'iso' | 'sweep' | 'seal' | 'stereo' | 'tuner';

export type AppTab = 'sessions' | 'mixer' | 'lab' | 'offline';

export interface FrequencyConfig {
  mode: FrequencyMode;
  carrierHz: number;
  beatHz: number;
  gain: number;
  droneSubLevel?: number;
}

export interface NoiseConfig {
  color: NoiseColor;
  gain: number;
  notchEnabled: boolean;
  notchWidth: NotchWidthOctaves;
}

export interface AmbientLayerState {
  id: string;
  enabled: boolean;
  volume: number;
}

export interface Preset {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  category: PresetCategory;
  evidence: EvidenceLevel;
  badgeLabel: string;
  frequency: FrequencyConfig;
  noise: NoiseConfig;
  recommendedAmbientIds?: string[];
  isBinauralRecommended?: boolean;
  solfeggioHz?: number;
}

export interface CustomMix {
  id: string;
  name: string;
  createdAt: number;
  frequency: FrequencyConfig;
  noise: NoiseConfig;
  ambientLayers: Record<string, number>;
}

export interface AmbientTrackMeta {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  url: string;
  approxBytes: number;
  icon: string;
  attribution: string;
}

export type DownloadStatus =
  | 'not-downloaded'
  | 'downloading'
  | 'downloaded'
  | 'error';

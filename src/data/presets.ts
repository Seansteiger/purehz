import type { Preset } from '../types/audio';

export const PRESETS: Preset[] = [
  // Focus & Cognition
  {
    id: 'gamma-40-focus',
    name: '40 Hz Gamma Focus',
    subtitle: '40 Hz monaural pulse on 220 Hz + subtle pink noise',
    description:
      'Amplitude-modulated 40 Hz monaural tone paired with low-level pink noise to reduce fatigue during deep analytical work.',
    category: 'focus',
    evidence: 'strong-evidence',
    badgeLabel: 'Strong Evidence',
    frequency: {
      mode: 'monaural',
      carrierHz: 220,
      beatHz: 40,
      gain: 0.28,
    },
    noise: {
      color: 'pink',
      gain: 0.18,
      notchEnabled: false,
      notchWidth: 1,
    },
  },
  {
    id: 'deep-work-brown',
    name: 'Deep Work Brown Noise',
    subtitle: 'Warm low-frequency broadband masking (-6 dB/octave)',
    description:
      'Rich low-end acoustic blanket that softens HVAC hum, footsteps, and distant chatter without harsh upper-frequency hiss.',
    category: 'focus',
    evidence: 'acoustic-masking',
    badgeLabel: 'Acoustic Masking',
    frequency: {
      mode: 'off',
      carrierHz: 200,
      beatHz: 10,
      gain: 0,
    },
    noise: {
      color: 'brown',
      gain: 0.65,
      notchEnabled: false,
      notchWidth: 1,
    },
  },
  {
    id: 'adhd-pink-clarity',
    name: 'ADHD / Clarity Pink Noise',
    subtitle: 'Balanced 1/f spectral curve for sustained attention',
    description:
      'Equal energy per octave creates a natural acoustic floor that supports moderate arousal and reduces sudden distraction spikes.',
    category: 'focus',
    evidence: 'strong-evidence',
    badgeLabel: 'Strong Evidence',
    frequency: {
      mode: 'off',
      carrierHz: 200,
      beatHz: 10,
      gain: 0,
    },
    noise: {
      color: 'pink',
      gain: 0.6,
      notchEnabled: false,
      notchWidth: 1,
    },
  },
  {
    id: 'active-beta-flow',
    name: 'Active Beta Flow',
    subtitle: '16 Hz binaural beat on 200 Hz carrier (headphones)',
    description:
      'Clean stereo binaural offset targeting alert problem-solving states. Use stereo headphones for left/right phase separation.',
    category: 'focus',
    evidence: 'entrainment-mixed',
    badgeLabel: 'Entrainment / Mixed',
    isBinauralRecommended: true,
    frequency: {
      mode: 'binaural',
      carrierHz: 200,
      beatHz: 16,
      gain: 0.3,
    },
    noise: {
      color: 'off',
      gain: 0,
      notchEnabled: false,
      notchWidth: 1,
    },
  },

  // Sleep & Recovery
  {
    id: 'deep-sleep-pink',
    name: 'Deep Sleep Pink Noise',
    subtitle: 'Steady pink noise bed for sleep continuity',
    description:
      'Consistent 1/f masking reduces cortical awakenings from environmental transients like traffic, doors, or partner movement.',
    category: 'sleep',
    evidence: 'strong-evidence',
    badgeLabel: 'Strong Evidence',
    frequency: {
      mode: 'off',
      carrierHz: 180,
      beatHz: 4,
      gain: 0,
    },
    noise: {
      color: 'pink',
      gain: 0.55,
      notchEnabled: false,
      notchWidth: 1,
    },
  },
  {
    id: 'low-rumble-brown',
    name: 'Low Rumble Brown Noise',
    subtitle: 'Deep brown noise with optional rain layering',
    description:
      'Sub-focused brown noise ideal for sensitive sleepers who find white or pink noise too bright at bedtime.',
    category: 'sleep',
    evidence: 'acoustic-masking',
    badgeLabel: 'Acoustic Masking',
    recommendedAmbientIds: ['rain'],
    frequency: {
      mode: 'off',
      carrierHz: 160,
      beatHz: 3,
      gain: 0,
    },
    noise: {
      color: 'brown',
      gain: 0.62,
      notchEnabled: false,
      notchWidth: 1,
    },
  },
  {
    id: 'delta-slow-wave',
    name: 'Delta Slow-Wave',
    subtitle: '2.5 Hz binaural beat on 150 Hz carrier',
    description:
      'Low-pitched 150 Hz carrier with a slow 2.5 Hz binaural drift designed for pre-sleep stillness and overnight timers.',
    category: 'sleep',
    evidence: 'entrainment-mixed',
    badgeLabel: 'Entrainment / Mixed',
    isBinauralRecommended: true,
    frequency: {
      mode: 'binaural',
      carrierHz: 150,
      beatHz: 2.5,
      gain: 0.26,
    },
    noise: {
      color: 'off',
      gain: 0,
      notchEnabled: false,
      notchWidth: 1,
    },
  },
  {
    id: 'sleep-wind-down-theta',
    name: 'Sleep Wind-Down Theta',
    subtitle: '5.5 Hz binaural beat on 174 Hz grounding carrier',
    description:
      'Gentle theta-range stereo beat tuned on a warm 174 Hz base to ease the transition from active thought to rest.',
    category: 'sleep',
    evidence: 'entrainment-mixed',
    badgeLabel: 'Entrainment / Mixed',
    isBinauralRecommended: true,
    solfeggioHz: 174,
    frequency: {
      mode: 'binaural',
      carrierHz: 174,
      beatHz: 5.5,
      gain: 0.28,
    },
    noise: {
      color: 'off',
      gain: 0,
      notchEnabled: false,
      notchWidth: 1,
    },
  },

  // Calm & Sound Bath
  {
    id: 'alpha-calm',
    name: 'Alpha Calm',
    subtitle: '10 Hz binaural beat on 200 Hz carrier',
    description:
      'Relaxed wakeful alpha offset for breathwork, reading, and post-work decompression without drowsiness.',
    category: 'calm',
    evidence: 'entrainment-mixed',
    badgeLabel: 'Entrainment / Mixed',
    isBinauralRecommended: true,
    frequency: {
      mode: 'binaural',
      carrierHz: 200,
      beatHz: 10,
      gain: 0.28,
    },
    noise: {
      color: 'off',
      gain: 0,
      notchEnabled: false,
      notchWidth: 1,
    },
  },
  {
    id: 'green-noise-wind',
    name: 'Green Noise Wind',
    subtitle: '500 Hz mid-band noise modeled on natural foliage',
    description:
      'Band-centered green noise emphasizing the soothing 300–1200 Hz natural ambience band reminiscent of wind through leaves.',
    category: 'calm',
    evidence: 'acoustic-masking',
    badgeLabel: 'Acoustic Masking',
    frequency: {
      mode: 'off',
      carrierHz: 200,
      beatHz: 8,
      gain: 0,
    },
    noise: {
      color: 'green',
      gain: 0.58,
      notchEnabled: false,
      notchWidth: 1,
    },
  },
  {
    id: 'schumann-drift',
    name: '7.83 Hz Schumann Drift',
    subtitle: '7.83 Hz alpha-theta border beat on 160 Hz carrier',
    description:
      'Centered at the 7.83 Hz alpha-theta boundary for quiet contemplation, restorative breaks, and eyes-closed listening.',
    category: 'calm',
    evidence: 'entrainment-mixed',
    badgeLabel: 'Entrainment / Mixed',
    isBinauralRecommended: true,
    frequency: {
      mode: 'binaural',
      carrierHz: 160,
      beatHz: 7.83,
      gain: 0.26,
    },
    noise: {
      color: 'off',
      gain: 0,
      notchEnabled: false,
      notchWidth: 1,
    },
  },
  {
    id: 'drone-432-warm',
    name: '432 Hz Warm Drone',
    subtitle: 'Detuned fundamental + octave-below pad at 432 Hz',
    description:
      'Warm harmonic pad with gentle low-pass smoothing and sub-octave depth for meditative sound baths.',
    category: 'calm',
    evidence: 'sound-bath',
    badgeLabel: 'Sound Bath',
    solfeggioHz: 432,
    frequency: {
      mode: 'warm-drone',
      carrierHz: 432,
      beatHz: 0,
      gain: 0.3,
      droneSubLevel: 0.5,
    },
    noise: {
      color: 'off',
      gain: 0,
      notchEnabled: false,
      notchWidth: 1,
    },
  },
  {
    id: 'drone-528-warm',
    name: '528 Hz Warm Drone',
    subtitle: 'Detuned fundamental + octave-below pad at 528 Hz',
    description:
      'Luminous 528 Hz warm harmonic drone sculpted with a soft low-pass filter to avoid pure-sine ear fatigue.',
    category: 'calm',
    evidence: 'sound-bath',
    badgeLabel: 'Sound Bath',
    solfeggioHz: 528,
    frequency: {
      mode: 'warm-drone',
      carrierHz: 528,
      beatHz: 0,
      gain: 0.28,
      droneSubLevel: 0.5,
    },
    noise: {
      color: 'off',
      gain: 0,
      notchEnabled: false,
      notchWidth: 1,
    },
  },

  // Tinnitus Relief
  {
    id: 'notched-pink-tinnitus',
    name: 'Custom Notched Pink Noise',
    subtitle: '1-octave notch around your matched tinnitus pitch',
    description:
      'Tailor-made notched acoustic therapy (TMNMT): attenuates a 1-octave band centered on your tuned tinnitus Hz while leaving surrounding frequencies intact.',
    category: 'tinnitus',
    evidence: 'strong-evidence',
    badgeLabel: 'Strong Evidence',
    frequency: {
      mode: 'off',
      carrierHz: 200,
      beatHz: 10,
      gain: 0,
    },
    noise: {
      color: 'pink',
      gain: 0.55,
      notchEnabled: true,
      notchWidth: 1,
    },
  },
  {
    id: 'violet-high-masker',
    name: 'High-Pitch Violet Masker',
    subtitle: 'Crisp +6 dB/octave high-frequency masking curve',
    description:
      'Emphasizes upper-treble energy to blend with high-pitched ringing without raising overall low-frequency volume.',
    category: 'tinnitus',
    evidence: 'acoustic-masking',
    badgeLabel: 'Acoustic Masking',
    frequency: {
      mode: 'off',
      carrierHz: 200,
      beatHz: 10,
      gain: 0,
    },
    noise: {
      color: 'violet',
      gain: 0.38,
      notchEnabled: false,
      notchWidth: 1,
    },
  },
];

export interface SolfeggioOption {
  hz: number;
  label: string;
}

export const SOLFEGGIO_FREQUENCIES: SolfeggioOption[] = [
  { hz: 174, label: '174 Hz — Grounding Low' },
  { hz: 285, label: '285 Hz — Low Mid Resonance' },
  { hz: 396, label: '396 Hz — Warm Lower Mid' },
  { hz: 417, label: '417 Hz — Soft Mid Tone' },
  { hz: 528, label: '528 Hz — Warm Fifth' },
  { hz: 639, label: '639 Hz — Bright Mid Tone' },
  { hz: 741, label: '741 Hz — Clear Upper Mid' },
  { hz: 852, label: '852 Hz — Crisp High Tone' },
  { hz: 963, label: '963 Hz — Pure Upper Bell' },
];

export const ISO_HEARING_FREQUENCIES = [
  125, 250, 500, 1000, 2000, 4000, 6000, 8000,
] as const;

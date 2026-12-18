# PureHz

Offline-first headphone frequency, colored noise, brainwave entrainment, tinnitus relief, and ambient soundscape Progressive Web App (PWA).

**Live App:** [https://purehz.steigeronline.co.za](https://purehz.steigeronline.co.za)

## Features

- **Curated Sessions**: Focus, sleep, calm/sound bath, and tinnitus relief presets ready for immediate headphone playback.
- **Frequency & Entrainment Synthesis**: Precision pure tones, binaural beats, isochronic pulses, and harmonic presets powered by the Web Audio API and custom `AudioWorklet` processors.
- **Colored & Notched Noise**: White, pink, and brown noise synthesis with configurable notch filtering for tinnitus relief.
- **Ambient Soundscape Mixer**: Layer real-time synthesized frequencies with downloadable offline ambient loops (rain on leaves, ocean waves, wind in trees, campfire, night village, thunder, waterfall, singing bowl).
- **Audio Lab & Sleep Timer**: Interactive frequency sweep/tinnitus finder tools, screen wake lock, Media Session API integration, and gentle fade-out sleep timer.
- **Offline-First PWA**: Pre-cached app shell via `vite-plugin-pwa` (Workbox) and on-demand Cache API management for ambient audio packs.

## Tech Stack

- **Frontend**: React 19, TypeScript (strict), Tailwind CSS v4, Lucide Icons
- **State**: Zustand (with persisted user preferences & custom mixes)
- **Audio**: Web Audio API + custom `AudioWorklet` (`public/worklets/`)
- **Build & PWA**: Vite 6, `vite-plugin-pwa` / Workbox
- **Testing**: Vitest + jsdom

## Local Development

```bash
npm install
npm run dev
npm test
npm run build
```

## Sound Attributions

Ambient audio loops in `public/sounds/ambient/` are sourced from [`remvze/moodist`](https://github.com/remvze/moodist) under CC0 / Pixabay Content License. See [public/sounds/ATTRIBUTION.md](public/sounds/ATTRIBUTION.md) for full details.

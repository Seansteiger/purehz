import { useEffect, useRef } from 'react';
import { audioEngine } from '../audio/AudioEngine';
import { mediaBridge } from '../audio/mediaBridge';
import { AMBIENT_TRACKS } from '../data/ambientTracks';
import { fetchAmbientArrayBuffer } from '../offline/cacheManager';
import { usePureHzStore } from '../store/usePureHzStore';
import { useOfflinePacks } from './useOfflinePacks';

const LIGHT_THEME_COLOR = '#F6F4EF';
const DARK_THEME_COLOR = '#111110';

export function useAudioSync(): void {
  const theme = usePureHzStore((state) => state.theme);
  const masterVolume = usePureHzStore((state) => state.masterVolume);
  const isPlaying = usePureHzStore((state) => state.isPlaying);
  const activeTitle = usePureHzStore((state) => state.activeTitle);
  const activeCategoryLabel = usePureHzStore((state) => state.activeCategoryLabel);
  const frequency = usePureHzStore((state) => state.frequency);
  const noise = usePureHzStore((state) => state.noise);
  const tinnitusHz = usePureHzStore((state) => state.tinnitusHz);
  const ambientVolumes = usePureHzStore((state) => state.ambientVolumes);
  const wakeLockEnabled = usePureHzStore((state) => state.wakeLockEnabled);
  const sleepTimerEndsAt = usePureHzStore((state) => state.sleepTimerEndsAt);

  const play = usePureHzStore((state) => state.play);
  const pause = usePureHzStore((state) => state.pause);
  const nextPreset = usePureHzStore((state) => state.nextPreset);
  const prevPreset = usePureHzStore((state) => state.prevPreset);
  const setIsOnline = usePureHzStore((state) => state.setIsOnline);
  const cancelSleepTimer = usePureHzStore((state) => state.cancelSleepTimer);
  const setSleepTimerRemaining = usePureHzStore((state) => state.setSleepTimerRemaining);
  const setSleepFading = usePureHzStore((state) => state.setSleepFading);

  const { hydrateOfflinePacks } = useOfflinePacks();

  const hasMountedPlaybackRef = useRef(false);
  const sleepFinishedNaturallyRef = useRef(false);
  const wasSleepFadingRef = useRef(false);

  // Wire ambient fetcher & hydrate offline packs once on mount
  useEffect(() => {
    audioEngine.setAmbientFetcher(fetchAmbientArrayBuffer);
    void hydrateOfflinePacks();
  }, [hydrateOfflinePacks]);

  // Sync theme class & meta theme-color
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', isDark ? DARK_THEME_COLOR : LIGHT_THEME_COLOR);
    }
  }, [theme]);

  // Listen to browser online / offline events
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [setIsOnline]);

  // Sync master volume
  useEffect(() => {
    audioEngine.setMasterVolume(masterVolume);
  }, [masterVolume]);

  // Sync frequency engine
  useEffect(() => {
    audioEngine.updateFrequency(frequency);
  }, [frequency]);

  // Sync noise engine & tinnitus notch frequency
  useEffect(() => {
    audioEngine.updateNoise(noise, tinnitusHz);
  }, [noise, tinnitusHz]);

  // Sync ambient soundscape layers
  useEffect(() => {
    void audioEngine.syncAmbientLayers(ambientVolumes, AMBIENT_TRACKS);
  }, [ambientVolumes]);

  // Sync playback state with AudioEngine & MediaBridge
  useEffect(() => {
    if (!hasMountedPlaybackRef.current) {
      hasMountedPlaybackRef.current = true;
      if (!isPlaying) {
        mediaBridge.setPlaybackState(false);
        return;
      }
    }

    if (isPlaying) {
      sleepFinishedNaturallyRef.current = false;
      const vol = usePureHzStore.getState().masterVolume;
      void audioEngine.start(vol);
    } else if (sleepFinishedNaturallyRef.current) {
      sleepFinishedNaturallyRef.current = false;
    } else {
      void audioEngine.pause();
    }

    mediaBridge.setPlaybackState(isPlaying);
  }, [isPlaying]);

  // Sync Media Session metadata
  useEffect(() => {
    mediaBridge.updateMetadata({
      title: activeTitle,
      category: activeCategoryLabel,
    });
  }, [activeTitle, activeCategoryLabel]);

  // Bind Media Session action handlers & visibility recovery
  useEffect(() => {
    mediaBridge.bindHandlers({
      onPlay: play,
      onPause: pause,
      onNext: nextPreset,
      onPrev: prevPreset,
    });

    const unbindVisibility = mediaBridge.bindVisibilityRecovery(() => {
      void audioEngine.resumeIfNeeded();
    });

    return () => {
      unbindVisibility();
    };
  }, [play, pause, nextPreset, prevPreset]);

  // Sync screen Wake Lock while playing
  useEffect(() => {
    void mediaBridge.setWakeLock(wakeLockEnabled && isPlaying);
  }, [wakeLockEnabled, isPlaying]);

  // Sleep Timer countdown & 30-second smooth fade-out loop
  useEffect(() => {
    if (sleepTimerEndsAt === null) {
      if (wasSleepFadingRef.current && usePureHzStore.getState().isPlaying) {
        // User cancelled sleep timer mid-fade while keeping playback active
        void audioEngine.start(usePureHzStore.getState().masterVolume);
      }
      wasSleepFadingRef.current = false;
      return;
    }

    const tick = () => {
      const remainingSec = Math.max(0, Math.ceil((sleepTimerEndsAt - Date.now()) / 1000));
      setSleepTimerRemaining(remainingSec);

      const state = usePureHzStore.getState();

      if (remainingSec <= 30 && remainingSec > 0 && !state.isSleepFading) {
        setSleepFading(true);
        wasSleepFadingRef.current = true;
        if (state.isPlaying) {
          void audioEngine.fadeOutAndStop(Math.max(1, remainingSec));
        }
      }

      if (remainingSec <= 0) {
        if (state.isSleepFading) {
          sleepFinishedNaturallyRef.current = true;
        }
        wasSleepFadingRef.current = false;
        pause();
        cancelSleepTimer();
      }
    };

    tick();
    const intervalId = window.setInterval(tick, 1000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [sleepTimerEndsAt, pause, cancelSleepTimer, setSleepTimerRemaining, setSleepFading]);
}

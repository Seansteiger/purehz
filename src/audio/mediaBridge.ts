export interface MediaMetadataInfo {
  title: string;
  category: string;
  subtitle?: string;
}

export interface MediaSessionHandlers {
  onPlay: () => void;
  onPause: () => void;
  onNext: () => void;
  onPrev: () => void;
}

interface NavigatorWithAudioSession {
  audioSession?: {
    type: string;
  };
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

/**
 * Generates a 4-second 8000 Hz 16-bit mono PCM WAV Blob URL with a single
 * near-inaudible 1 LSB sample at frame 0 so iOS Safari and Firefox register
 * the element as active media without producing audible sound.
 */
export function createSilentWavBlobUrl(): string {
  const sampleRate = 8000;
  const durationSec = 4;
  const numChannels = 1;
  const bitsPerSample = 16;
  const numSamples = sampleRate * durationSec;
  const dataBytes = numSamples * numChannels * (bitsPerSample / 8);
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM subchunk size
  view.setUint16(20, 1, true); // AudioFormat = PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * (bitsPerSample / 8), true);
  view.setUint16(32, numChannels * (bitsPerSample / 8), true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataBytes, true);

  // Near-inaudible 1 LSB sample at frame 0
  view.setInt16(44, 1, true);

  const blob = new Blob([buffer], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

export function isSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
}

export class MediaBridge {
  private audioEl: HTMLAudioElement | null = null;
  private silentBlobUrl: string | null = null;
  private wakeLockSentinel: WakeLockSentinel | null = null;
  private wakeLockDesired = false;

  private configureAudioSession(): void {
    if (typeof navigator === 'undefined') return;
    try {
      const nav = navigator as unknown as NavigatorWithAudioSession;
      if (nav.audioSession) {
        nav.audioSession.type = 'playback';
      }
    } catch {
      // Ignore unsupported audioSession API
    }
  }

  private ensureAudioElement(): HTMLAudioElement | null {
    if (typeof document === 'undefined') return null;

    this.configureAudioSession();

    if (this.audioEl) {
      return this.audioEl;
    }

    this.silentBlobUrl = createSilentWavBlobUrl();
    const audio = document.createElement('audio') as HTMLAudioElement & {
      playsInline?: boolean;
    };
    audio.src = this.silentBlobUrl;
    audio.loop = true;
    audio.playsInline = true;
    audio.setAttribute('playsinline', '');
    audio.preload = 'auto';
    audio.setAttribute('aria-hidden', 'true');
    audio.style.display = 'none';

    if (document.body) {
      document.body.appendChild(audio);
    }

    this.audioEl = audio;
    return audio;
  }

  public updateMetadata(info: MediaMetadataInfo): void {
    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      typeof MediaMetadata === 'undefined'
    ) {
      return;
    }

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: info.title,
        artist: 'PureHz',
        album: info.category,
        artwork: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      });
    } catch {
      // Ignore browsers that reject metadata fields
    }
  }

  public setPlaybackState(isPlaying: boolean): void {
    this.configureAudioSession();
    const audio = this.ensureAudioElement();

    if (audio) {
      try {
        if (isPlaying) {
          const playPromise = audio.play();
          if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch(() => {
              // Autoplay policies may defer until next user gesture
            });
          }
        } else if (isSafari()) {
          // Safari Media Session resume fix: reload silent element rather than pause()
          audio.load();
        } else {
          audio.pause();
        }
      } catch {
        // Ignore media element errors
      }
    }

    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
      } catch {
        // Ignore unsupported playbackState assignment
      }
    }
  }

  public bindHandlers(handlers: MediaSessionHandlers): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }

    const actions: Array<[MediaSessionAction, () => void]> = [
      ['play', handlers.onPlay],
      ['pause', handlers.onPause],
      ['nexttrack', handlers.onNext],
      ['previoustrack', handlers.onPrev],
      ['stop', handlers.onPause],
    ];

    for (const [action, callback] of actions) {
      try {
        navigator.mediaSession.setActionHandler(action, callback);
      } catch {
        // Action not supported on this platform
      }
    }
  }

  public bindVisibilityRecovery(onVisible: () => void): () => void {
    if (typeof document === 'undefined') {
      return () => {};
    }

    let timerId: ReturnType<typeof setTimeout> | null = null;

    const handleVisibilityChange = () => {
      if (document.hidden) return;

      if (timerId !== null) {
        clearTimeout(timerId);
      }

      timerId = setTimeout(() => {
        timerId = null;
        onVisible();
        if (this.wakeLockDesired) {
          void this.requestWakeLockInternal();
        }
      }, 100);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }

  public isWakeLockSupported(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      'wakeLock' in navigator &&
      typeof navigator.wakeLock?.request === 'function'
    );
  }

  private async requestWakeLockInternal(): Promise<boolean> {
    if (!this.isWakeLockSupported()) {
      return false;
    }

    if (this.wakeLockSentinel && !this.wakeLockSentinel.released) {
      return true;
    }

    try {
      const sentinel = await navigator.wakeLock.request('screen');
      this.wakeLockSentinel = sentinel;
      sentinel.addEventListener('release', () => {
        if (this.wakeLockSentinel === sentinel) {
          this.wakeLockSentinel = null;
        }
      });
      return true;
    } catch {
      this.wakeLockSentinel = null;
      return false;
    }
  }

  public async setWakeLock(enabled: boolean): Promise<boolean> {
    this.wakeLockDesired = enabled;

    if (enabled) {
      return await this.requestWakeLockInternal();
    }

    if (this.wakeLockSentinel) {
      try {
        await this.wakeLockSentinel.release();
      } catch {
        // Ignore release errors
      } finally {
        this.wakeLockSentinel = null;
      }
    }

    return false;
  }

  public dispose(): void {
    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.removeAttribute('src');
        this.audioEl.remove();
      } catch {
        // Ignore DOM teardown errors
      }
      this.audioEl = null;
    }

    if (this.silentBlobUrl) {
      try {
        URL.revokeObjectURL(this.silentBlobUrl);
      } catch {
        // Ignore URL revoke errors
      }
      this.silentBlobUrl = null;
    }

    void this.setWakeLock(false);
  }
}

export const mediaBridge = new MediaBridge();

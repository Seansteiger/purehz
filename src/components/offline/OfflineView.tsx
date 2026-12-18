import { useEffect, useMemo } from 'react';
import { Check, Download, Plus, Trash2 } from 'lucide-react';
import { mediaBridge } from '../../audio/mediaBridge';
import { AMBIENT_TRACKS } from '../../data/ambientTracks';
import { useOfflinePacks } from '../../hooks/useOfflinePacks';
import { formatBytes } from '../../offline/cacheManager';
import { usePureHzStore } from '../../store/usePureHzStore';

export function OfflineView() {
  const {
    hydrateOfflinePacks,
    downloadPack,
    downloadAllPacks,
    deletePack,
    clearAllPacks,
    isDownloadingAny,
  } = useOfflinePacks();

  const isOnline = usePureHzStore((s) => s.isOnline);
  const packStatus = usePureHzStore((s) => s.packStatus);
  const storageEstimate = usePureHzStore((s) => s.storageEstimate);
  const ambientVolumes = usePureHzStore((s) => s.ambientVolumes);
  const isPlaying = usePureHzStore((s) => s.isPlaying);
  const wakeLockEnabled = usePureHzStore((s) => s.wakeLockEnabled);

  const toggleAmbientTrack = usePureHzStore((s) => s.toggleAmbientTrack);
  const play = usePureHzStore((s) => s.play);
  const setWakeLockEnabled = usePureHzStore((s) => s.setWakeLockEnabled);

  const wakeLockSupported = useMemo(() => mediaBridge.isWakeLockSupported(), []);

  useEffect(() => {
    void hydrateOfflinePacks();
  }, [hydrateOfflinePacks]);

  const { downloadedCount, cachedAmbientBytes, totalPackBytes } = useMemo(() => {
    let count = 0;
    let cachedBytes = 0;
    let totalBytes = 0;

    for (const track of AMBIENT_TRACKS) {
      const entry = packStatus[track.id];
      const trackSize = entry?.bytes ?? track.approxBytes;
      totalBytes += trackSize;
      if (entry?.status === 'downloaded') {
        count += 1;
        cachedBytes += entry.bytes ?? track.approxBytes;
      }
    }

    return {
      downloadedCount: count,
      cachedAmbientBytes: cachedBytes,
      totalPackBytes: totalBytes,
    };
  }, [packStatus]);

  const allDownloaded = downloadedCount === AMBIENT_TRACKS.length;

  const quotaPct = useMemo(() => {
    if (!storageEstimate.supported || storageEstimate.quotaBytes <= 0) {
      return 0;
    }
    return Math.min(
      100,
      Math.max(0.5, (storageEstimate.usageBytes / storageEstimate.quotaBytes) * 100)
    );
  }, [storageEstimate]);

  const handleToggleWakeLock = () => {
    if (!wakeLockSupported) return;
    const next = !wakeLockEnabled;
    setWakeLockEnabled(next);
    void mediaBridge.setWakeLock(next);
  };

  const handleTogglePreviewInMixer = (trackId: string) => {
    const currentlyActive = (ambientVolumes[trackId] ?? 0) > 0.001;
    toggleAmbientTrack(trackId);
    if (!currentlyActive && !isPlaying) {
      play();
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
      {/* Editorial Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif-display text-balance text-3xl tracking-tight text-[var(--text-primary)] sm:text-4xl">
          Offline &amp; Storage
        </h1>

        <div
          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${
            isOnline
              ? 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
              : 'border-amber-700/25 bg-amber-500/10 text-amber-800 dark:text-amber-300'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              isOnline ? 'bg-[var(--accent)]' : 'bg-amber-600 dark:bg-amber-400'
            }`}
          />
          {isOnline ? 'Online' : 'Offline Mode'}
        </div>
      </header>

      {/* Top Overview Split */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
        {/* Synthesizer Offline Status */}
        <section className="sanctuary-card flex flex-col justify-between rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 md:col-span-5">
          <div>
            <h2 className="font-serif-display text-balance text-xl text-[var(--text-primary)]">
              Synthesizer
            </h2>
            <p className="font-mono-tech mt-1.5 text-xs font-medium text-[var(--accent)] tabular-nums">
              Always Offline Ready · 0 MB
            </p>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-pretty text-[var(--text-secondary)]">
            Real-time frequencies, colored noise, harmonic drones, and Audio Lab tests are generated directly on your device with zero audio storage.
          </p>
        </section>

        {/* Storage & Downloads */}
        <section className="sanctuary-card flex flex-col justify-between rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 md:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-serif-display text-balance text-xl text-[var(--text-primary)]">
                Storage &amp; Downloads
              </h2>
              <p className="font-mono-tech mt-1.5 text-xs text-[var(--text-secondary)] tabular-nums">
                {downloadedCount} / {AMBIENT_TRACKS.length} Packs Offline ·{' '}
                {formatBytes(cachedAmbientBytes)} / {formatBytes(totalPackBytes)}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void downloadAllPacks()}
                disabled={allDownloaded || !isOnline || isDownloadingAny}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-on,var(--bg-surface))] transition-[transform,opacity] duration-150 ease-out hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                Download All
              </button>

              <button
                type="button"
                onClick={() => void clearAllPacks()}
                disabled={downloadedCount === 0 || isDownloadingAny}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-[transform,background-color,color] duration-150 ease-out hover:text-[var(--text-primary)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="mt-5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[var(--text-muted)]">Browser Storage</span>
              <span className="font-mono-tech text-[var(--text-secondary)] tabular-nums">
                {storageEstimate.supported
                  ? `${formatBytes(storageEstimate.usageBytes)} / ${formatBytes(
                      storageEstimate.quotaBytes
                    )}`
                  : 'Estimate unavailable'}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--accent-soft)]">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-300 ease-out"
                style={{
                  width: `${
                    storageEstimate.supported
                      ? Math.max(quotaPct, cachedAmbientBytes > 0 ? 2 : 0)
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
        </section>
      </div>

      {/* Dense Tabular Roster for Ambient Packs */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between px-1">
          <h2 className="font-serif-display text-balance text-xl text-[var(--text-primary)]">
            Ambient Packs
          </h2>
          <span className="font-mono-tech text-xs text-[var(--text-muted)] tabular-nums">
            {AMBIENT_TRACKS.length} tracks
          </span>
        </div>

        <div className="sanctuary-card overflow-hidden rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <div className="divide-y divide-[var(--border-hairline)]">
            {AMBIENT_TRACKS.map((track) => {
              const entry = packStatus[track.id];
              const status = entry?.status ?? 'not-downloaded';
              const progress = entry?.progress ?? 0;
              const sizeBytes = entry?.bytes ?? track.approxBytes;
              const isInMixer = (ambientVolumes[track.id] ?? 0) > 0.001;
              const canPreview = isOnline || status === 'downloaded';

              return (
                <div
                  key={track.id}
                  className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-[var(--bg-subtle)]/35 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-[var(--text-primary)]">
                        {track.title}
                      </span>
                      <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/60 px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                        {track.category}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                      {track.subtitle}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end sm:gap-4">
                    <div className="flex items-center gap-3">
                      <span className="font-mono-tech text-xs text-[var(--text-secondary)] tabular-nums">
                        {formatBytes(sizeBytes)}
                      </span>

                      {status === 'downloaded' && (
                        <span className="w-20 text-right text-xs font-medium text-[var(--accent)]">
                          Offline Ready
                        </span>
                      )}
                      {status === 'not-downloaded' && (
                        <span className="w-20 text-right text-xs text-[var(--text-muted)]">
                          Stream
                        </span>
                      )}
                      {status === 'error' && (
                        <span className="w-20 text-right text-xs font-medium text-rose-700 dark:text-rose-400">
                          Error
                        </span>
                      )}
                      {status === 'downloading' && (
                        <div className="flex w-20 items-center gap-1.5">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--accent-soft)]">
                            <div
                              className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-150"
                              style={{ width: `${progress}%` }}
                            />
                          </div>
                          <span className="font-mono-tech text-[11px] text-[var(--text-primary)] tabular-nums">
                            {progress}%
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleTogglePreviewInMixer(track.id)}
                        disabled={!canPreview}
                        title={
                          canPreview
                            ? isInMixer
                              ? 'Remove from Mixer'
                              : 'Add & preview in Mixer'
                            : 'Download while online to play offline'
                        }
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 ${
                          isInMixer
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-on,var(--bg-surface))]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                        }`}
                      >
                        {isInMixer ? (
                          <>
                            <Check className="h-3 w-3" />
                            In Mixer
                          </>
                        ) : (
                          <>
                            <Plus className="h-3 w-3" />
                            Mix
                          </>
                        )}
                      </button>

                      {status === 'downloaded' ? (
                        <button
                          type="button"
                          onClick={() => void deletePack(track)}
                          aria-label={`Delete ${track.title} offline pack`}
                          className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-transparent px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition-[transform,background-color,color] duration-150 ease-out hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:scale-[0.98]"
                        >
                          <Trash2 className="h-3 w-3" />
                          Delete
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void downloadPack(track)}
                          disabled={!isOnline || status === 'downloading'}
                          aria-label={`Download ${track.title} offline pack`}
                          className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] transition-[transform,background-color] duration-150 ease-out hover:bg-[var(--accent-soft)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Download className="h-3 w-3" />
                          {status === 'downloading' ? `${progress}%` : 'Download'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Background Audio & Wake Lock + Credits */}
      <footer className="sanctuary-card divide-y divide-[var(--border-hairline)] rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="flex items-center justify-between gap-4 px-4 py-4 sm:px-5">
          <div className="min-w-0">
            <div className="text-sm font-medium text-[var(--text-primary)]">
              Screen Wake Lock
            </div>
            <p className="mt-0.5 text-xs text-pretty text-[var(--text-muted)]">
              {wakeLockSupported
                ? 'Keep display awake during Audio Lab tests or sleep timers. Background playback uses Media Session controls.'
                : 'Screen Wake Lock is unavailable in this browser. Background playback uses Media Session controls.'}
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={wakeLockEnabled}
            aria-label="Toggle Screen Wake Lock"
            disabled={!wakeLockSupported}
            onClick={handleToggleWakeLock}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-[var(--border-hairline)] transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40 ${
              wakeLockEnabled ? 'bg-[var(--accent)]' : 'bg-[var(--accent-soft)]'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-[var(--bg-surface)] shadow-xs transition-transform duration-150 ease-out ${
                wakeLockEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="px-4 py-3.5 sm:px-5">
          <p className="text-xs leading-relaxed text-pretty text-[var(--text-muted)]">
            <span className="font-medium text-[var(--text-secondary)]">Sources &amp; Licenses:</span>{' '}
            Ambient soundscape architecture inspired by{' '}
            <span className="font-medium text-[var(--text-secondary)]">remvze/moodist</span> (MIT);
            recorded audio loops use CC0 and Pixabay Content License assets. All synthesizer tones, noise, and diagnostics run locally via Web Audio.
          </p>
        </div>
      </footer>
    </div>
  );
}

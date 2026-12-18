import { useCallback, useMemo } from 'react';
import { AMBIENT_TRACKS } from '../data/ambientTracks';
import {
  clearAllAmbientPacks,
  deleteAmbientPack,
  downloadAmbientPack,
  getStorageEstimate,
  listCachedPacks,
} from '../offline/cacheManager';
import { usePureHzStore } from '../store/usePureHzStore';
import type { AmbientTrackMeta } from '../types/audio';

export interface UseOfflinePacksResult {
  hydrateOfflinePacks: () => Promise<void>;
  downloadPack: (track: AmbientTrackMeta) => Promise<void>;
  downloadAllPacks: () => Promise<void>;
  deletePack: (track: AmbientTrackMeta) => Promise<void>;
  clearAllPacks: () => Promise<void>;
  isDownloadingAny: boolean;
}

export function useOfflinePacks(): UseOfflinePacksResult {
  const packStatus = usePureHzStore((state) => state.packStatus);

  const isDownloadingAny = useMemo(
    () => Object.values(packStatus).some((entry) => entry.status === 'downloading'),
    [packStatus],
  );

  const refreshStorageEstimate = useCallback(async () => {
    const estimate = await getStorageEstimate();
    usePureHzStore.getState().setStorageEstimate(estimate);
  }, []);

  const hydrateOfflinePacks = useCallback(async () => {
    const [cached, estimate] = await Promise.all([
      listCachedPacks(AMBIENT_TRACKS),
      getStorageEstimate(),
    ]);

    const store = usePureHzStore.getState();
    const currentStatus = store.packStatus;

    for (const track of AMBIENT_TRACKS) {
      const cachedMeta = cached[track.id];
      if (cachedMeta) {
        store.setPackStatus(track.id, {
          status: 'downloaded',
          progress: 100,
          bytes: cachedMeta.bytes,
          downloadedAt: cachedMeta.downloadedAt,
        });
      } else if (currentStatus[track.id]?.status !== 'downloading') {
        store.setPackStatus(track.id, {
          status: 'not-downloaded',
          progress: 0,
        });
      }
    }

    store.setStorageEstimate(estimate);
  }, []);

  const downloadPack = useCallback(
    async (track: AmbientTrackMeta) => {
      const store = usePureHzStore.getState();
      if (store.packStatus[track.id]?.status === 'downloading') {
        return;
      }

      store.setPackStatus(track.id, {
        status: 'downloading',
        progress: 0,
      });

      try {
        const meta = await downloadAmbientPack(track, (percent) => {
          const clamped = Math.min(100, Math.max(0, percent));
          const latest = usePureHzStore.getState().packStatus[track.id];
          if (latest?.status === 'downloading') {
            usePureHzStore.getState().setPackStatus(track.id, {
              status: 'downloading',
              progress: clamped,
            });
          }
        });

        usePureHzStore.getState().setPackStatus(track.id, {
          status: 'downloaded',
          progress: 100,
          bytes: meta.bytes,
          downloadedAt: meta.downloadedAt,
        });
        await refreshStorageEstimate();
      } catch {
        usePureHzStore.getState().setPackStatus(track.id, {
          status: 'error',
          progress: 0,
        });
      }
    },
    [refreshStorageEstimate],
  );

  const downloadAllPacks = useCallback(async () => {
    for (const track of AMBIENT_TRACKS) {
      const status = usePureHzStore.getState().packStatus[track.id]?.status;
      if (status === 'downloaded') {
        continue;
      }
      await downloadPack(track);
    }
  }, [downloadPack]);

  const deletePack = useCallback(
    async (track: AmbientTrackMeta) => {
      await deleteAmbientPack(track);
      usePureHzStore.getState().setPackStatus(track.id, {
        status: 'not-downloaded',
        progress: 0,
      });
      await refreshStorageEstimate();
    },
    [refreshStorageEstimate],
  );

  const clearAllPacks = useCallback(async () => {
    await clearAllAmbientPacks();
    const store = usePureHzStore.getState();
    for (const track of AMBIENT_TRACKS) {
      store.setPackStatus(track.id, {
        status: 'not-downloaded',
        progress: 0,
      });
    }
    await refreshStorageEstimate();
  }, [refreshStorageEstimate]);

  return {
    hydrateOfflinePacks,
    downloadPack,
    downloadAllPacks,
    deletePack,
    clearAllPacks,
    isDownloadingAny,
  };
}

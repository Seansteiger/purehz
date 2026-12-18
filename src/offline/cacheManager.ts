import type { AmbientTrackMeta } from '../types/audio';

export const AMBIENT_CACHE_NAME = 'purehz-ambient-v1';

const DB_NAME = 'purehz-offline-db';
const DB_VERSION = 1;
const STORE_NAME = 'packs';

export interface CachedPackMeta {
  id: string;
  url: string;
  bytes: number;
  downloadedAt: number;
}

export interface StorageEstimateInfo {
  usageBytes: number;
  quotaBytes: number;
  supported: boolean;
}

function hasCacheStorage(): boolean {
  return typeof caches !== 'undefined';
}

export async function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return null;
  }

  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };

      request.onsuccess = () => {
        resolve(request.result);
      };

      request.onerror = () => {
        resolve(null);
      };

      request.onblocked = () => {
        resolve(null);
      };
    } catch {
      resolve(null);
    }
  });
}

async function getAllPackMetaFromDb(db: IDBDatabase | null): Promise<CachedPackMeta[]> {
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        resolve(Array.isArray(req.result) ? (req.result as CachedPackMeta[]) : []);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function putPackMetaToDb(db: IDBDatabase | null, meta: CachedPackMeta): Promise<void> {
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(meta);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function deletePackMetaFromDb(db: IDBDatabase | null, id: string): Promise<void> {
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function clearPackMetaDb(db: IDBDatabase | null): Promise<void> {
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function closeDbQuietly(db: IDBDatabase | null): void {
  if (!db) return;
  try {
    db.close();
  } catch {
    // Ignore close errors
  }
}

export async function listCachedPacks(
  tracks: AmbientTrackMeta[],
): Promise<Record<string, CachedPackMeta>> {
  const result: Record<string, CachedPackMeta> = {};
  if (!hasCacheStorage()) {
    return result;
  }

  const db = await openDb();
  try {
    const cache = await caches.open(AMBIENT_CACHE_NAME);
    const dbEntries = await getAllPackMetaFromDb(db);
    const dbById = new Map<string, CachedPackMeta>(dbEntries.map((m) => [m.id, m]));
    const trackIds = new Set(tracks.map((t) => t.id));

    // Clean up orphaned IDB records that no longer match known tracks
    for (const entry of dbEntries) {
      if (!trackIds.has(entry.id)) {
        await deletePackMetaFromDb(db, entry.id);
      }
    }

    for (const track of tracks) {
      const cachedResponse = await cache.match(track.url);
      const existingMeta = dbById.get(track.id);

      if (cachedResponse) {
        if (existingMeta && existingMeta.url === track.url) {
          result[track.id] = existingMeta;
        } else {
          const headerLen = Number(cachedResponse.headers.get('Content-Length'));
          const bytes =
            Number.isFinite(headerLen) && headerLen > 0 ? headerLen : track.approxBytes;
          const reconciled: CachedPackMeta = {
            id: track.id,
            url: track.url,
            bytes,
            downloadedAt: existingMeta?.downloadedAt ?? Date.now(),
          };
          await putPackMetaToDb(db, reconciled);
          result[track.id] = reconciled;
        }
      } else if (existingMeta) {
        // Stale IDB metadata without backing Cache Storage entry
        await deletePackMetaFromDb(db, track.id);
      }
    }
  } catch {
    return result;
  } finally {
    closeDbQuietly(db);
  }

  return result;
}

export async function downloadAmbientPack(
  track: AmbientTrackMeta,
  onProgress?: (percent: number, receivedBytes: number, totalBytes: number) => void,
): Promise<CachedPackMeta> {
  if (!hasCacheStorage()) {
    throw new Error('Offline storage (Cache API) is not available in this browser.');
  }

  const response = await fetch(track.url, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Failed to download ${track.title} (HTTP ${response.status}).`);
  }

  const contentLengthHeader = Number(response.headers.get('Content-Length'));
  const expectedTotal =
    Number.isFinite(contentLengthHeader) && contentLengthHeader > 0
      ? contentLengthHeader
      : track.approxBytes;

  let arrayBuffer: ArrayBuffer;

  if (response.body) {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let receivedBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        chunks.push(value);
        receivedBytes += value.byteLength;
        const denom = Math.max(expectedTotal, receivedBytes, 1);
        const percent = Math.min(99, Math.round((receivedBytes / denom) * 100));
        onProgress?.(percent, receivedBytes, Math.max(expectedTotal, receivedBytes));
      }
    }

    arrayBuffer = new ArrayBuffer(receivedBytes);
    const combined = new Uint8Array(arrayBuffer);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }
  } else {
    arrayBuffer = await response.arrayBuffer();
  }

  const totalBytes = arrayBuffer.byteLength;
  onProgress?.(100, totalBytes, totalBytes);

  const cacheResponse = new Response(arrayBuffer, {
    status: 200,
    headers: {
      'Content-Type': 'audio/mpeg',
      'Content-Length': String(totalBytes),
    },
  });

  const cache = await caches.open(AMBIENT_CACHE_NAME);
  await cache.put(track.url, cacheResponse);

  const meta: CachedPackMeta = {
    id: track.id,
    url: track.url,
    bytes: totalBytes,
    downloadedAt: Date.now(),
  };

  const db = await openDb();
  try {
    await putPackMetaToDb(db, meta);
  } finally {
    closeDbQuietly(db);
  }

  return meta;
}

export async function deleteAmbientPack(track: AmbientTrackMeta): Promise<void> {
  if (hasCacheStorage()) {
    try {
      const cache = await caches.open(AMBIENT_CACHE_NAME);
      await cache.delete(track.url);
    } catch {
      // Ignore cache deletion error
    }
  }

  const db = await openDb();
  try {
    await deletePackMetaFromDb(db, track.id);
  } finally {
    closeDbQuietly(db);
  }
}

export async function clearAllAmbientPacks(): Promise<void> {
  if (hasCacheStorage()) {
    try {
      await caches.delete(AMBIENT_CACHE_NAME);
    } catch {
      // Ignore cache deletion error
    }
  }

  const db = await openDb();
  try {
    await clearPackMetaDb(db);
  } finally {
    closeDbQuietly(db);
  }
}

export async function fetchAmbientArrayBuffer(url: string): Promise<ArrayBuffer> {
  if (hasCacheStorage()) {
    try {
      const cache = await caches.open(AMBIENT_CACHE_NAME);
      const cached = await cache.match(url);
      if (cached && cached.ok) {
        return await cached.arrayBuffer();
      }
    } catch {
      // Fall through to network fetch if cache lookup fails
    }
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(
      'You are offline and this ambient sound is not downloaded yet. Download it in the Offline tab when connected.',
    );
  }

  let response: Response;
  try {
    response = await fetch(url);
  } catch {
    throw new Error(
      'Unable to stream this ambient sound. Check your internet connection or download it for offline playback.',
    );
  }

  if (!response.ok) {
    throw new Error(`Unable to load ambient sound (HTTP ${response.status}).`);
  }

  return await response.arrayBuffer();
}

export async function getStorageEstimate(): Promise<StorageEstimateInfo> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.estimate !== 'function'
  ) {
    return { usageBytes: 0, quotaBytes: 0, supported: false };
  }

  try {
    const estimate = await navigator.storage.estimate();
    return {
      usageBytes: typeof estimate.usage === 'number' ? estimate.usage : 0,
      quotaBytes: typeof estimate.quota === 'number' ? estimate.quota : 0,
      supported: true,
    };
  } catch {
    return { usageBytes: 0, quotaBytes: 0, supported: false };
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unitIdx = 0;

  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx += 1;
  }

  if (unitIdx === 0) {
    return `${Math.round(value)} B`;
  }
  if (unitIdx === 1) {
    return `${Math.round(value)} KB`;
  }
  return `${value.toFixed(1)} ${units[unitIdx]}`;
}

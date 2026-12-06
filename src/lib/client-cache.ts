// Persistent client-side cache (Memory + IndexedDB) for Job Sheets, Transactions, Contacts, and Company Profiles.
// Survives page reloads and browser restarts so Delta Sync only downloads newly created/updated records.

type CacheEntry<T> = {
  data: T;
  timestamp: number;
  lastSyncMs: number;
};

type PersistedRecord = {
  key: string;
  data: any;
  timestamp: number;
  lastSyncMs: number;
};

const DB_NAME = 'ptpos_persistent_cache_v1';
const STORE_NAME = 'collections';
const DB_VERSION = 1;

const memoryCache = new Map<string, CacheEntry<any>>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

function isIndexedDbAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (!isIndexedDbAvailable()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

export function getCachedData<T>(key: string): T | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  return entry.data as T;
}

export function getCachedMeta(key: string): { timestamp: number; lastSyncMs: number } | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  return { timestamp: entry.timestamp, lastSyncMs: entry.lastSyncMs };
}

export function setCachedData<T>(key: string, data: T, lastSyncMs: number = Date.now()): void {
  memoryCache.set(key, { data, timestamp: Date.now(), lastSyncMs });
}

export function invalidateCache(keyPrefix?: string): void {
  if (!keyPrefix) {
    memoryCache.clear();
    return;
  }
  for (const key of memoryCache.keys()) {
    if (key.startsWith(keyPrefix)) {
      memoryCache.delete(key);
    }
  }
}

/**
 * Reads from memory first, then falls back to persistent IndexedDB so data loads in <50ms across reloads.
 */
export async function getPersistentCache<T>(
  key: string
): Promise<{ data: T; lastSyncMs: number; timestamp: number } | null> {
  const mem = memoryCache.get(key);
  if (mem) {
    return {
      data: mem.data as T,
      lastSyncMs: mem.lastSyncMs,
      timestamp: mem.timestamp,
    };
  }

  const db = await openCacheDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const record = req.result as PersistedRecord | undefined;
        if (!record) {
          resolve(null);
          return;
        }
        memoryCache.set(key, {
          data: record.data,
          timestamp: record.timestamp,
          lastSyncMs: record.lastSyncMs,
        });
        resolve({
          data: record.data as T,
          lastSyncMs: record.lastSyncMs,
          timestamp: record.timestamp,
        });
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Saves data to both memory cache and IndexedDB.
 */
export async function setPersistentCache<T>(
  key: string,
  data: T,
  lastSyncMs: number = Date.now()
): Promise<void> {
  const now = Date.now();
  memoryCache.set(key, { data, timestamp: now, lastSyncMs });

  const db = await openCacheDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put({
        key,
        data,
        timestamp: now,
        lastSyncMs,
      } satisfies PersistedRecord);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Clears a cache entry (or prefix) from both memory and IndexedDB.
 */
export async function invalidatePersistentCache(keyPrefix?: string): Promise<void> {
  invalidateCache(keyPrefix);

  const db = await openCacheDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      if (!keyPrefix) {
        store.clear();
      } else {
        const keysReq = store.getAllKeys();
        keysReq.onsuccess = () => {
          const keys = keysReq.result as string[];
          keys.forEach((k) => {
            if (typeof k === 'string' && k.startsWith(keyPrefix)) {
              store.delete(k);
            }
          });
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Merges delta-synced upserts & deleted IDs into an existing array without re-fetching unchanged items.
 */
export function mergeDeltaItems<T extends { id?: string }>(
  existing: T[],
  upserted: T[],
  deletedIds: string[] = []
): T[] {
  const deletedSet = new Set(deletedIds);
  const byId = new Map<string, T>();

  for (const item of existing) {
    if (item.id && !deletedSet.has(item.id)) {
      byId.set(item.id, item);
    }
  }
  for (const item of upserted) {
    if (item.id && !deletedSet.has(item.id)) {
      byId.set(item.id, item);
    }
  }

  return Array.from(byId.values());
}

/**
 * Patches an existing cached list in place (memory + IndexedDB) with zero Firestore reads.
 */
export async function patchPersistentList<T extends { id?: string }>(
  key: string,
  updater: (items: T[]) => T[]
): Promise<T[] | null> {
  const cached = await getPersistentCache<T[]>(key);
  if (!cached) return null;
  const next = updater(cached.data);
  await setPersistentCache(key, next, cached.lastSyncMs);
  return next;
}

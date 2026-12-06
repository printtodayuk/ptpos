'use client';

import { useState, useEffect, useCallback } from 'react';
import type { Contact } from '@/lib/types';
import { syncContactsDelta } from '@/lib/server-actions-contacts';
import {
  getPersistentCache,
  setPersistentCache,
  mergeDeltaItems,
} from '@/lib/client-cache';

const CONTACTS_CACHE_KEY = 'contacts_all';
// Skip hitting the server if we already delta-synced within the last 5 minutes
const DELTA_STALE_MS = 5 * 60 * 1000;

let inFlightSync: Promise<Contact[]> | null = null;
const listeners = new Set<(contacts: Contact[]) => void>();

function notifyListeners(contacts: Contact[]) {
  listeners.forEach((cb) => cb(contacts));
}

function sortContactsNewestFirst(list: Contact[]): Contact[] {
  return [...list].sort((a, b) => {
    const ta = a.createdAt ? new Date(a.createdAt as any).getTime() : 0;
    const tb = b.createdAt ? new Date(b.createdAt as any).getTime() : 0;
    return tb - ta;
  });
}

export async function syncSharedContacts(mode: 'auto' | 'delta' | 'full' = 'auto'): Promise<Contact[]> {
  if (inFlightSync && mode === 'auto') {
    return inFlightSync;
  }

  const run = async (): Promise<Contact[]> => {
    const cached = mode === 'full' ? null : await getPersistentCache<Contact[]>(CONTACTS_CACHE_KEY);

    if (cached && mode === 'auto' && Date.now() - cached.timestamp < DELTA_STALE_MS) {
      return cached.data;
    }

    const res = await syncContactsDelta(cached ? cached.lastSyncMs : undefined);

    let nextContacts: Contact[];
    if (res.mode === 'full' || !cached) {
      nextContacts = sortContactsNewestFirst(res.items);
    } else {
      nextContacts = sortContactsNewestFirst(
        mergeDeltaItems(cached.data, res.items, res.deletedIds)
      );
    }

    await setPersistentCache(CONTACTS_CACHE_KEY, nextContacts, res.serverTimeMs);
    notifyListeners(nextContacts);
    return nextContacts;
  };

  inFlightSync = run().finally(() => {
    inFlightSync = null;
  });

  return inFlightSync;
}

/**
 * Shared Contacts hook backed by IndexedDB + silent Delta Sync.
 * Gives instant 0ms 1-2 letter autocomplete across all contacts with ~0 Firestore reads per form open.
 */
export function useCachedContacts() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;

    const listener = (updated: Contact[]) => {
      if (active) setContacts(updated);
    };
    listeners.add(listener);

    (async () => {
      const cached = await getPersistentCache<Contact[]>(CONTACTS_CACHE_KEY);
      if (active && cached) {
        setContacts(cached.data);
        setIsLoading(false);
      }

      try {
        const synced = await syncSharedContacts('auto');
        if (active) {
          setContacts(synced);
        }
      } catch (err) {
        console.error('Failed to sync contacts:', err);
      } finally {
        if (active) setIsLoading(false);
      }
    })();

    return () => {
      active = false;
      listeners.delete(listener);
    };
  }, []);

  const refreshContacts = useCallback(async (forceFull: boolean = false) => {
    setIsLoading(true);
    try {
      const synced = await syncSharedContacts(forceFull ? 'full' : 'delta');
      setContacts(synced);
    } finally {
      setIsLoading(false);
    }
  }, []);

  return { contacts, isLoading, refreshContacts };
}

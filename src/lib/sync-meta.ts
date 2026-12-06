import 'server-only';

import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export type SyncEntity = 'jobSheets' | 'transactions' | 'contacts';

type TombstoneEntry = {
  id: string;
  at: number;
};

type SyncMetaDoc = {
  deletedJobSheets?: TombstoneEntry[];
  deletedTransactions?: TombstoneEntry[];
  deletedContacts?: TombstoneEntry[];
  updatedAt?: number;
};

const SYNC_META_REF = () => doc(db, 'settings', 'syncMeta');
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_ENTRIES = 500;
const CLOCK_SKEW_BUFFER_MS = 60 * 1000; // 60s safety overlap

function getFieldForEntity(entity: SyncEntity): keyof Omit<SyncMetaDoc, 'updatedAt'> {
  if (entity === 'jobSheets') return 'deletedJobSheets';
  if (entity === 'transactions') return 'deletedTransactions';
  return 'deletedContacts';
}

/**
 * Appends lightweight deletion tombstones to `settings/syncMeta` so other staff PCs
 * remove deleted records cleanly during Delta Sync (costs only 1 read per delta check).
 */
export async function recordDeletionTombstones(
  entity: SyncEntity,
  ids: string[]
): Promise<void> {
  const cleanIds = ids.filter((id): id is string => Boolean(id && id.trim()));
  if (cleanIds.length === 0) return;

  try {
    const ref = SYNC_META_REF();
    const snap = await getDoc(ref);
    const existingData: SyncMetaDoc = snap.exists() ? (snap.data() as SyncMetaDoc) : {};
    const field = getFieldForEntity(entity);

    const now = Date.now();
    const cutoff = now - RETENTION_MS;
    const prevList = Array.isArray(existingData[field]) ? existingData[field]! : [];

    // Deduplicate and prune old entries
    const byId = new Map<string, TombstoneEntry>();
    for (const entry of prevList) {
      if (entry && entry.id && entry.at >= cutoff) {
        byId.set(entry.id, entry);
      }
    }
    for (const id of cleanIds) {
      byId.set(id, { id, at: now });
    }

    const pruned = Array.from(byId.values())
      .sort((a, b) => b.at - a.at)
      .slice(0, MAX_ENTRIES);

    await setDoc(
      ref,
      {
        [field]: pruned,
        updatedAt: now,
      },
      { merge: true }
    );
  } catch (err) {
    console.error(`Failed to record deletion tombstones for ${entity}:`, err);
  }
}

/**
 * Returns document IDs deleted after `sinceMs` (with a 60-second clock skew safety buffer).
 */
export async function getDeletedIdsSince(
  entity: SyncEntity,
  sinceMs: number
): Promise<string[]> {
  if (!sinceMs || sinceMs <= 0) return [];
  try {
    const snap = await getDoc(SYNC_META_REF());
    if (!snap.exists()) return [];
    const data = snap.data() as SyncMetaDoc;
    const field = getFieldForEntity(entity);
    const list = Array.isArray(data[field]) ? data[field]! : [];
    const threshold = Math.max(0, sinceMs - CLOCK_SKEW_BUFFER_MS);
    return list.filter((e) => e && e.id && e.at >= threshold).map((e) => e.id);
  } catch (err) {
    console.error(`Failed to read deletion tombstones for ${entity}:`, err);
    return [];
  }
}

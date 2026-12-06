
'use server';

import {
  addDoc,
  collection,
  serverTimestamp,
  getDocs,
  orderBy,
  query,
  Timestamp,
  writeBatch,
  doc,
  updateDoc,
  deleteDoc,
  limit,
  where,
} from 'firebase/firestore';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { Contact } from '@/lib/types';
import { ContactSchema } from '@/lib/types';
import { db } from '@/lib/firebase';
import { getDeletedIdsSince, recordDeletionTombstones } from '@/lib/sync-meta';

const CreateContactSchema = ContactSchema.omit({
  id: true,
  createdAt: true,
});

export async function addContact(data: z.infer<typeof CreateContactSchema>) {
  const validatedData = CreateContactSchema.safeParse(data);
  if (!validatedData.success) {
    return {
      success: false,
      message: 'Validation failed.',
      errors: validatedData.error.flatten().fieldErrors,
    };
  }

  try {
    const createdRef = await addDoc(collection(db, 'contacts'), {
      ...validatedData.data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    revalidatePath('/contact-list');
    return { success: true, message: 'Contact saved successfully.', id: createdRef.id };
  } catch (error) {
    console.error('Error adding contact:', error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : 'An unexpected error occurred.',
    };
  }
}

export async function updateContact(id: string, data: z.infer<typeof CreateContactSchema>) {
  const validatedData = CreateContactSchema.safeParse(data);
  if (!validatedData.success) {
    return {
      success: false,
      message: 'Validation failed.',
      errors: validatedData.error.flatten().fieldErrors,
    };
  }

  try {
    const contactRef = doc(db, 'contacts', id);
    await updateDoc(contactRef, {
      ...validatedData.data,
      updatedAt: serverTimestamp(),
    });

    revalidatePath('/contact-list');
    revalidatePath('/job-sheet');
    revalidatePath('/quotation');
    return { success: true, message: 'Contact updated successfully.' };
  } catch (error) {
    console.error('Error updating contact:', error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : 'An unexpected error occurred.',
    };
  }
}

export async function deleteContact(id: string) {
  try {
    const contactRef = doc(db, 'contacts', id);
    await deleteDoc(contactRef);
    await recordDeletionTombstones('contacts', [id]);
    revalidatePath('/contact-list');
    return { success: true, message: 'Contact deleted successfully.' };
  } catch (error) {
    console.error('Error deleting contact:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Failed to delete contact.',
    };
  }
}

export async function bulkAddContacts(contacts: z.infer<typeof CreateContactSchema>[]) {
  if (!contacts || contacts.length === 0) {
    return { success: false, message: 'No contacts provided.' };
  }

  try {
    // Firestore batches are limited to 500 operations
    const chunks = [];
    for (let i = 0; i < contacts.length; i += 500) {
      chunks.push(contacts.slice(i, i + 500));
    }

    let successCount = 0;
    for (const chunk of chunks) {
      const batch = writeBatch(db);
      chunk.forEach((contactData) => {
        const validated = CreateContactSchema.safeParse(contactData);
        if (validated.success) {
          const contactRef = doc(collection(db, 'contacts'));
          batch.set(contactRef, {
            ...validated.data,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          successCount++;
        }
      });
      await batch.commit();
    }

    revalidatePath('/contact-list');
    return { success: true, message: `Successfully imported ${successCount} contacts.` };
  } catch (error) {
    console.error('Error bulk adding contacts:', error);
    return { success: false, message: 'Failed to bulk import contacts.' };
  }
}

function mapContactDoc(docSnap: any): Contact {
  const data = docSnap.data();
  const createdAtTimestamp = data.createdAt as Timestamp | undefined;
  return {
    ...data,
    id: docSnap.id,
    createdAt: createdAtTimestamp?.toDate
      ? createdAtTimestamp.toDate().toISOString()
      : data.createdAt
      ? String(data.createdAt)
      : new Date().toISOString(),
  } as Contact;
}

export async function getContacts(): Promise<Contact[]> {
  try {
    const q = query(collection(db, 'contacts'), orderBy('createdAt', 'desc'));
    const querySnapshot = await getDocs(q);
    return querySnapshot.docs.map(mapContactDoc);
  } catch (e) {
    console.error('Error fetching contacts:', e);
    return [];
  }
}

export async function syncContactsDelta(sinceMs?: number): Promise<{
  mode: 'full' | 'delta';
  items: Contact[];
  deletedIds: string[];
  serverTimeMs: number;
}> {
  const serverTimeMs = Date.now();

  if (!sinceMs || sinceMs <= 0) {
    const items = await getContacts();
    return { mode: 'full', items, deletedIds: [], serverTimeMs };
  }

  try {
    const overlapTs = Timestamp.fromMillis(Math.max(0, sinceMs - 60 * 1000));
    const [createdSnap, updatedSnap, deletedIds] = await Promise.all([
      getDocs(query(collection(db, 'contacts'), where('createdAt', '>=', overlapTs))),
      getDocs(query(collection(db, 'contacts'), where('updatedAt', '>=', overlapTs))),
      getDeletedIdsSince('contacts', sinceMs),
    ]);

    const byId = new Map<string, Contact>();
    createdSnap.docs.forEach((d) => byId.set(d.id, mapContactDoc(d)));
    updatedSnap.docs.forEach((d) => byId.set(d.id, mapContactDoc(d)));

    return {
      mode: 'delta',
      items: Array.from(byId.values()),
      deletedIds,
      serverTimeMs,
    };
  } catch (err) {
    console.error('Error in syncContactsDelta, falling back to full:', err);
    const items = await getContacts();
    return { mode: 'full', items, deletedIds: [], serverTimeMs };
  }
}

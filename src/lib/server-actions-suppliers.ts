'use server';

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { db } from '@/lib/firebase';
import { SupplierSchema, type Supplier } from '@/lib/types';

const SaveSupplierSchema = SupplierSchema.omit({ createdAt: true, updatedAt: true });

function toIsoOrNull(val: any): string | null {
  if (!val) return null;
  if (typeof val?.toDate === 'function') return val.toDate().toISOString();
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string') return val;
  return null;
}

function mapDocToSupplier(id: string, data: Record<string, any>): Supplier {
  return {
    id,
    supplierName: data.supplierName || '',
    contactPerson: data.contactPerson || '',
    phone: data.phone || '',
    email: data.email || '',
    address: data.address || '',
    website: data.website || '',
    vatNumber: data.vatNumber || '',
    accountNumber: data.accountNumber || '',
    notes: data.notes || null,
    createdAt: toIsoOrNull(data.createdAt),
    updatedAt: toIsoOrNull(data.updatedAt),
  };
}

export async function getSuppliers(): Promise<Supplier[]> {
  try {
    const q = query(collection(db, 'suppliers'), orderBy('supplierName', 'asc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDocToSupplier(d.id, d.data()));
  } catch (error) {
    console.error('Error fetching suppliers:', error);
    return [];
  }
}

export async function saveSupplier(
  data: z.input<typeof SaveSupplierSchema>
): Promise<{ success: boolean; message: string; supplier?: Supplier }> {
  const validated = SaveSupplierSchema.safeParse(data);
  if (!validated.success) {
    const firstErr = Object.values(validated.error.flatten().fieldErrors).flat()[0];
    return { success: false, message: firstErr || 'Validation failed.' };
  }

  try {
    const { id, ...rest } = validated.data;
    let targetId = id;

    if (id) {
      await updateDoc(doc(db, 'suppliers', id), {
        ...rest,
        updatedAt: serverTimestamp(),
      });
    } else {
      const created = await addDoc(collection(db, 'suppliers'), {
        ...rest,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      targetId = created.id;
    }

    revalidatePath('/contact-list');
    revalidatePath('/purchase-orders');

    const savedSnap = await getDoc(doc(db, 'suppliers', targetId!));
    const supplier = savedSnap.exists()
      ? mapDocToSupplier(savedSnap.id, savedSnap.data())
      : undefined;

    return {
      success: true,
      message: id ? 'Supplier updated successfully.' : 'Supplier added successfully.',
      supplier,
    };
  } catch (error) {
    console.error('Error saving supplier:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Failed to save supplier.',
    };
  }
}

export async function deleteSupplier(id: string): Promise<{ success: boolean; message: string }> {
  if (!id) {
    return { success: false, message: 'Supplier ID is required.' };
  }

  try {
    await deleteDoc(doc(db, 'suppliers', id));
    revalidatePath('/contact-list');
    revalidatePath('/purchase-orders');
    return { success: true, message: 'Supplier deleted successfully.' };
  } catch (error) {
    console.error('Error deleting supplier:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Failed to delete supplier.',
    };
  }
}

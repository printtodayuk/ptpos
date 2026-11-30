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
  runTransaction,
  serverTimestamp,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { db } from '@/lib/firebase';
import {
  PurchaseOrderSchema,
  type PurchaseOrder,
  type PurchaseOrderStatus,
} from '@/lib/types';

const SavePurchaseOrderSchema = PurchaseOrderSchema.omit({
  createdAt: true,
  updatedAt: true,
  approvedAt: true,
  purchasedAt: true,
});

function toIsoStringOrNull(val: any): string | null {
  if (!val) return null;
  if (typeof val?.toDate === 'function') return val.toDate().toISOString();
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string') return val;
  return null;
}

function mapDocToPurchaseOrder(id: string, data: Record<string, any>): PurchaseOrder {
  return {
    ...data,
    id,
    poNumber: data.poNumber || '',
    poDate: toIsoStringOrNull(data.poDate) || new Date().toISOString(),
    companyProfileId: data.companyProfileId || '',
    companyName: data.companyName || '',
    supplierName: data.supplierName || '',
    purpose: data.purpose || '',
    description: data.description || '',
    items: Array.isArray(data.items) ? data.items : [],
    status: data.status || 'Issued',
    issuedBy: data.issuedBy || 'System',
    approvedBy: data.approvedBy || null,
    approvedAt: toIsoStringOrNull(data.approvedAt),
    purchasedBy: data.purchasedBy || null,
    purchasedAt: toIsoStringOrNull(data.purchasedAt),
    linkedExpenseId: data.linkedExpenseId || null,
    linkedExId: data.linkedExId || null,
    notes: data.notes || null,
    createdAt: toIsoStringOrNull(data.createdAt),
    updatedAt: toIsoStringOrNull(data.updatedAt),
  } as PurchaseOrder;
}

async function getNextPoNumber(): Promise<string> {
  const counterRef = doc(db, 'counters', 'purchaseOrders');

  const newCount = await runTransaction(db, async (transaction) => {
    const counterDoc = await transaction.get(counterRef);
    if (!counterDoc.exists()) {
      let maxNum = 0;
      try {
        const snap = await getDocs(collection(db, 'purchaseOrders'));
        snap.docs.forEach((d) => {
          const poNum = d.data().poNumber as string | undefined;
          if (poNum) {
            const parsed = parseInt(poNum.replace(/^PO/i, ''), 10);
            if (!isNaN(parsed) && parsed > maxNum) {
              maxNum = parsed;
            }
          }
        });
      } catch (err) {
        console.error('Error scanning purchaseOrders for counter:', err);
      }
      const initialCount = maxNum > 0 ? maxNum + 1 : 1;
      transaction.set(counterRef, { count: initialCount });
      return initialCount;
    }

    const nextCount = (counterDoc.data().count || 0) + 1;
    transaction.update(counterRef, { count: nextCount });
    return nextCount;
  });

  return `PO${String(newCount).padStart(4, '0')}`;
}

export async function getPurchaseOrders(): Promise<PurchaseOrder[]> {
  try {
    const q = query(collection(db, 'purchaseOrders'), orderBy('poDate', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDocToPurchaseOrder(d.id, d.data()));
  } catch (error) {
    console.error('Error fetching purchase orders:', error);
    return [];
  }
}

export async function savePurchaseOrder(
  data: z.input<typeof SavePurchaseOrderSchema>
): Promise<{ success: boolean; message: string; purchaseOrder?: PurchaseOrder }> {
  const validated = SavePurchaseOrderSchema.safeParse(data);
  if (!validated.success) {
    const fieldErrors = validated.error.flatten().fieldErrors;
    const firstErr = Object.values(fieldErrors).flat()[0];
    return {
      success: false,
      message: firstErr || 'Validation failed.',
    };
  }

  try {
    const { id, poDate, poNumber, ...rest } = validated.data;
    const poDateObj = poDate instanceof Date ? poDate : new Date(poDate);

    const payload: Record<string, any> = {
      ...rest,
      poDate: Timestamp.fromDate(poDateObj),
      updatedAt: serverTimestamp(),
    };

    let targetId = id;
    if (id) {
      const existingRef = doc(db, 'purchaseOrders', id);
      const existingSnap = await getDoc(existingRef);
      const existingData = existingSnap.exists() ? existingSnap.data() : null;

      if (!existingData?.poNumber) {
        payload.poNumber = await getNextPoNumber();
      }

      await updateDoc(existingRef, payload);
    } else {
      const nextPoNumber = await getNextPoNumber();
      const createdRef = await addDoc(collection(db, 'purchaseOrders'), {
        ...payload,
        poNumber: nextPoNumber,
        status: payload.status || 'Issued',
        createdAt: serverTimestamp(),
      });
      targetId = createdRef.id;
    }

    revalidatePath('/purchase-orders');
    revalidatePath('/expensed');

    const savedSnap = await getDoc(doc(db, 'purchaseOrders', targetId!));
    const savedOrder = savedSnap.exists()
      ? mapDocToPurchaseOrder(savedSnap.id, savedSnap.data())
      : undefined;

    return {
      success: true,
      message: id
        ? `Purchase Order ${savedOrder?.poNumber || ''} updated.`
        : `Purchase Order ${savedOrder?.poNumber || ''} issued.`,
      purchaseOrder: savedOrder,
    };
  } catch (error) {
    console.error('Error saving purchase order:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Failed to save purchase order.',
    };
  }
}

export async function updatePurchaseOrderStatus(
  id: string,
  status: PurchaseOrderStatus,
  operator: string = 'System'
): Promise<{ success: boolean; message: string; purchaseOrder?: PurchaseOrder }> {
  if (!id) {
    return { success: false, message: 'Purchase Order ID is required.' };
  }

  try {
    const ref = doc(db, 'purchaseOrders', id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return { success: false, message: 'Purchase Order not found.' };
    }

    const updatePayload: Record<string, any> = {
      status,
      updatedAt: serverTimestamp(),
    };

    if (status === 'Approved') {
      updatePayload.approvedBy = operator;
      updatePayload.approvedAt = serverTimestamp();
    } else if (status === 'Purchased') {
      const existing = snap.data();
      if (!existing.approvedBy) {
        updatePayload.approvedBy = operator;
        updatePayload.approvedAt = serverTimestamp();
      }
      updatePayload.purchasedBy = operator;
      updatePayload.purchasedAt = serverTimestamp();
    }

    await updateDoc(ref, updatePayload);
    revalidatePath('/purchase-orders');
    revalidatePath('/expensed');

    const updatedSnap = await getDoc(ref);
    const updatedOrder = updatedSnap.exists()
      ? mapDocToPurchaseOrder(updatedSnap.id, updatedSnap.data())
      : undefined;

    return {
      success: true,
      message: `Purchase Order ${updatedOrder?.poNumber || ''} marked as ${status}.`,
      purchaseOrder: updatedOrder,
    };
  } catch (error) {
    console.error('Error updating PO status:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Failed to update status.',
    };
  }
}

export async function deletePurchaseOrder(
  id: string
): Promise<{ success: boolean; message: string }> {
  if (!id) {
    return { success: false, message: 'Purchase Order ID is required.' };
  }

  try {
    const ref = doc(db, 'purchaseOrders', id);
    await deleteDoc(ref);
    revalidatePath('/purchase-orders');
    revalidatePath('/expensed');
    return { success: true, message: 'Purchase Order deleted successfully.' };
  } catch (error) {
    console.error('Error deleting purchase order:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Failed to delete purchase order.',
    };
  }
}

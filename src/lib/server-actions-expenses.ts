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
import { deleteS3Object } from '@/lib/s3-client';
import { ExpenseSchema, type Expense } from '@/lib/types';

const SaveExpenseSchema = ExpenseSchema.omit({ createdAt: true, updatedAt: true });

async function getNextExpenseId(): Promise<string> {
  const counterRef = doc(db, 'counters', 'expenses');

  const newCount = await runTransaction(db, async (transaction) => {
    const counterDoc = await transaction.get(counterRef);
    if (!counterDoc.exists()) {
      let maxNum = 0;
      try {
        const snap = await getDocs(collection(db, 'expenses'));
        snap.docs.forEach((d) => {
          const exId = d.data().exId as string | undefined;
          if (exId) {
            const parsed = parseInt(exId.replace(/^EX/i, ''), 10);
            if (!isNaN(parsed) && parsed > maxNum) {
              maxNum = parsed;
            }
          }
        });
      } catch (err) {
        console.error('Error scanning existing expenses for ExID counter:', err);
      }
      const initialCount = maxNum > 0 ? maxNum + 1 : 1;
      transaction.set(counterRef, { count: initialCount });
      return initialCount;
    }

    const nextCount = (counterDoc.data().count || 0) + 1;
    transaction.update(counterRef, { count: nextCount });
    return nextCount;
  });

  return `EX${String(newCount).padStart(4, '0')}`;
}

export async function getExpenses(): Promise<Expense[]> {
  try {
    const q = query(collection(db, 'expenses'), orderBy('spentDate', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        ...data,
        id: d.id,
        exId: data.exId || '',
        spentDate: data.spentDate?.toDate
          ? data.spentDate.toDate().toISOString()
          : data.spentDate || new Date().toISOString(),
        createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : null,
        updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : null,
      } as Expense;
    });
  } catch (error) {
    console.error('Error fetching expenses:', error);
    return [];
  }
}

export async function saveExpense(
  data: z.input<typeof SaveExpenseSchema>
): Promise<{ success: boolean; message: string; expense?: Expense }> {
  const validated = SaveExpenseSchema.safeParse(data);
  if (!validated.success) {
    const firstErr = Object.values(validated.error.flatten().fieldErrors).flat()[0];
    return {
      success: false,
      message: firstErr || 'Validation failed.',
    };
  }

  try {
    const { id, spentDate, exId, ...rest } = validated.data;
    const spentDateObj = spentDate instanceof Date ? spentDate : new Date(spentDate);

    const payload: Record<string, any> = {
      ...rest,
      spentDate: Timestamp.fromDate(spentDateObj),
      updatedAt: serverTimestamp(),
    };

    let targetId = id;
    let finalExId = exId || '';
    let previousPurchaseOrderId: string | null = null;

    if (id) {
      const existingRef = doc(db, 'expenses', id);
      const existingSnap = await getDoc(existingRef);
      const existingData = existingSnap.exists() ? existingSnap.data() : null;
      const prevKey = existingData?.attachmentKey || null;
      previousPurchaseOrderId = existingData?.purchaseOrderId || null;

      if (!existingData?.exId) {
        finalExId = await getNextExpenseId();
        payload.exId = finalExId;
      } else {
        finalExId = existingData.exId;
      }

      await updateDoc(existingRef, payload);

      if (prevKey && prevKey !== rest.attachmentKey) {
        await deleteS3Object(prevKey);
      }
    } else {
      finalExId = await getNextExpenseId();
      const createdRef = await addDoc(collection(db, 'expenses'), {
        ...payload,
        exId: finalExId,
        createdAt: serverTimestamp(),
      });
      targetId = createdRef.id;
    }

    // Sync PO link on previous & newly selected Purchase Order
    const newPurchaseOrderId = rest.purchaseOrderId || null;
    if (previousPurchaseOrderId && previousPurchaseOrderId !== newPurchaseOrderId) {
      try {
        const oldPoRef = doc(db, 'purchaseOrders', previousPurchaseOrderId);
        const oldPoSnap = await getDoc(oldPoRef);
        if (oldPoSnap.exists() && oldPoSnap.data().linkedExpenseId === targetId) {
          await updateDoc(oldPoRef, {
            linkedExpenseId: null,
            linkedExId: null,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (poErr) {
        console.error('Failed to unlink previous PO:', poErr);
      }
    }

    if (newPurchaseOrderId) {
      try {
        const poRef = doc(db, 'purchaseOrders', newPurchaseOrderId);
        const poSnap = await getDoc(poRef);
        if (poSnap.exists()) {
          const poData = poSnap.data();
          const poUpdate: Record<string, any> = {
            linkedExpenseId: targetId,
            linkedExId: finalExId || null,
            updatedAt: serverTimestamp(),
          };
          // Automatically transition Approved -> Purchased when an expense bill is recorded
          if (poData.status === 'Approved') {
            poUpdate.status = 'Purchased';
            poUpdate.purchasedBy = rest.operator || 'System';
            poUpdate.purchasedAt = serverTimestamp();
          }
          await updateDoc(poRef, poUpdate);
        }
      } catch (poErr) {
        console.error('Failed to update linked PO status:', poErr);
      }
    }

    revalidatePath('/expensed');
    revalidatePath('/purchase-orders');

    const savedSnap = await getDoc(doc(db, 'expenses', targetId!));
    const savedData = savedSnap.data();
    const expense: Expense | undefined = savedData
      ? ({
          ...savedData,
          id: savedSnap.id,
          exId: savedData.exId || '',
          spentDate: savedData.spentDate?.toDate
            ? savedData.spentDate.toDate().toISOString()
            : new Date().toISOString(),
          createdAt: savedData.createdAt?.toDate ? savedData.createdAt.toDate().toISOString() : null,
          updatedAt: savedData.updatedAt?.toDate ? savedData.updatedAt.toDate().toISOString() : null,
        } as Expense)
      : undefined;

    return {
      success: true,
      message: id ? 'Expense updated successfully.' : `Expense ${expense?.exId || ''} added successfully.`,
      expense,
    };
  } catch (error) {
    console.error('Error saving expense:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Failed to save expense.',
    };
  }
}

export async function deleteExpense(id: string): Promise<{ success: boolean; message: string }> {
  if (!id) {
    return { success: false, message: 'Expense ID is required.' };
  }

  try {
    const ref = doc(db, 'expenses', id);
    const snap = await getDoc(ref);
    const snapData = snap.exists() ? snap.data() : null;
    const attachmentKey = snapData?.attachmentKey || null;
    const purchaseOrderId = snapData?.purchaseOrderId || null;

    await deleteDoc(ref);
    if (attachmentKey) {
      await deleteS3Object(attachmentKey);
    }

    if (purchaseOrderId) {
      try {
        const poRef = doc(db, 'purchaseOrders', purchaseOrderId);
        const poSnap = await getDoc(poRef);
        if (poSnap.exists() && poSnap.data().linkedExpenseId === id) {
          await updateDoc(poRef, {
            linkedExpenseId: null,
            linkedExId: null,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (poErr) {
        console.error('Failed to unlink deleted expense from PO:', poErr);
      }
    }

    revalidatePath('/expensed');
    revalidatePath('/purchase-orders');
    return { success: true, message: 'Expense deleted successfully.' };
  } catch (error) {
    console.error('Error deleting expense:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Failed to delete expense.',
    };
  }
}

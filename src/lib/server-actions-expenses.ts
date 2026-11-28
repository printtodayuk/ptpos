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
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { db } from '@/lib/firebase';
import { deleteS3Object } from '@/lib/s3-client';
import { ExpenseSchema, type Expense } from '@/lib/types';

const SaveExpenseSchema = ExpenseSchema.omit({ createdAt: true, updatedAt: true });

export async function getExpenses(): Promise<Expense[]> {
  try {
    const q = query(collection(db, 'expenses'), orderBy('spentDate', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        ...data,
        id: d.id,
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
    const { id, spentDate, ...rest } = validated.data;
    const spentDateObj = spentDate instanceof Date ? spentDate : new Date(spentDate);

    const payload: Record<string, any> = {
      ...rest,
      spentDate: Timestamp.fromDate(spentDateObj),
      updatedAt: serverTimestamp(),
    };

    let targetId = id;
    if (id) {
      const existingRef = doc(db, 'expenses', id);
      const existingSnap = await getDoc(existingRef);
      const prevKey = existingSnap.exists() ? existingSnap.data().attachmentKey : null;

      await updateDoc(existingRef, payload);

      if (prevKey && rest.attachmentKey && prevKey !== rest.attachmentKey) {
        await deleteS3Object(prevKey);
      }
    } else {
      const createdRef = await addDoc(collection(db, 'expenses'), {
        ...payload,
        createdAt: serverTimestamp(),
      });
      targetId = createdRef.id;
    }

    revalidatePath('/expensed');

    const savedSnap = await getDoc(doc(db, 'expenses', targetId!));
    const savedData = savedSnap.data();
    const expense: Expense | undefined = savedData
      ? ({
          ...savedData,
          id: savedSnap.id,
          spentDate: savedData.spentDate?.toDate
            ? savedData.spentDate.toDate().toISOString()
            : new Date().toISOString(),
          createdAt: savedData.createdAt?.toDate ? savedData.createdAt.toDate().toISOString() : null,
          updatedAt: savedData.updatedAt?.toDate ? savedData.updatedAt.toDate().toISOString() : null,
        } as Expense)
      : undefined;

    return {
      success: true,
      message: id ? 'Expense updated successfully.' : 'Expense added successfully.',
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
    const attachmentKey = snap.exists() ? snap.data().attachmentKey : null;

    await deleteDoc(ref);
    if (attachmentKey) {
      await deleteS3Object(attachmentKey);
    }

    revalidatePath('/expensed');
    return { success: true, message: 'Expense deleted successfully.' };
  } catch (error) {
    console.error('Error deleting expense:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Failed to delete expense.',
    };
  }
}

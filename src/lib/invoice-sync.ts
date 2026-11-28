import 'server-only';

import {
  collection,
  doc,
  getDocs,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/firebase';
import type { InvoiceStatus, JobSheet } from '@/lib/types';

export function computeInvoicePaymentFields(
  totalAmount: number,
  paidAmount: number,
  currentStatus?: InvoiceStatus
): {
  paidAmount: number;
  dueAmount: number;
  status: InvoiceStatus;
} {
  const safeTotal = Math.max(0, Number(totalAmount) || 0);
  const safePaid = Math.max(0, Number(paidAmount) || 0);
  const dueAmount = Math.max(0, Number((safeTotal - safePaid).toFixed(2)));

  let status: InvoiceStatus = currentStatus || 'Draft';
  if (currentStatus === 'Refunded') {
    status = 'Refunded';
  } else if (dueAmount <= 0 && (safeTotal > 0 || safePaid > 0)) {
    status = 'Paid';
  } else if (safePaid > 0 && dueAmount > 0) {
    status = 'Partially Paid';
  } else if (safePaid <= 0) {
    if (currentStatus === 'Paid' || currentStatus === 'Partially Paid') {
      status = 'Sent';
    }
  }

  return {
    paidAmount: Number(safePaid.toFixed(2)),
    dueAmount,
    status,
  };
}

/**
 * Syncs all invoices linked to a Job Sheet whenever the Job Sheet's prices/items
 * OR its recorded payment totals change.
 */
export async function syncLinkedInvoicesFromJobSheet(
  jobSheetId: string,
  jobSheetData: Partial<JobSheet>
): Promise<void> {
  try {
    const matchedDocs = new Map<string, any>();

    if (jobSheetId) {
      const byDocIdSnap = await getDocs(
        query(collection(db, 'invoices'), where('jobSheetId', '==', jobSheetId))
      );
      byDocIdSnap.docs.forEach((d) => matchedDocs.set(d.id, d));
    }

    if (jobSheetData.jobId) {
      const byJobIdSnap = await getDocs(
        query(collection(db, 'invoices'), where('jobId', '==', jobSheetData.jobId))
      );
      byJobIdSnap.docs.forEach((d) => matchedDocs.set(d.id, d));
    }

    if (jobSheetData.invoiceNumber) {
      const byInvNumSnap = await getDocs(
        query(collection(db, 'invoices'), where('invoiceId', '==', jobSheetData.invoiceNumber))
      );
      byInvNumSnap.docs.forEach((d) => matchedDocs.set(d.id, d));
    }

    if (matchedDocs.size === 0) return;

    const updates = Array.from(matchedDocs.values()).map(async (invDoc) => {
      const invData = invDoc.data();

      const nextSubTotal =
        typeof jobSheetData.subTotal === 'number'
          ? jobSheetData.subTotal
          : Number(invData.subTotal || 0);
      const nextDiscountType = jobSheetData.discountType || invData.discountType || 'amount';
      const nextDiscountValue =
        typeof jobSheetData.discountValue === 'number'
          ? jobSheetData.discountValue
          : Number(invData.discountValue || 0);
      const nextDiscountAmount =
        typeof jobSheetData.discountAmount === 'number'
          ? jobSheetData.discountAmount
          : Number(invData.discountAmount || 0);
      const nextSubTotalAfterDiscount =
        typeof jobSheetData.subTotalAfterDiscount === 'number'
          ? jobSheetData.subTotalAfterDiscount
          : nextSubTotal;
      const nextVatAmount =
        typeof jobSheetData.vatAmount === 'number'
          ? jobSheetData.vatAmount
          : Number(invData.vatAmount || 0);
      const nextTotalAmount =
        typeof jobSheetData.totalAmount === 'number'
          ? jobSheetData.totalAmount
          : Number(invData.totalAmount || 0);

      const nextItems = Array.isArray(jobSheetData.jobItems)
        ? jobSheetData.jobItems.map((item) => ({
            description: item.description,
            quantity: item.quantity,
            price: item.price,
            vatApplied: item.vatApplied ?? false,
          }))
        : invData.items;

      const nextPaidRaw =
        typeof jobSheetData.paidAmount === 'number'
          ? jobSheetData.paidAmount
          : Number(invData.paidAmount || 0);

      const paymentFields = computeInvoicePaymentFields(
        nextTotalAmount,
        nextPaidRaw,
        invData.status as InvoiceStatus
      );

      await updateDoc(doc(db, 'invoices', invDoc.id), {
        items: nextItems,
        subTotal: nextSubTotal,
        discountType: nextDiscountType,
        discountValue: nextDiscountValue,
        discountAmount: nextDiscountAmount,
        subTotalAfterDiscount: nextSubTotalAfterDiscount,
        vatAmount: nextVatAmount,
        totalAmount: nextTotalAmount,
        paidAmount: paymentFields.paidAmount,
        dueAmount: paymentFields.dueAmount,
        status: paymentFields.status,
      });
    });

    await Promise.all(updates);

    revalidatePath('/invoice-generator');
  } catch (error) {
    console.error('Error syncing linked invoices from Job Sheet:', error);
  }
}

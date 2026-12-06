'use server';

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/firebase';
import { deleteS3Object } from '@/lib/s3-client';
import { recordDeletionTombstones } from '@/lib/sync-meta';
import type { JobSheet, Quotation } from '@/lib/types';

export type LinkedRecordSummary = {
  jobSheetDocId?: string | null;
  jobId?: string | null;
  quotationId?: string | null;
  invoices: { id: string; invoiceId: string; totalAmount: number; status: string }[];
  transactions: { id: string; transactionId: string; paidAmount: number; paymentMethod: string }[];
  stripeFeeExpenses: { id: string; exId: string; totalAmount: number; attachmentKey?: string | null }[];
  hasStripePayments: boolean;
};

async function collectLinkedRecordsForChain({
  jobSheetDocId,
  jobId,
  invoiceDocId,
  invoiceNumber,
}: {
  jobSheetDocId?: string | null;
  jobId?: string | null;
  invoiceDocId?: string | null;
  invoiceNumber?: string | null;
}): Promise<LinkedRecordSummary> {
  let resolvedJsDocId: string | null = jobSheetDocId || null;
  let resolvedJobId: string | null = jobId || null;
  let resolvedInvNum: string | null = invoiceNumber || null;

  // 1. Resolve Job Sheet if only jobId or invoiceNumber is known
  if (!resolvedJsDocId && resolvedJobId) {
    const snap = await getDocs(
      query(collection(db, 'jobSheets'), where('jobId', '==', resolvedJobId), limit(1))
    );
    if (!snap.empty) {
      resolvedJsDocId = snap.docs[0].id;
      resolvedInvNum = resolvedInvNum || snap.docs[0].data().invoiceNumber || null;
    }
  } else if (resolvedJsDocId) {
    const snap = await getDoc(doc(db, 'jobSheets', resolvedJsDocId));
    if (snap.exists()) {
      resolvedJobId = resolvedJobId || snap.data().jobId || null;
      resolvedInvNum = resolvedInvNum || snap.data().invoiceNumber || null;
    }
  }

  // 2. Collect all linked Invoices
  const invoiceMap = new Map<string, any>();
  if (invoiceDocId) {
    const snap = await getDoc(doc(db, 'invoices', invoiceDocId));
    if (snap.exists()) {
      invoiceMap.set(snap.id, snap.data());
      resolvedJsDocId = resolvedJsDocId || snap.data().jobSheetId || null;
      resolvedJobId = resolvedJobId || snap.data().jobId || null;
      resolvedInvNum = resolvedInvNum || snap.data().invoiceId || null;
    }
  }
  if (resolvedJsDocId) {
    const snap = await getDocs(
      query(collection(db, 'invoices'), where('jobSheetId', '==', resolvedJsDocId))
    );
    snap.docs.forEach((d) => invoiceMap.set(d.id, d.data()));
  }
  if (resolvedJobId) {
    const snap = await getDocs(
      query(collection(db, 'invoices'), where('jobId', '==', resolvedJobId))
    );
    snap.docs.forEach((d) => invoiceMap.set(d.id, d.data()));
  }
  if (resolvedInvNum) {
    const snap = await getDocs(
      query(collection(db, 'invoices'), where('invoiceId', '==', resolvedInvNum))
    );
    snap.docs.forEach((d) => invoiceMap.set(d.id, d.data()));
  }

  // If invoice revealed a jobId, ensure resolvedJsDocId is found
  if (!resolvedJsDocId && resolvedJobId) {
    const snap = await getDocs(
      query(collection(db, 'jobSheets'), where('jobId', '==', resolvedJobId), limit(1))
    );
    if (!snap.empty) {
      resolvedJsDocId = snap.docs[0].id;
    }
  }

  // 3. Collect all linked Transactions (supports 0, 1, or multiple partial-payment TIDs)
  const txMap = new Map<string, any>();
  if (resolvedJobId) {
    const snap = await getDocs(
      query(collection(db, 'transactions'), where('jid', '==', resolvedJobId))
    );
    snap.docs.forEach((d) => txMap.set(d.id, d.data()));
  }

  const invoiceNumbersToMatch = new Set<string>();
  if (resolvedInvNum) invoiceNumbersToMatch.add(resolvedInvNum);
  invoiceMap.forEach((data) => {
    if (data.invoiceId) invoiceNumbersToMatch.add(data.invoiceId);
  });

  for (const invNo of invoiceNumbersToMatch) {
    const snap = await getDocs(
      query(collection(db, 'transactions'), where('invoiceNumber', '==', invNo))
    );
    snap.docs.forEach((d) => txMap.set(d.id, d.data()));
  }

  // 4. Find linked Quotation (if any)
  let quotationId: string | null = null;
  if (resolvedJobId) {
    const qSnap = await getDocs(
      query(collection(db, 'quotations'), where('jid', '==', resolvedJobId), limit(1))
    );
    if (!qSnap.empty) {
      quotationId = qSnap.docs[0].data().quotationId || null;
    }
  }

  // 5. Collect auto-logged Stripe Fee Expenses linked to these invoices / payment intents
  const stripeIntents = new Set<string>();
  invoiceMap.forEach((data) => {
    if (Array.isArray(data.stripePaymentIntentIds)) {
      data.stripePaymentIntentIds.forEach((pi: string) => stripeIntents.add(pi));
    }
    if (Array.isArray(data.stripeFeeRecordedIntents)) {
      data.stripeFeeRecordedIntents.forEach((pi: string) => stripeIntents.add(pi));
    }
  });

  const stripeFeeExpenses: LinkedRecordSummary['stripeFeeExpenses'] = [];
  if (stripeIntents.size > 0 || invoiceNumbersToMatch.size > 0) {
    try {
      const expSnap = await getDocs(
        query(collection(db, 'expenses'), where('operator', '==', 'Stripe Auto'))
      );
      expSnap.docs.forEach((d) => {
        const exp = d.data();
        const refStr = String(exp.reference || '');
        const notesStr = String(exp.notes || '');
        const matchesIntent = Array.from(stripeIntents).some((pi) => notesStr.includes(pi));
        const matchesInv = Array.from(invoiceNumbersToMatch).some(
          (invNo) => refStr.includes(invNo) || notesStr.includes(`Invoice: ${invNo}`)
        );
        if (matchesIntent || matchesInv) {
          stripeFeeExpenses.push({
            id: d.id,
            exId: exp.exId || '',
            totalAmount: Number(exp.totalAmount || 0),
            attachmentKey: exp.attachmentKey || null,
          });
        }
      });
    } catch (err) {
      console.error('Error querying linked Stripe fee expenses:', err);
    }
  }

  const invoices = Array.from(invoiceMap.entries()).map(([id, d]) => ({
    id,
    invoiceId: d.invoiceId || '',
    totalAmount: Number(d.totalAmount || 0),
    status: d.status || 'Draft',
  }));

  const transactions = Array.from(txMap.entries()).map(([id, d]) => ({
    id,
    transactionId: d.transactionId || '',
    paidAmount: Number(d.paidAmount || d.totalAmount || 0),
    paymentMethod: d.paymentMethod || '',
  }));

  const hasStripePayments =
    stripeIntents.size > 0 ||
    transactions.some(
      (t) =>
        t.paymentMethod.startsWith('Stripe') ||
        t.transactionId === 'Stripe Online'
    );

  return {
    jobSheetDocId: resolvedJsDocId,
    jobId: resolvedJobId,
    quotationId,
    invoices,
    transactions,
    stripeFeeExpenses,
    hasStripePayments,
  };
}

export async function getJobSheetLinkedSummary(
  jobSheetDocId: string
): Promise<LinkedRecordSummary> {
  return collectLinkedRecordsForChain({ jobSheetDocId });
}

export async function getInvoiceLinkedSummary(
  invoiceDocId: string
): Promise<LinkedRecordSummary> {
  return collectLinkedRecordsForChain({ invoiceDocId });
}

async function unlockLinkedQuotation(jobId: string) {
  const quotationQuery = query(collection(db, 'quotations'), where('jid', '==', jobId), limit(1));
  const quotationSnapshot = await getDocs(quotationQuery);
  if (quotationSnapshot.empty) return;

  const quotationDoc = quotationSnapshot.docs[0];
  const quotationData = quotationDoc.data() as Quotation;
  const historyEntry = {
    timestamp: Timestamp.now(),
    operator: 'System',
    action: 'Unlocked',
    details: `Linked Job Sheet ${jobId} was deleted. Quotation is now unlocked and editable.`,
  };

  await updateDoc(quotationDoc.ref, {
    jid: null,
    status: 'Hold',
    history: [...(quotationData.history || []), historyEntry],
  });
}

export async function deleteJobSheetCascade(
  id: string,
  cascadeLinked: boolean = true
): Promise<{ success: boolean; message: string }> {
  if (!id) return { success: false, message: 'Job Sheet ID is required.' };

  try {
    const jobSheetRef = doc(db, 'jobSheets', id);
    const jobSheetSnap = await getDoc(jobSheetRef);
    if (!jobSheetSnap.exists()) {
      return { success: false, message: 'Job Sheet not found.' };
    }

    const jobSheetData = jobSheetSnap.data() as JobSheet;
    const jobId = jobSheetData.jobId || '';

    const linked = await collectLinkedRecordsForChain({
      jobSheetDocId: id,
      jobId,
      invoiceNumber: jobSheetData.invoiceNumber || null,
    });

    if (jobId) {
      await unlockLinkedQuotation(jobId);
    }

    const batch = writeBatch(db);
    batch.delete(jobSheetRef);

    if (cascadeLinked) {
      linked.invoices.forEach((inv) => {
        batch.delete(doc(db, 'invoices', inv.id));
      });
      linked.transactions.forEach((tx) => {
        batch.delete(doc(db, 'transactions', tx.id));
      });
      linked.stripeFeeExpenses.forEach((exp) => {
        batch.delete(doc(db, 'expenses', exp.id));
      });
    } else {
      // Safe unlink: clear jobSheetId/jobId on invoices so they don't point to a deleted JID
      linked.invoices.forEach((inv) => {
        batch.update(doc(db, 'invoices', inv.id), {
          jobSheetId: null,
          jobId: null,
        });
      });
    }

    await batch.commit();

    await recordDeletionTombstones('jobSheets', [id]);
    if (cascadeLinked && linked.transactions.length > 0) {
      await recordDeletionTombstones(
        'transactions',
        linked.transactions.map((tx) => tx.id)
      );
    }

    if (cascadeLinked) {
      for (const exp of linked.stripeFeeExpenses) {
        if (exp.attachmentKey) {
          await deleteS3Object(exp.attachmentKey);
        }
      }
    }

    revalidatePath('/job-sheet');
    revalidatePath('/js-report');
    revalidatePath('/quotation');
    revalidatePath('/quotation-report');
    revalidatePath('/invoice-generator');
    revalidatePath('/reporting');
    revalidatePath('/non-invoicing');
    revalidatePath('/expensed');
    revalidatePath('/admin');
    revalidatePath('/dashboard');

    const summaryParts = [`Job Sheet ${jobId}`];
    if (cascadeLinked) {
      if (linked.invoices.length > 0) summaryParts.push(`${linked.invoices.length} invoice(s)`);
      if (linked.transactions.length > 0) summaryParts.push(`${linked.transactions.length} transaction(s)`);
      if (linked.stripeFeeExpenses.length > 0) summaryParts.push(`${linked.stripeFeeExpenses.length} Stripe fee expense(s)`);
    }

    return {
      success: true,
      message: `Deleted ${summaryParts.join(', ')}.`,
    };
  } catch (error) {
    console.error('Error in deleteJobSheetCascade:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'An unexpected error occurred.',
    };
  }
}

export async function deleteInvoiceCascade(
  id: string,
  cascadeLinked: boolean = false
): Promise<{ success: boolean; message: string }> {
  if (!id) return { success: false, message: 'Invoice ID is required.' };

  try {
    const invoiceRef = doc(db, 'invoices', id);
    const invoiceSnap = await getDoc(invoiceRef);
    if (!invoiceSnap.exists()) {
      return { success: false, message: 'Invoice not found.' };
    }

    const invData = invoiceSnap.data();
    const invoiceNumber = invData.invoiceId || '';

    const linked = await collectLinkedRecordsForChain({
      invoiceDocId: id,
      invoiceNumber,
      jobSheetDocId: invData.jobSheetId || null,
      jobId: invData.jobId || null,
    });

    const batch = writeBatch(db);
    batch.delete(invoiceRef);

    if (cascadeLinked) {
      if (linked.jobSheetDocId) {
        batch.delete(doc(db, 'jobSheets', linked.jobSheetDocId));
      }
      linked.transactions.forEach((tx) => {
        batch.delete(doc(db, 'transactions', tx.id));
      });
      linked.stripeFeeExpenses.forEach((exp) => {
        batch.delete(doc(db, 'expenses', exp.id));
      });
    } else if (linked.jobSheetDocId) {
      // Invoice-only delete: clear invoiceNumber link on JID while preserving JID & payments
      batch.update(doc(db, 'jobSheets', linked.jobSheetDocId), {
        invoiceNumber: null,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();

    if (cascadeLinked) {
      if (linked.jobSheetDocId) {
        await recordDeletionTombstones('jobSheets', [linked.jobSheetDocId]);
      }
      if (linked.transactions.length > 0) {
        await recordDeletionTombstones(
          'transactions',
          linked.transactions.map((tx) => tx.id)
        );
      }
      if (linked.jobId) {
        await unlockLinkedQuotation(linked.jobId);
      }
      for (const exp of linked.stripeFeeExpenses) {
        if (exp.attachmentKey) {
          await deleteS3Object(exp.attachmentKey);
        }
      }
    }

    revalidatePath('/invoice-generator');
    revalidatePath('/job-sheet');
    revalidatePath('/js-report');
    revalidatePath('/quotation');
    revalidatePath('/reporting');
    revalidatePath('/non-invoicing');
    revalidatePath('/expensed');
    revalidatePath('/admin');
    revalidatePath('/dashboard');

    const summaryParts = [`Invoice ${invoiceNumber}`];
    if (cascadeLinked) {
      if (linked.jobId) summaryParts.push(`Job Sheet ${linked.jobId}`);
      if (linked.transactions.length > 0) summaryParts.push(`${linked.transactions.length} transaction(s)`);
      if (linked.stripeFeeExpenses.length > 0) summaryParts.push(`${linked.stripeFeeExpenses.length} Stripe fee expense(s)`);
    }

    return {
      success: true,
      message: `Deleted ${summaryParts.join(', ')}.`,
    };
  } catch (error) {
    console.error('Error in deleteInvoiceCascade:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Could not delete invoice.',
    };
  }
}

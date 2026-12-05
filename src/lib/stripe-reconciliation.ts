import 'server-only';

import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/firebase';
import { getNextTransactionId } from '@/lib/server-actions';
import { computeInvoicePaymentFields, syncLinkedInvoicesFromJobSheet } from '@/lib/invoice-sync';
import type { CompanyProfile, Invoice, JobSheet, PaymentMethod, PaymentStatus } from '@/lib/types';

export type OnlinePaymentRecordInput = {
  invoiceDocId: string;
  amountPaidGbp: number;
  stripePaymentIntentId: string;
  stripeSessionId?: string;
  payerEmail?: string | null;
  paymentMethodLabel?: PaymentMethod;
};

/**
 * Idempotently records a completed Stripe Checkout payment:
 * 1. Prevents duplicate processing via invoice.stripePaymentIntentIds
 * 2. Creates a POS Transaction in `transactions` (TID####)
 * 3. Updates the Invoice (`paidAmount`, `dueAmount`, `status`)
 * 4. Updates the linked Job Sheet (`paidAmount`, `dueAmount`, `paymentStatus`, `history`) if linked
 */
export function resolveStripePaymentMethod(company?: Partial<CompanyProfile> | null): PaymentMethod {
  const configured = company?.onlinePaymentMethodLabel;
  if (configured && configured !== 'Card Payment') {
    return configured;
  }
  const name = (company?.name || '').toLowerCase();
  const prefix = (company?.invoicePrefix || '').toUpperCase();
  if (name.includes('sign today') || prefix === 'ST') return 'Stripe ST';
  if (name.includes('today ai') || prefix === 'TA') return 'Stripe TA';
  return 'Stripe PT';
}

export async function recordOnlineInvoicePayment(
  input: OnlinePaymentRecordInput
): Promise<{
  success: boolean;
  alreadyRecorded?: boolean;
  transactionId?: string;
  message: string;
}> {
  const {
    invoiceDocId,
    amountPaidGbp,
    stripePaymentIntentId,
    stripeSessionId,
    payerEmail,
    paymentMethodLabel,
  } = input;

  if (!invoiceDocId || amountPaidGbp <= 0) {
    return { success: false, message: 'Invalid invoice or payment amount.' };
  }

  const invoiceRef = doc(db, 'invoices', invoiceDocId);
  const invoiceSnap = await getDoc(invoiceRef);

  if (!invoiceSnap.exists()) {
    return { success: false, message: 'Invoice not found.' };
  }

  const invData = invoiceSnap.data() as Record<string, any>;
  const existingIntents: string[] = Array.isArray(invData.stripePaymentIntentIds)
    ? invData.stripePaymentIntentIds
    : [];

  if (stripePaymentIntentId && existingIntents.includes(stripePaymentIntentId)) {
    return {
      success: true,
      alreadyRecorded: true,
      message: 'Payment already recorded.',
    };
  }

  // Resolve payment method label from Company Profile (Stripe PT / Stripe TA / Stripe ST)
  let resolvedPaymentMethod: PaymentMethod = paymentMethodLabel || 'Stripe PT';
  let companyNameForDesc = '';
  if (invData.companyProfileId) {
    try {
      const profSnap = await getDoc(doc(db, 'companyProfiles', invData.companyProfileId));
      if (profSnap.exists()) {
        const prof = profSnap.data() as CompanyProfile;
        companyNameForDesc = prof.name || '';
        resolvedPaymentMethod = resolveStripePaymentMethod(prof);
      }
    } catch (err) {
      console.error('Could not load company profile for online payment method:', err);
    }
  }

  const totalAmount = Number(invData.totalAmount || 0);
  const previousPaid = Number(invData.paidAmount || 0);
  const newTotalPaid = Number((previousPaid + amountPaidGbp).toFixed(2));

  const paymentFields = computeInvoicePaymentFields(
    totalAmount,
    newTotalPaid,
    invData.status
  );

  // 1. Create POS Transaction
  const newTid = await getNextTransactionId();
  const hasVat = Number(invData.vatAmount || 0) > 0;
  const netPortion = hasVat
    ? Number((amountPaidGbp / 1.2).toFixed(2))
    : Number(amountPaidGbp.toFixed(2));

  const txPayload = {
    transactionId: newTid,
    type: 'invoicing' as const,
    invoiceNumber: invData.invoiceId || null,
    date: Timestamp.now(),
    clientName: invData.clientName || 'Online Client',
    jobDescription: `Online Payment (${companyNameForDesc || 'Stripe'}) - ${invData.invoiceId || ''}${
      payerEmail ? ` (${payerEmail})` : ''
    }`,
    jid: invData.jobId || null,
    quantity: 1,
    unitPrice: netPortion,
    amount: netPortion > 0 ? netPortion : amountPaidGbp,
    vatApplied: hasVat,
    totalAmount: Number(amountPaidGbp.toFixed(2)),
    paidAmount: Number(amountPaidGbp.toFixed(2)),
    dueAmount: paymentFields.dueAmount,
    paymentMethod: resolvedPaymentMethod,
    reference: stripePaymentIntentId || stripeSessionId || invData.invoiceId || 'Stripe Online',
    operator: 'Stripe Online',
    adminChecked: false,
    checkedBy: null,
    createdAt: serverTimestamp(),
  };

  await addDoc(collection(db, 'transactions'), txPayload);

  // 2. Update Invoice
  const updatedIntentIds = stripePaymentIntentId
    ? [...existingIntents, stripePaymentIntentId]
    : existingIntents;

  await updateDoc(invoiceRef, {
    paidAmount: paymentFields.paidAmount,
    dueAmount: paymentFields.dueAmount,
    status: paymentFields.status,
    stripePaymentIntentIds: updatedIntentIds,
  });

  // 3. Update Linked Job Sheet (if present by jobSheetId or jobId)
  try {
    let jsDocSnap: any = null;
    if (invData.jobSheetId) {
      const snap = await getDoc(doc(db, 'jobSheets', invData.jobSheetId));
      if (snap.exists()) jsDocSnap = snap;
    }
    if (!jsDocSnap && invData.jobId) {
      const snap = await getDocs(
        query(collection(db, 'jobSheets'), where('jobId', '==', invData.jobId), limit(1))
      );
      if (!snap.empty) jsDocSnap = snap.docs[0];
    }

    if (jsDocSnap) {
      const jsData = jsDocSnap.data() as Omit<JobSheet, 'id'>;
      const jsTotal = Number(jsData.totalAmount || totalAmount);
      const jsNewPaid = Number((Number(jsData.paidAmount || 0) + amountPaidGbp).toFixed(2));
      const jsNewDue = Math.max(0, Number((jsTotal - jsNewPaid).toFixed(2)));
      let jsPaymentStatus: PaymentStatus = 'Unpaid';
      if (jsNewDue <= 0 && (jsTotal > 0 || jsNewPaid > 0)) {
        jsPaymentStatus = 'Paid';
      } else if (jsNewPaid > 0) {
        jsPaymentStatus = 'Partially Paid';
      }

      const historyEntry = {
        timestamp: Timestamp.now(),
        operator: 'Stripe Online',
        action: 'Online Payment Received',
        details: `Online payment of £${amountPaidGbp.toFixed(2)} received via Stripe (${newTid}). Status: ${jsPaymentStatus}.`,
      };

      await updateDoc(doc(db, 'jobSheets', jsDocSnap.id), {
        paidAmount: jsNewPaid,
        dueAmount: jsNewDue,
        paymentStatus: jsPaymentStatus,
        tid: newTid,
        history: [...(jsData.history || []), historyEntry],
      });

      // Keep all invoices linked to this JID synced too
      await syncLinkedInvoicesFromJobSheet(jsDocSnap.id, {
        ...jsData,
        paidAmount: jsNewPaid,
        dueAmount: jsNewDue,
        paymentStatus: jsPaymentStatus,
      });
    }
  } catch (jsErr) {
    console.error('Error syncing linked Job Sheet after Stripe payment:', jsErr);
  }

  revalidatePath('/invoice-generator');
  revalidatePath('/job-sheet');
  revalidatePath('/reporting');
  revalidatePath('/admin');
  revalidatePath('/dashboard');

  return {
    success: true,
    transactionId: newTid,
    message: `Recorded £${amountPaidGbp.toFixed(2)} payment (${newTid}).`,
  };
}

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
import Stripe from 'stripe';
import { db } from '@/lib/firebase';
import { getNextTransactionId } from '@/lib/server-actions';
import { saveExpense } from '@/lib/server-actions-expenses';
import { computeInvoicePaymentFields, syncLinkedInvoicesFromJobSheet } from '@/lib/invoice-sync';
import type { CompanyProfile, JobSheet, PaymentMethod, PaymentStatus } from '@/lib/types';

export type OnlinePaymentRecordInput = {
  invoiceDocId: string;
  amountPaidGbp: number;
  stripePaymentIntentId: string;
  stripeSessionId?: string;
  payerEmail?: string | null;
  paymentMethodLabel?: PaymentMethod;
  stripeFeeGbp?: number | null;
  stripeNetGbp?: number | null;
  stripeFeeDescription?: string | null;
};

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

/**
 * Fetches exact processing fee & net settlement amount from Stripe's BalanceTransaction.
 */
export async function fetchStripeFeeDetails(
  stripeSecretKey: string,
  paymentIntentId: string
): Promise<{
  feeGbp: number;
  netGbp: number;
  grossGbp: number;
  feeDescription: string;
} | null> {
  if (!stripeSecretKey || !paymentIntentId || !paymentIntentId.startsWith('pi_')) {
    return null;
  }

  try {
    const stripe = new Stripe(stripeSecretKey.trim());
    const pi = await stripe.paymentIntents.retrieve(paymentIntentId, {
      expand: ['latest_charge.balance_transaction'],
    });

    const latestCharge = pi.latest_charge;
    if (!latestCharge || typeof latestCharge === 'string') return null;

    let balanceTx = latestCharge.balance_transaction;
    if (typeof balanceTx === 'string') {
      balanceTx = await stripe.balanceTransactions.retrieve(balanceTx);
    }

    if (!balanceTx || typeof balanceTx === 'string') return null;

    const feeGbp = Number(((balanceTx.fee || 0) / 100).toFixed(2));
    const netGbp = Number(((balanceTx.net || 0) / 100).toFixed(2));
    const grossGbp = Number(((balanceTx.amount || 0) / 100).toFixed(2));
    const feeDescription =
      (balanceTx.fee_details || [])
        .map((d) => d.description)
        .filter(Boolean)
        .join(', ') || 'Stripe processing fee';

    return { feeGbp, netGbp, grossGbp, feeDescription };
  } catch (error) {
    console.error('Could not retrieve Stripe balance transaction fee:', error);
    return null;
  }
}

/**
 * Idempotently logs the Stripe processing fee as an Expense (0% VAT - UK financial fee exempt)
 * under the exact company profile so month-end bank payouts reconcile to the penny.
 */
export async function ensureStripeFeeExpense({
  invoiceDocId,
  invoiceNumber,
  companyProfileId,
  companyName,
  stripePaymentIntentId,
  grossPaidGbp,
  feeGbp,
  netGbp,
  feeDescription,
  transactionId,
}: {
  invoiceDocId: string;
  invoiceNumber: string;
  companyProfileId: string;
  companyName: string;
  stripePaymentIntentId: string;
  grossPaidGbp: number;
  feeGbp: number;
  netGbp?: number | null;
  feeDescription?: string | null;
  transactionId?: string | null;
}): Promise<{ recorded: boolean; exId?: string }> {
  if (!invoiceDocId || !companyProfileId || !stripePaymentIntentId || feeGbp <= 0) {
    return { recorded: false };
  }

  try {
    const invoiceRef = doc(db, 'invoices', invoiceDocId);
    const invSnap = await getDoc(invoiceRef);
    if (!invSnap.exists()) return { recorded: false };

    const invData = invSnap.data();
    const recordedFeeIntents: string[] = Array.isArray(invData.stripeFeeRecordedIntents)
      ? invData.stripeFeeRecordedIntents
      : [];

    if (recordedFeeIntents.includes(stripePaymentIntentId)) {
      return { recorded: false };
    }

    const computedNet =
      typeof netGbp === 'number' && netGbp >= 0
        ? netGbp
        : Math.max(0, Number((grossPaidGbp - feeGbp).toFixed(2)));

    const refLabel = `Stripe Fee — ${invoiceNumber}${transactionId ? ` (${transactionId})` : ''}`;
    const auditNotes = [
      `Auto-recorded ${feeDescription || 'Stripe processing fee'} (VAT Exempt 0%).`,
      `Invoice: ${invoiceNumber}`,
      `Gross Paid: £${grossPaidGbp.toFixed(2)} | Stripe Fee: £${feeGbp.toFixed(2)} | Net Bank Payout: £${computedNet.toFixed(2)}`,
      `Stripe Ref: ${stripePaymentIntentId}`,
    ].join('\n');

    const expRes = await saveExpense({
      spentDate: new Date(),
      companyProfileId,
      companyName: companyName || 'Company',
      supplierName: 'Stripe',
      reference: refLabel,
      vatMode: 'excluding_vat_manual',
      enteredAmount: feeGbp,
      netAmount: feeGbp,
      vatAmount: 0,
      totalAmount: feeGbp,
      notes: auditNotes,
      operator: 'Stripe Auto',
    });

    if (expRes.success) {
      await updateDoc(invoiceRef, {
        stripeFeeRecordedIntents: [...recordedFeeIntents, stripePaymentIntentId],
      });
      revalidatePath('/expensed');
      return { recorded: true, exId: expRes.expense?.exId };
    }
    return { recorded: false };
  } catch (error) {
    console.error('Error auto-logging Stripe fee expense:', error);
    return { recorded: false };
  }
}

/**
 * Idempotently records a completed Stripe Checkout payment:
 * 1. Prevents duplicate processing via invoice.stripePaymentIntentIds
 * 2. Creates a POS Transaction in `transactions` (TID####) using Stripe PT / Stripe TA / Stripe ST
 * 3. Updates the Invoice (`paidAmount`, `dueAmount`, `status`)
 * 4. Updates the linked Job Sheet (`paidAmount`, `dueAmount`, `paymentStatus`, `history`) if linked
 * 5. Automatically logs the exact Stripe processing fee into Expensed (0% VAT) for month-end audit
 */
export async function recordOnlineInvoicePayment(
  input: OnlinePaymentRecordInput
): Promise<{
  success: boolean;
  alreadyRecorded?: boolean;
  transactionId?: string;
  feeExId?: string;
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

  // Load company profile for Stripe payment method label, company name, and fee lookup
  let resolvedPaymentMethod: PaymentMethod = paymentMethodLabel || 'Stripe PT';
  let companyNameForDesc = '';
  let companyStripeSecret = '';
  if (invData.companyProfileId) {
    try {
      const profSnap = await getDoc(doc(db, 'companyProfiles', invData.companyProfileId));
      if (profSnap.exists()) {
        const prof = profSnap.data() as CompanyProfile;
        companyNameForDesc = prof.name || '';
        companyStripeSecret = prof.stripeSecretKey || '';
        resolvedPaymentMethod = resolveStripePaymentMethod(prof);
      }
    } catch (err) {
      console.error('Could not load company profile for online payment method:', err);
    }
  }

  // Resolve exact Stripe processing fee (either passed in or fetched directly from Stripe BalanceTransaction)
  let feeGbp = typeof input.stripeFeeGbp === 'number' ? input.stripeFeeGbp : 0;
  let netGbp =
    typeof input.stripeNetGbp === 'number' ? input.stripeNetGbp : null;
  let feeDescription = input.stripeFeeDescription || null;

  if (feeGbp <= 0 && companyStripeSecret && stripePaymentIntentId) {
    const feeInfo = await fetchStripeFeeDetails(companyStripeSecret, stripePaymentIntentId);
    if (feeInfo && feeInfo.feeGbp > 0) {
      feeGbp = feeInfo.feeGbp;
      netGbp = feeInfo.netGbp;
      feeDescription = feeInfo.feeDescription;
    }
  }

  // If payment was already recorded earlier, still backfill the Stripe Fee Expense if not yet logged
  if (stripePaymentIntentId && existingIntents.includes(stripePaymentIntentId)) {
    let feeExId: string | undefined;
    if (feeGbp > 0 && invData.companyProfileId) {
      const feeRes = await ensureStripeFeeExpense({
        invoiceDocId,
        invoiceNumber: invData.invoiceId || '',
        companyProfileId: invData.companyProfileId,
        companyName: companyNameForDesc,
        stripePaymentIntentId,
        grossPaidGbp: amountPaidGbp,
        feeGbp,
        netGbp,
        feeDescription,
      });
      feeExId = feeRes.exId;
    }

    return {
      success: true,
      alreadyRecorded: true,
      feeExId,
      message: 'Payment already recorded.',
    };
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

  const feeSummaryNote =
    feeGbp > 0
      ? ` | Stripe Fee: £${feeGbp.toFixed(2)} (Net: £${(
          netGbp ?? Math.max(0, amountPaidGbp - feeGbp)
        ).toFixed(2)})`
      : '';

  const txPayload = {
    transactionId: newTid,
    type: 'invoicing' as const,
    invoiceNumber: invData.invoiceId || null,
    date: Timestamp.now(),
    clientName: invData.clientName || 'Online Client',
    jobDescription: `Online Payment (${companyNameForDesc || 'Stripe'}) - ${invData.invoiceId || ''}${
      payerEmail ? ` (${payerEmail})` : ''
    }${feeSummaryNote}`,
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

  // 3. Auto-record Stripe Processing Fee in Expensed for month-end audit matching
  let feeExId: string | undefined;
  if (feeGbp > 0 && invData.companyProfileId && stripePaymentIntentId) {
    const feeRes = await ensureStripeFeeExpense({
      invoiceDocId,
      invoiceNumber: invData.invoiceId || '',
      companyProfileId: invData.companyProfileId,
      companyName: companyNameForDesc,
      stripePaymentIntentId,
      grossPaidGbp: amountPaidGbp,
      feeGbp,
      netGbp,
      feeDescription,
      transactionId: newTid,
    });
    feeExId = feeRes.exId;
  }

  // 4. Update Linked Job Sheet (if present by jobSheetId or jobId)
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
        details: `Online payment of £${amountPaidGbp.toFixed(2)} received via ${resolvedPaymentMethod} (${newTid})${
          feeGbp > 0 ? ` — Stripe fee £${feeGbp.toFixed(2)} logged as ${feeExId || 'expense'}` : ''
        }. Status: ${jsPaymentStatus}.`,
      };

      await updateDoc(doc(db, 'jobSheets', jsDocSnap.id), {
        paidAmount: jsNewPaid,
        dueAmount: jsNewDue,
        paymentStatus: jsPaymentStatus,
        tid: newTid,
        history: [...(jsData.history || []), historyEntry],
      });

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
  revalidatePath('/expensed');
  revalidatePath('/admin');
  revalidatePath('/dashboard');

  return {
    success: true,
    transactionId: newTid,
    feeExId,
    message: `Recorded £${amountPaidGbp.toFixed(2)} payment (${newTid}).`,
  };
}

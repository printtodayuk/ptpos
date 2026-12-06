import 'server-only';

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
} from 'firebase/firestore';
import { revalidatePath } from 'next/cache';
import Stripe from 'stripe';
import { db } from '@/lib/firebase';
import { computeInvoicePaymentFields } from '@/lib/invoice-sync';
import { getCompanyStripeCredentials } from '@/lib/stripe-config';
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

function toSafeLockId(rawKey: string): string {
  return rawKey.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
}

async function scanMaxCounterValue(
  collectionName: 'transactions' | 'expenses',
  fieldName: 'transactionId' | 'exId',
  prefixRegex: RegExp
): Promise<number> {
  let maxNum = 0;
  try {
    const snap = await getDocs(collection(db, collectionName));
    snap.docs.forEach((d) => {
      const val = d.data()[fieldName] as string | undefined;
      if (val) {
        const parsed = parseInt(val.replace(prefixRegex, ''), 10);
        if (!isNaN(parsed) && parsed > maxNum) {
          maxNum = parsed;
        }
      }
    });
  } catch (err) {
    console.error(`Error scanning ${collectionName} for counter seed:`, err);
  }
  return maxNum;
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
 * Atomically & idempotently logs the Stripe processing fee as an Expense (0% VAT - UK financial fee exempt)
 * guarded by an immutable Firestore lock (`stripeFeeLocks/{paymentIntentId}`) inside `runTransaction`.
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
    const lockId = toSafeLockId(stripePaymentIntentId);
    const feeLockRef = doc(db, 'stripeFeeLocks', lockId);
    const invoiceRef = doc(db, 'invoices', invoiceDocId);
    const expCounterRef = doc(db, 'counters', 'expenses');

    // Pre-seed expenses counter if missing (never query collections inside runTransaction)
    const expCounterPreCheck = await getDoc(expCounterRef);
    const seedExpMax = expCounterPreCheck.exists()
      ? 0
      : await scanMaxCounterValue('expenses', 'exId', /^EX/i);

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

    const txResult = await runTransaction(db, async (tx) => {
      // 1. READ PHASE
      const feeLockSnap = await tx.get(feeLockRef);
      const invSnap = await tx.get(invoiceRef);
      const expCounterSnap = await tx.get(expCounterRef);

      if (!invSnap.exists()) {
        return { recorded: false as const, exId: undefined };
      }

      const invData = invSnap.data();
      const recordedFeeIntents: string[] = Array.isArray(invData.stripeFeeRecordedIntents)
        ? invData.stripeFeeRecordedIntents
        : [];

      if (feeLockSnap.exists() || recordedFeeIntents.includes(stripePaymentIntentId)) {
        return {
          recorded: false as const,
          exId: (feeLockSnap.data()?.exId as string | undefined) || undefined,
        };
      }

      // 2. ALLOCATE EX#### ATOMICALLY
      let nextExpNum: number;
      if (!expCounterSnap.exists()) {
        nextExpNum = seedExpMax + 1;
        tx.set(expCounterRef, { count: nextExpNum });
      } else {
        nextExpNum = (Number(expCounterSnap.data().count) || 0) + 1;
        tx.update(expCounterRef, { count: nextExpNum });
      }
      const exId = `EX${String(nextExpNum).padStart(4, '0')}`;

      // 3. WRITE EXPENSE + IMMUTABLE LOCK + INVOICE MARKER TOGETHER
      const newExpenseRef = doc(collection(db, 'expenses'));
      tx.set(newExpenseRef, {
        exId,
        spentDate: Timestamp.now(),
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
        attachmentUrl: '',
        attachmentKey: '',
        attachmentName: '',
        purchaseOrderId: null,
        purchaseOrderNumber: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(feeLockRef, {
        paymentIntentId: stripePaymentIntentId,
        invoiceDocId,
        invoiceNumber,
        exId,
        expenseDocId: newExpenseRef.id,
        feeGbp,
        createdAt: serverTimestamp(),
      });

      tx.update(invoiceRef, {
        stripeFeeRecordedIntents: [...recordedFeeIntents, stripePaymentIntentId],
      });

      return { recorded: true as const, exId };
    });

    if (txResult.recorded) {
      revalidatePath('/expensed');
    }
    return txResult;
  } catch (error) {
    console.error('Error auto-logging Stripe fee expense:', error);
    return { recorded: false };
  }
}

/**
 * Atomically & idempotently records a completed Stripe Checkout payment:
 * 1. Acquires immutable Firestore lock (`stripePaymentLocks/{paymentIntentId}`) inside `runTransaction`
 *    so simultaneous Webhook + Customer Return Redirect can NEVER double-record a payment.
 * 2. Atomically allocates `TID####` from `counters/transactions`, creates the Transaction,
 *    updates the Invoice, updates the linked Job Sheet, and syncs any sibling Invoices in ONE transaction.
 * 3. Atomically logs the exact Stripe processing fee into Expensed (0% VAT) under `stripeFeeLocks/{paymentIntentId}`.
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

  const effectiveLockKey = (stripePaymentIntentId || stripeSessionId || '').trim();
  if (!effectiveLockKey) {
    return { success: false, message: 'Missing Stripe payment reference for idempotency.' };
  }

  const invoiceRef = doc(db, 'invoices', invoiceDocId);
  const initialInvSnap = await getDoc(invoiceRef);

  if (!initialInvSnap.exists()) {
    return { success: false, message: 'Invoice not found.' };
  }

  const initialInvData = initialInvSnap.data() as Record<string, any>;

  // Load company profile & server-only Stripe credentials from process.env (never Firestore)
  let resolvedPaymentMethod: PaymentMethod = paymentMethodLabel || 'Stripe PT';
  let companyNameForDesc = '';
  let companyStripeSecret = '';
  if (initialInvData.companyProfileId) {
    try {
      const profSnap = await getDoc(doc(db, 'companyProfiles', initialInvData.companyProfileId));
      if (profSnap.exists()) {
        const prof = profSnap.data() as CompanyProfile;
        companyNameForDesc = prof.name || '';
        companyStripeSecret = getCompanyStripeCredentials(prof).secretKey;
        resolvedPaymentMethod = resolveStripePaymentMethod(prof);
      }
    } catch (err) {
      console.error('Could not load company profile for online payment method:', err);
    }
  }

  // Fetch exact Stripe processing fee BEFORE opening the Firestore transaction
  let feeGbp = typeof input.stripeFeeGbp === 'number' ? input.stripeFeeGbp : 0;
  let netGbp = typeof input.stripeNetGbp === 'number' ? input.stripeNetGbp : null;
  let feeDescription = input.stripeFeeDescription || null;

  if (feeGbp <= 0 && companyStripeSecret && stripePaymentIntentId) {
    const feeInfo = await fetchStripeFeeDetails(companyStripeSecret, stripePaymentIntentId);
    if (feeInfo && feeInfo.feeGbp > 0) {
      feeGbp = feeInfo.feeGbp;
      netGbp = feeInfo.netGbp;
      feeDescription = feeInfo.feeDescription;
    }
  }

  // Pre-resolve linked Job Sheet & sibling Invoices outside runTransaction
  let jobSheetRef: ReturnType<typeof doc> | null = null;
  let resolvedJsDocId: string | null = initialInvData.jobSheetId || null;
  if (resolvedJsDocId) {
    const snap = await getDoc(doc(db, 'jobSheets', resolvedJsDocId));
    if (snap.exists()) {
      jobSheetRef = snap.ref;
    } else {
      resolvedJsDocId = null;
    }
  }
  if (!jobSheetRef && initialInvData.jobId) {
    const snap = await getDocs(
      query(collection(db, 'jobSheets'), where('jobId', '==', initialInvData.jobId), limit(1))
    );
    if (!snap.empty) {
      jobSheetRef = snap.docs[0].ref;
      resolvedJsDocId = snap.docs[0].id;
    }
  }

  const siblingInvoiceRefsMap = new Map<string, ReturnType<typeof doc>>();
  if (resolvedJsDocId) {
    const snap = await getDocs(
      query(collection(db, 'invoices'), where('jobSheetId', '==', resolvedJsDocId))
    );
    snap.docs.forEach((d) => {
      if (d.id !== invoiceDocId) siblingInvoiceRefsMap.set(d.id, d.ref);
    });
  }
  if (initialInvData.jobId) {
    const snap = await getDocs(
      query(collection(db, 'invoices'), where('jobId', '==', initialInvData.jobId))
    );
    snap.docs.forEach((d) => {
      if (d.id !== invoiceDocId) siblingInvoiceRefsMap.set(d.id, d.ref);
    });
  }
  const siblingInvoiceRefs = Array.from(siblingInvoiceRefsMap.values());

  // Pre-seed transactions counter if missing
  const txCounterRef = doc(db, 'counters', 'transactions');
  const txCounterPreCheck = await getDoc(txCounterRef);
  const seedTxMax = txCounterPreCheck.exists()
    ? 0
    : await scanMaxCounterValue('transactions', 'transactionId', /^TID/i);

  const lockRef = doc(db, 'stripePaymentLocks', toSafeLockId(effectiveLockKey));

  const feeSummaryNote =
    feeGbp > 0
      ? ` | Stripe Fee: £${feeGbp.toFixed(2)} (Net: £${(
          netGbp ?? Math.max(0, amountPaidGbp - feeGbp)
        ).toFixed(2)})`
      : '';

  // Single atomic Firestore transaction: Lock + Counter + POS Transaction + Invoice + Job Sheet + Sibling Invoices
  const commitResult = await runTransaction(db, async (tx) => {
    // 1. READ PHASE (all reads strictly before any write)
    const lockSnap = await tx.get(lockRef);
    const invSnap = await tx.get(invoiceRef);
    const counterSnap = await tx.get(txCounterRef);
    const jsSnap = jobSheetRef ? await tx.get(jobSheetRef) : null;
    const siblingInvSnaps = await Promise.all(siblingInvoiceRefs.map((ref) => tx.get(ref)));

    if (!invSnap.exists()) {
      return { status: 'not_found' as const };
    }

    const invData = invSnap.data() as Record<string, any>;
    const existingIntents: string[] = Array.isArray(invData.stripePaymentIntentIds)
      ? invData.stripePaymentIntentIds
      : [];

    if (
      lockSnap.exists() ||
      (stripePaymentIntentId && existingIntents.includes(stripePaymentIntentId))
    ) {
      return {
        status: 'already_recorded' as const,
        transactionId: (lockSnap.data()?.transactionId as string | undefined) || undefined,
        invoiceNumber: (invData.invoiceId as string) || '',
        companyProfileId: (invData.companyProfileId as string) || '',
      };
    }

    // 2. ALLOCATE TID#### ATOMICALLY
    let nextTxNum: number;
    if (!counterSnap.exists()) {
      nextTxNum = seedTxMax + 1;
      tx.set(txCounterRef, { count: nextTxNum });
    } else {
      nextTxNum = (Number(counterSnap.data().count) || 0) + 1;
      tx.update(txCounterRef, { count: nextTxNum });
    }
    const newTid = `TID${String(nextTxNum).padStart(4, '0')}`;

    // 3. COMPUTE UPDATED INVOICE & JOB SHEET TOTALS
    const totalAmount = Number(invData.totalAmount || 0);
    const previousPaid = Number(invData.paidAmount || 0);
    const newTotalPaid = Number((previousPaid + amountPaidGbp).toFixed(2));
    const paymentFields = computeInvoicePaymentFields(totalAmount, newTotalPaid, invData.status);

    const hasVat = Number(invData.vatAmount || 0) > 0;
    const netPortion = hasVat
      ? Number((amountPaidGbp / 1.2).toFixed(2))
      : Number(amountPaidGbp.toFixed(2));

    const newTxRef = doc(collection(db, 'transactions'));
    tx.set(newTxRef, {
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
      updatedAt: serverTimestamp(),
    });

    // 4. CREATE IMMUTABLE IDEMPOTENCY LOCK
    tx.set(lockRef, {
      paymentIntentId: effectiveLockKey,
      stripeSessionId: stripeSessionId || null,
      invoiceDocId,
      invoiceNumber: invData.invoiceId || '',
      transactionDocId: newTxRef.id,
      transactionId: newTid,
      amountPaidGbp: Number(amountPaidGbp.toFixed(2)),
      paymentMethod: resolvedPaymentMethod,
      createdAt: serverTimestamp(),
    });

    // 5. UPDATE PRIMARY INVOICE
    const updatedIntentIds = stripePaymentIntentId
      ? [...existingIntents, stripePaymentIntentId]
      : existingIntents;

    // 6. UPDATE LINKED JOB SHEET & SYNC INVOICE TOTALS ATOMICALLY
    if (jsSnap && jsSnap.exists() && jobSheetRef) {
      const jsData = jsSnap.data() as Omit<JobSheet, 'id'>;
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
          feeGbp > 0 ? ` — Stripe fee £${feeGbp.toFixed(2)}` : ''
        }. Status: ${jsPaymentStatus}.`,
      };

      tx.update(jobSheetRef, {
        paidAmount: jsNewPaid,
        dueAmount: jsNewDue,
        paymentStatus: jsPaymentStatus,
        tid: newTid,
        history: [...(jsData.history || []), historyEntry],
        updatedAt: serverTimestamp(),
      });

      const primaryInvFields = computeInvoicePaymentFields(totalAmount, jsNewPaid, invData.status);
      tx.update(invoiceRef, {
        paidAmount: primaryInvFields.paidAmount,
        dueAmount: primaryInvFields.dueAmount,
        status: primaryInvFields.status,
        stripePaymentIntentIds: updatedIntentIds,
      });

      for (const sibSnap of siblingInvSnaps) {
        if (!sibSnap.exists()) continue;
        const sibData = sibSnap.data();
        const sibTotal = Number(sibData.totalAmount || jsTotal);
        const sibFields = computeInvoicePaymentFields(sibTotal, jsNewPaid, sibData.status);
        tx.update(sibSnap.ref, {
          paidAmount: sibFields.paidAmount,
          dueAmount: sibFields.dueAmount,
          status: sibFields.status,
        });
      }
    } else {
      tx.update(invoiceRef, {
        paidAmount: paymentFields.paidAmount,
        dueAmount: paymentFields.dueAmount,
        status: paymentFields.status,
        stripePaymentIntentIds: updatedIntentIds,
      });
    }

    return {
      status: 'recorded' as const,
      transactionId: newTid,
      invoiceNumber: (invData.invoiceId as string) || '',
      companyProfileId: (invData.companyProfileId as string) || '',
    };
  });

  if (commitResult.status === 'not_found') {
    return { success: false, message: 'Invoice not found.' };
  }

  // Atomically log Stripe processing fee expense (idempotent via stripeFeeLocks)
  let feeExId: string | undefined;
  if (feeGbp > 0 && commitResult.companyProfileId && stripePaymentIntentId) {
    const feeRes = await ensureStripeFeeExpense({
      invoiceDocId,
      invoiceNumber: commitResult.invoiceNumber,
      companyProfileId: commitResult.companyProfileId,
      companyName: companyNameForDesc,
      stripePaymentIntentId,
      grossPaidGbp: amountPaidGbp,
      feeGbp,
      netGbp,
      feeDescription,
      transactionId: commitResult.transactionId,
    });
    feeExId = feeRes.exId;
  }

  if (commitResult.status === 'already_recorded') {
    return {
      success: true,
      alreadyRecorded: true,
      transactionId: commitResult.transactionId,
      feeExId,
      message: 'Payment already recorded.',
    };
  }

  revalidatePath('/invoice-generator');
  revalidatePath('/job-sheet');
  revalidatePath('/reporting');
  revalidatePath('/expensed');
  revalidatePath('/admin');
  revalidatePath('/dashboard');

  return {
    success: true,
    transactionId: commitResult.transactionId,
    feeExId,
    message: `Recorded £${amountPaidGbp.toFixed(2)} payment (${commitResult.transactionId}).`,
  };
}

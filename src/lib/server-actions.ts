










'use server';

import {
  addDoc,
  collection,
  serverTimestamp,
  Timestamp,
  getDocs,
  getDoc,
  limit,
  orderBy,
  query,
  updateDoc,
  doc,
  runTransaction,
  deleteDoc,
  where,
  writeBatch,
  QueryConstraint,
  getCountFromServer,
  getAggregateFromServer,
  sum
} from 'firebase/firestore';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { Transaction, PaymentMethod, JobSheet, PaymentStatus, Quotation } from '@/lib/types';
import { TransactionSchema } from '@/lib/types';
import { db } from '@/lib/firebase';
import { startOfDay, endOfDay, parseISO, isValid } from 'date-fns';
import { getLondonDateString } from '@/lib/london-time';
import { syncLinkedInvoicesFromJobSheet, computeInvoicePaymentFields } from './invoice-sync';
import { getDeletedIdsSince, recordDeletionTombstones } from './sync-meta';

const CreateTransactionSchema = TransactionSchema.omit({
  id: true,
  transactionId: true,
  createdAt: true,
});

const UpdateTransactionSchema = CreateTransactionSchema.omit({
    adminChecked: true,
    checkedBy: true,
});

async function scanMaxExistingTransactionNumber(): Promise<number> {
    let maxNum = 0;
    try {
        const snap = await getDocs(collection(db, 'transactions'));
        snap.docs.forEach((d) => {
            const tid = d.data().transactionId as string | undefined;
            if (tid) {
                const parsed = parseInt(tid.replace(/^TID/i, ''), 10);
                if (!isNaN(parsed) && parsed > maxNum) {
                    maxNum = parsed;
                }
            }
        });
    } catch (err) {
        console.error('Error scanning existing transactions for TID counter:', err);
    }
    return maxNum;
}

export async function getNextTransactionId(): Promise<string> {
    const counterRef = doc(db, 'counters', 'transactions');
    const preCheck = await getDoc(counterRef);
    const seedMax = preCheck.exists() ? 0 : await scanMaxExistingTransactionNumber();

    const nextNum = await runTransaction(db, async (tx) => {
        const counterSnap = await tx.get(counterRef);
        if (!counterSnap.exists()) {
            const initialCount = seedMax + 1;
            tx.set(counterRef, { count: initialCount });
            return initialCount;
        }
        const currentCount = Number(counterSnap.data().count) || 0;
        const incremented = currentCount + 1;
        tx.update(counterRef, { count: incremented });
        return incremented;
    });

    return `TID${String(nextNum).padStart(4, '0')}`;
}

async function updateJobSheetPaymentStatus(jobId: string, transactionIdToExclude: string | null = null) {
    const jobSheetQuery = query(collection(db, 'jobSheets'), where('jobId', '==', jobId), limit(1));
    const jobSheetSnapshot = await getDocs(jobSheetQuery);

    if (jobSheetSnapshot.empty) {
        console.warn(`Job sheet with JID ${jobId} not found. Cannot update payment status.`);
        return; 
    }
    
    const jobSheetRef = jobSheetSnapshot.docs[0].ref;
    const jobSheetData = jobSheetSnapshot.docs[0].data() as Omit<JobSheet, 'id'>;

    const transactionsQuery = query(collection(db, 'transactions'), where('jid', '==', jobId));
    const transactionsSnapshot = await getDocs(transactionsQuery);
    
    let totalPaid = 0;
    transactionsSnapshot.docs.forEach(doc => {
        if (doc.id !== transactionIdToExclude) {
            totalPaid += (doc.data().paidAmount || 0);
        }
    });

    const newDueAmount = parseFloat((jobSheetData.totalAmount - totalPaid).toFixed(2));
    
    let newPaymentStatus: PaymentStatus = 'Unpaid';
    if (newDueAmount <= 0) {
        newPaymentStatus = 'Paid';
    } else if (totalPaid > 0) {
        newPaymentStatus = 'Partially Paid';
    }

    await updateDoc(jobSheetRef, {
        paidAmount: totalPaid,
        dueAmount: newDueAmount,
        paymentStatus: newPaymentStatus,
        updatedAt: serverTimestamp(),
    });

    await syncLinkedInvoicesFromJobSheet(jobSheetSnapshot.docs[0].id, {
        ...jobSheetData,
        jobId,
        paidAmount: totalPaid,
        dueAmount: newDueAmount,
        paymentStatus: newPaymentStatus,
    });

    revalidatePath('/invoice-generator');
}


export async function addTransaction(
  data: z.input<typeof CreateTransactionSchema>
) {
  const validatedData = CreateTransactionSchema.safeParse(data);
  if (!validatedData.success) {
    return {
      success: false,
      message: 'Validation failed.',
      errors: validatedData.error.flatten().fieldErrors,
    };
  }

  try {
    const dateInput = validatedData.data.date;
    const dateObj = dateInput instanceof Date ? dateInput : new Date(dateInput);
    const paidAmount = Number(validatedData.data.paidAmount) || 0;

    // Pre-resolve counter seed & linked documents before entering atomic transaction
    const counterRef = doc(db, 'counters', 'transactions');
    const counterPreCheck = await getDoc(counterRef);
    const seedMax = counterPreCheck.exists() ? 0 : await scanMaxExistingTransactionNumber();

    let jobSheetRef: ReturnType<typeof doc> | null = null;
    const linkedInvoiceRefsMap = new Map<string, ReturnType<typeof doc>>();

    if (validatedData.data.jid) {
      const jsSnap = await getDocs(
        query(collection(db, 'jobSheets'), where('jobId', '==', validatedData.data.jid), limit(1))
      );
      if (!jsSnap.empty) {
        const jsDoc = jsSnap.docs[0];
        jobSheetRef = jsDoc.ref;
        const jsData = jsDoc.data();

        const [byDocId, byJobId, byInvNum] = await Promise.all([
          getDocs(query(collection(db, 'invoices'), where('jobSheetId', '==', jsDoc.id))),
          getDocs(query(collection(db, 'invoices'), where('jobId', '==', validatedData.data.jid))),
          jsData.invoiceNumber
            ? getDocs(query(collection(db, 'invoices'), where('invoiceId', '==', jsData.invoiceNumber)))
            : Promise.resolve(null),
        ]);

        byDocId.docs.forEach((d) => linkedInvoiceRefsMap.set(d.id, d.ref));
        byJobId.docs.forEach((d) => linkedInvoiceRefsMap.set(d.id, d.ref));
        byInvNum?.docs.forEach((d) => linkedInvoiceRefsMap.set(d.id, d.ref));
      }
    }

    if (validatedData.data.invoiceNumber) {
      const invByNum = await getDocs(
        query(collection(db, 'invoices'), where('invoiceId', '==', validatedData.data.invoiceNumber))
      );
      invByNum.docs.forEach((d) => linkedInvoiceRefsMap.set(d.id, d.ref));
    }

    const linkedInvoiceRefs = Array.from(linkedInvoiceRefsMap.values());
    const newTxRef = doc(collection(db, 'transactions'));

    // Atomic multi-document commit: counter + transaction + linked Job Sheet + linked Invoices
    const newTransactionId = await runTransaction(db, async (tx) => {
      // 1. READ PHASE (all reads before any write)
      const counterSnap = await tx.get(counterRef);
      const jsSnap = jobSheetRef ? await tx.get(jobSheetRef) : null;
      const invSnaps = await Promise.all(linkedInvoiceRefs.map((ref) => tx.get(ref)));

      // 2. COMPUTE NEXT TID
      let nextCount: number;
      if (!counterSnap.exists()) {
        nextCount = seedMax + 1;
        tx.set(counterRef, { count: nextCount });
      } else {
        nextCount = (Number(counterSnap.data().count) || 0) + 1;
        tx.update(counterRef, { count: nextCount });
      }
      const allocatedTid = `TID${String(nextCount).padStart(4, '0')}`;

      // 3. WRITE TRANSACTION
      const resolvedInvoiceNumber =
        validatedData.data.invoiceNumber ||
        (jsSnap?.exists()
          ? (jsSnap.data().invoiceNumber || jsSnap.data().irNumber || null)
          : null);

      tx.set(newTxRef, {
        ...validatedData.data,
        invoiceNumber: resolvedInvoiceNumber,
        transactionId: allocatedTid,
        date: Timestamp.fromDate(dateObj),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        adminChecked: false,
        checkedBy: null,
        jid: validatedData.data.jid || null,
      });

      // 4. ATOMICALLY UPDATE LINKED JOB SHEET & INVOICES
      if (jsSnap && jsSnap.exists() && jobSheetRef) {
        const jsData = jsSnap.data() as Omit<JobSheet, 'id'>;
        const jsTotal = Number(jsData.totalAmount) || 0;
        const jsNewPaid = Number(((Number(jsData.paidAmount) || 0) + paidAmount).toFixed(2));
        const jsNewDue = Math.max(0, Number((jsTotal - jsNewPaid).toFixed(2)));

        let jsPaymentStatus: PaymentStatus = 'Unpaid';
        if (jsNewDue <= 0 && (jsTotal > 0 || jsNewPaid > 0)) {
          jsPaymentStatus = 'Paid';
        } else if (jsNewPaid > 0) {
          jsPaymentStatus = 'Partially Paid';
        }

        tx.update(jobSheetRef, {
          paidAmount: jsNewPaid,
          dueAmount: jsNewDue,
          paymentStatus: jsPaymentStatus,
          updatedAt: serverTimestamp(),
        });

        for (const invSnap of invSnaps) {
          if (!invSnap.exists()) continue;
          const invData = invSnap.data();
          const invTotal = Number(invData.totalAmount) || jsTotal;
          const computed = computeInvoicePaymentFields(invTotal, jsNewPaid, invData.status);
          tx.update(invSnap.ref, {
            paidAmount: computed.paidAmount,
            dueAmount: computed.dueAmount,
            status: computed.status,
          });
        }
      } else if (invSnaps.length > 0) {
        // Standalone invoice payment (no linked Job Sheet)
        for (const invSnap of invSnaps) {
          if (!invSnap.exists()) continue;
          const invData = invSnap.data();
          const invTotal = Number(invData.totalAmount) || 0;
          const invNewPaid = Number(((Number(invData.paidAmount) || 0) + paidAmount).toFixed(2));
          const computed = computeInvoicePaymentFields(invTotal, invNewPaid, invData.status);
          tx.update(invSnap.ref, {
            paidAmount: computed.paidAmount,
            dueAmount: computed.dueAmount,
            status: computed.status,
          });
        }
      }

      return allocatedTid;
    });

    const newDocSnap = await getDoc(newTxRef);
    const newDocData = newDocSnap.data();

    let newTransaction: Transaction | null = null;
    if (newDocData) {
      newTransaction = {
        ...(newDocData as Omit<Transaction, 'id' | 'date' | 'createdAt'>),
        id: newTxRef.id,
        transactionId: newTransactionId,
        date: (newDocData.date as Timestamp)?.toDate ? (newDocData.date as Timestamp).toDate() : new Date(newDocData.date),
        createdAt: (newDocData.createdAt as Timestamp)?.toDate ? (newDocData.createdAt as Timestamp).toDate() : new Date(), 
      };
    }

    revalidatePath(`/non-invoicing`);
    revalidatePath('/dashboard');
    revalidatePath('/reporting');
    revalidatePath('/admin');
    revalidatePath('/job-sheet');
    revalidatePath('/invoice-generator');

    return { 
      success: true, 
      message: 'Transaction added successfully.',
      transaction: newTransaction
    };
  } catch (error) {
    console.error('Error adding transaction:', error);
    const errorMessage =
      error instanceof Error ? error.message : 'An unexpected error occurred.';
    return { success: false, message: errorMessage };
  }
}

export async function updateTransaction(
  id: string,
  data: z.input<typeof UpdateTransactionSchema>
) {
  const validatedData = UpdateTransactionSchema.safeParse(data);
  if (!validatedData.success) {
    return {
      success: false,
      message: 'Validation failed.',
      errors: validatedData.error.flatten().fieldErrors,
    };
  }
  
  try {
    const transactionRef = doc(db, 'transactions', id);
    const originalTransactionSnap = await getDoc(transactionRef);
    const originalTransaction = originalTransactionSnap.data() as Transaction;
    
    await updateDoc(transactionRef, {
        ...validatedData.data,
        date: Timestamp.fromDate(validatedData.data.date as Date),
        jid: validatedData.data.jid || null,
        updatedAt: serverTimestamp(),
    });
    
    if (originalTransaction.jid && originalTransaction.jid !== data.jid) {
        await updateJobSheetPaymentStatus(originalTransaction.jid, id);
    }
    if (data.jid) {
        await updateJobSheetPaymentStatus(data.jid);
    }

    const updatedDocSnap = await getDoc(transactionRef);
    const updatedData = updatedDocSnap.data();

    let transaction: Transaction | null = null;
    if (updatedData) {
        transaction = {
            ...(updatedData as Omit<Transaction, 'id' | 'date' | 'createdAt'>),
            id: updatedDocSnap.id,
            date: (updatedData.date as Timestamp).toDate(),
            createdAt: (updatedData.createdAt as Timestamp)?.toDate() || new Date(), 
        };
    }

    revalidatePath('/non-invoicing');
    revalidatePath('/dashboard');
    revalidatePath('/reporting');
    revalidatePath('/admin');
    revalidatePath('/job-sheet');

    return { success: true, message: 'Transaction updated successfully.', transaction };
  } catch (error) {
    console.error('Error updating transaction:', error);
    const errorMessage =
      error instanceof Error ? error.message : 'An unexpected error occurred.';
    return { success: false, message: errorMessage };
  }
}

export async function getTransactions(
  type: 'invoicing' | 'non-invoicing',
  count: number = 20
): Promise<Transaction[]> {
  try {
    const q = query(
      collection(db, 'transactions'),
      where('type', '==', type),
      orderBy('createdAt', 'desc'),
      limit(count)
    );
    const querySnapshot = await getDocs(q);
    return querySnapshot.docs.map((doc) => {
      const data = doc.data();
      return {
        ...data,
        id: doc.id,
        date: (data.date as Timestamp).toDate(),
        createdAt: (data.createdAt as Timestamp)?.toDate(),
      } as Transaction;
    });
  } catch (e) {
    console.error(e);
    return [];
  }
}

export async function getDashboardStats() {
  try {
    const jobSheetsRef = collection(db, 'jobSheets');
    const quotationsRef = collection(db, 'quotations');

    const getJobCount = async (status: string) => {
      const q = query(jobSheetsRef, where('status', '==', status));
      const snap = await getCountFromServer(q);
      return snap.data().count;
    };

    const getQuotationCount = async (status: string) => {
      const q = query(quotationsRef, where('status', '==', status));
      const snap = await getCountFromServer(q);
      return snap.data().count;
    };

    const [
      productionCount,
      finishingCount,
      holdCount,
      studioCount,
      mghCount,
      cancelCount,
      readyPickupCount,
      parcelCompareCount,
      deliveredCount,
      osCount,
      sentCount,
      quotationHoldCount,
      wfrCount,
      approvedCount,
      declinedCount,
    ] = await Promise.all([
      getJobCount('Production'),
      getJobCount('Finishing'),
      getJobCount('Hold'),
      getJobCount('Studio'),
      getJobCount('MGH'),
      getJobCount('Cancel'),
      getJobCount('Ready Pickup'),
      getJobCount('Parcel Compare'),
      getJobCount('Delivered'),
      getJobCount('OS'),
      getQuotationCount('Sent'),
      getQuotationCount('Hold'),
      getQuotationCount('WFR'),
      getQuotationCount('Approved'),
      getQuotationCount('Declined'),
    ]);

    return {
      productionCount,
      finishingCount,
      holdCount,
      studioCount,
      mghCount,
      cancelCount,
      readyPickupCount,
      parcelCompareCount,
      deliveredCount,
      osCount,
      sentCount,
      quotationHoldCount,
      wfrCount,
      approvedCount,
      declinedCount,
    };
  } catch (e) {
    console.error('Error fetching dashboard stats:', e);
    return {
      productionCount: 0,
      finishingCount: 0,
      holdCount: 0,
      studioCount: 0,
      mghCount: 0,
      cancelCount: 0,
      readyPickupCount: 0,
      parcelCompareCount: 0,
      deliveredCount: 0,
      osCount: 0,
      sentCount: 0,
      quotationHoldCount: 0,
      wfrCount: 0,
      approvedCount: 0,
      declinedCount: 0,
    };
  }
}



export async function getPendingTransactions(): Promise<Transaction[]> {
  try {
    const q = query(
      collection(db, 'transactions'),
      where('adminChecked', '==', false),
      orderBy('createdAt', 'asc')
    );
    const querySnapshot = await getDocs(q);
    return querySnapshot.docs.map((doc) => {
      const data = doc.data();
      return {
        ...data,
        id: doc.id,
        date: (data.date as Timestamp).toDate(),
        createdAt: (data.createdAt as Timestamp)?.toDate(),
      } as Transaction;
    });
  } catch (e) {
    console.error(e);
    return [];
  }
}

export async function markTransactionAsChecked(id: string) {
  try {
    const transactionRef = doc(db, 'transactions', id);
    await updateDoc(transactionRef, {
      adminChecked: true,
      checkedBy: 'admin',
      updatedAt: serverTimestamp(),
    });
    revalidatePath('/admin');
    revalidatePath('/reporting');
    return { success: true, message: 'Transaction marked as checked.' };
  } catch (error) {
    console.error(error);
    return { success: false, message: 'Failed to update transaction.' };
  }
}

export async function getReportData({ searchTerm, startDate, endDate }: { searchTerm?: string, startDate?: string, endDate?: string }): Promise<Transaction[]> {
  try {
    const fetchLimit = startDate && endDate ? 300 : (searchTerm ? 100 : 50);
    let querySnapshot;
    try {
      const constraints: QueryConstraint[] = [orderBy('date', 'desc'), limit(fetchLimit)];
      if (startDate && endDate) {
          constraints.unshift(where('date', '>=', Timestamp.fromDate(new Date(startDate))), where('date', '<=', Timestamp.fromDate(new Date(endDate))));
      }
      const q = query(collection(db, 'transactions'), ...constraints);
      querySnapshot = await getDocs(q);
    } catch (err) {
      const fallbackQ = query(collection(db, 'transactions'), orderBy('date', 'desc'), limit(fetchLimit));
      querySnapshot = await getDocs(fallbackQ);
    }
    
    let transactions = querySnapshot.docs.map((doc) => {
      const data = doc.data();
      return {
        ...data,
        id: doc.id,
        date: (data.date as Timestamp).toDate(),
        createdAt: (data.createdAt as Timestamp)?.toDate(),
      } as Transaction;
    });
    
    if (searchTerm) {
        const lowercasedTerm = searchTerm.toLowerCase();
        
        const searchDate = parseISO(searchTerm);
        const isDateSearch = isValid(searchDate);

        transactions = transactions.filter(t => {
            if (isDateSearch) {
                const transactionDate = new Date(t.date);
                return transactionDate.toDateString() === searchDate.toDateString();
            }

            return (
                t.transactionId?.toLowerCase().includes(lowercasedTerm) ||
                t.jid?.toLowerCase().includes(lowercasedTerm) ||
                t.clientName?.toLowerCase().includes(lowercasedTerm)
            );
        });
    }
    
    // Augment with Job Sheet data
    const jids = transactions.map(tx => tx.jid).filter((jid): jid is string => !!jid);
    if (jids.length > 0) {
        const uniqueJids = [...new Set(jids)];
        // Firestore 'in' queries are limited to 30 items. We need to chunk.
        const jidChunks = [];
        for (let i = 0; i < uniqueJids.length; i += 30) {
            jidChunks.push(uniqueJids.slice(i, i + 30));
        }

        const jobSheetMap = new Map<string, JobSheet>();
        
        for (const chunk of jidChunks) {
            const jobSheetQuery = query(collection(db, 'jobSheets'), where('jobId', 'in', chunk));
            const jobSheetsSnapshot = await getDocs(jobSheetQuery);
            jobSheetsSnapshot.docs.forEach(doc => {
                const data = doc.data() as JobSheet;
                jobSheetMap.set(data.jobId, data);
            });
        }
        
        return transactions.map(tx => {
            if (tx.jid && jobSheetMap.has(tx.jid)) {
                const jobSheet = jobSheetMap.get(tx.jid)!;
                return {
                    ...tx,
                    invoiceNumber: tx.invoiceNumber || jobSheet.invoiceNumber || jobSheet.irNumber || '',
                };
            }
            return tx;
        });
    }


    return transactions;
  } catch (e) {
    console.error(e);
    return [];
  }
}

function mapTransactionDoc(docSnap: any): Transaction {
  const data = docSnap.data();
  return {
    ...data,
    id: docSnap.id,
    date: (data.date as Timestamp)?.toDate ? (data.date as Timestamp).toDate() : new Date(data.date),
    createdAt: (data.createdAt as Timestamp)?.toDate
      ? (data.createdAt as Timestamp).toDate()
      : data.createdAt
      ? new Date(data.createdAt)
      : undefined,
  } as Transaction;
}

export async function getAllTransactions(): Promise<Transaction[]> {
  try {
    const q = query(
      collection(db, 'transactions'),
      orderBy('createdAt', 'desc')
    );
    const querySnapshot = await getDocs(q);
    const allTransactions = querySnapshot.docs.map(mapTransactionDoc);

    // Only fetch linked jobSheets for invoicing transactions missing invoiceNumber (avoids ~2,000+ redundant reads)
    const missingInvJids = [
      ...new Set(
        allTransactions
          .filter((tx) => tx.type === 'invoicing' && tx.jid && !tx.invoiceNumber)
          .map((tx) => tx.jid as string)
      ),
    ];

    if (missingInvJids.length > 0) {
      const jobSheetMap = new Map<string, JobSheet>();
      for (let i = 0; i < missingInvJids.length; i += 30) {
        const chunk = missingInvJids.slice(i, i + 30);
        const jobSheetQuery = query(collection(db, 'jobSheets'), where('jobId', 'in', chunk));
        const jobSheetsSnapshot = await getDocs(jobSheetQuery);
        jobSheetsSnapshot.docs.forEach((docSnap) => {
          const data = docSnap.data() as JobSheet;
          if (data.jobId) jobSheetMap.set(data.jobId, data);
        });
      }

      return allTransactions.map((tx) => {
        if (tx.jid && !tx.invoiceNumber && jobSheetMap.has(tx.jid)) {
          const jobSheet = jobSheetMap.get(tx.jid)!;
          return {
            ...tx,
            invoiceNumber: jobSheet.invoiceNumber || jobSheet.irNumber || '',
          };
        }
        return tx;
      });
    }

    return allTransactions;
  } catch (e) {
    console.error('Error fetching all transactions: ', e);
    return [];
  }
}

export async function syncTransactionsDelta(sinceMs?: number): Promise<{
  mode: 'full' | 'delta';
  items: Transaction[];
  deletedIds: string[];
  serverTimeMs: number;
}> {
  const serverTimeMs = Date.now();

  if (!sinceMs || sinceMs <= 0) {
    const items = await getAllTransactions();
    return { mode: 'full', items, deletedIds: [], serverTimeMs };
  }

  try {
    const overlapTs = Timestamp.fromMillis(Math.max(0, sinceMs - 60 * 1000));
    const [createdSnap, updatedSnap, deletedIds] = await Promise.all([
      getDocs(query(collection(db, 'transactions'), where('createdAt', '>=', overlapTs))),
      getDocs(query(collection(db, 'transactions'), where('updatedAt', '>=', overlapTs))),
      getDeletedIdsSince('transactions', sinceMs),
    ]);

    const byId = new Map<string, Transaction>();
    createdSnap.docs.forEach((d) => byId.set(d.id, mapTransactionDoc(d)));
    updatedSnap.docs.forEach((d) => byId.set(d.id, mapTransactionDoc(d)));

    let items = Array.from(byId.values());

    // Enrich missing invoiceNumber only on this tiny delta batch
    const missingJids = [
      ...new Set(items.filter((t) => t.jid && !t.invoiceNumber).map((t) => t.jid as string)),
    ];
    if (missingJids.length > 0 && missingJids.length <= 30) {
      const jsSnap = await getDocs(
        query(collection(db, 'jobSheets'), where('jobId', 'in', missingJids))
      );
      const jsMap = new Map<string, JobSheet>();
      jsSnap.docs.forEach((d) => {
        const data = d.data() as JobSheet;
        if (data.jobId) jsMap.set(data.jobId, data);
      });
      items = items.map((t) => {
        if (t.jid && !t.invoiceNumber && jsMap.has(t.jid)) {
          const js = jsMap.get(t.jid)!;
          return { ...t, invoiceNumber: js.invoiceNumber || js.irNumber || '' };
        }
        return t;
      });
    }

    return { mode: 'delta', items, deletedIds, serverTimeMs };
  } catch (err) {
    console.error('Error in syncTransactionsDelta, falling back to full:', err);
    const items = await getAllTransactions();
    return { mode: 'full', items, deletedIds: [], serverTimeMs };
  }
}

export async function searchTransactions(
  searchTerm?: string,
  paymentMethod?: PaymentMethod,
  returnAllOnEmpty: boolean = true
): Promise<Transaction[]> {
  try {
    const trimmedTerm = (searchTerm || '').trim();
    const isIdSearch = trimmedTerm.length > 0 && /^(tid|jid)/i.test(trimmedTerm);

    let querySnapshot;
    if (isIdSearch) {
      const upperTerm = trimmedTerm.toUpperCase();
      const isJid = upperTerm.startsWith('JID');
      const targetField = isJid ? 'jid' : 'transactionId';
      try {
        const q = query(
          collection(db, 'transactions'),
          where(targetField, '>=', upperTerm),
          where(targetField, '<=', upperTerm + '\uf8ff')
        );
        querySnapshot = await getDocs(q);
      } catch (err) {
        const q = query(collection(db, 'transactions'), orderBy('createdAt', 'desc'));
        querySnapshot = await getDocs(q);
      }
    } else {
      const q = query(collection(db, 'transactions'), orderBy('createdAt', 'desc'));
      querySnapshot = await getDocs(q);
    }

    let allTransactions = querySnapshot.docs.map((doc) => {
      const data = doc.data();
      return {
        ...data,
        id: doc.id,
        date: (data.date as Timestamp).toDate(),
        createdAt: (data.createdAt as Timestamp)?.toDate(),
      } as Transaction;
    });

    let filteredTransactions = allTransactions;

    if (paymentMethod) {
      filteredTransactions = filteredTransactions.filter(
        (t) => t.paymentMethod === paymentMethod
      );
    }

    if (searchTerm) {
      const lowercasedTerm = searchTerm.toLowerCase();
      filteredTransactions = filteredTransactions.filter((t) => {
        const tidMatch = t.transactionId?.toLowerCase().includes(lowercasedTerm);
        const clientMatch = t.clientName?.toLowerCase().includes(lowercasedTerm);
        const jobMatch = t.jobDescription?.toLowerCase().includes(lowercasedTerm);
        const jidMatch = t.jid?.toLowerCase().includes(lowercasedTerm);
        return tidMatch || clientMatch || jobMatch || jidMatch;
      });
    }
    
    const jids = filteredTransactions.map(tx => tx.jid).filter((jid): jid is string => !!jid);
    if (jids.length > 0) {
        const uniqueJids = [...new Set(jids)];
        const jidChunks = [];
        for (let i = 0; i < uniqueJids.length; i += 30) {
            jidChunks.push(uniqueJids.slice(i, i + 30));
        }

        const jobSheetMap = new Map<string, JobSheet>();
        
        for (const chunk of jidChunks) {
            const jobSheetQuery = query(collection(db, 'jobSheets'), where('jobId', 'in', chunk));
            const jobSheetsSnapshot = await getDocs(jobSheetQuery);
            jobSheetsSnapshot.docs.forEach(doc => {
                const data = doc.data() as JobSheet;
                if (data.jobId) jobSheetMap.set(data.jobId, data);
            });
        }
        
        return filteredTransactions.map(tx => {
            if (tx.jid && jobSheetMap.has(tx.jid)) {
                const jobSheet = jobSheetMap.get(tx.jid)!;
                return {
                    ...tx,
                    invoiceNumber: tx.invoiceNumber || jobSheet.irNumber || '',
                };
            }
            return tx;
        });
    }

    return filteredTransactions;
  } catch (e) {
    console.error('Error searching transactions: ', e);
    return [];
  }
}


async function recalculateStandaloneInvoicePayment(
    invoiceNumber: string,
    transactionIdToExclude: string | null = null
) {
    if (!invoiceNumber) return;
    try {
        const invSnap = await getDocs(
            query(collection(db, 'invoices'), where('invoiceId', '==', invoiceNumber), limit(1))
        );
        if (invSnap.empty) return;

        const invDoc = invSnap.docs[0];
        const invData = invDoc.data();

        const txSnap = await getDocs(
            query(collection(db, 'transactions'), where('invoiceNumber', '==', invoiceNumber))
        );
        let totalPaid = 0;
        txSnap.forEach((d) => {
            if (d.id !== transactionIdToExclude) {
                totalPaid += Number(d.data().paidAmount) || 0;
            }
        });

        const totalAmount = Number(invData.totalAmount) || 0;
        const computed = computeInvoicePaymentFields(totalAmount, totalPaid, invData.status);

        await updateDoc(doc(db, 'invoices', invDoc.id), {
            paidAmount: computed.paidAmount,
            dueAmount: computed.dueAmount,
            status: computed.status,
        });
        revalidatePath('/invoice-generator');
    } catch (err) {
        console.error(`Failed to recalculate standalone invoice ${invoiceNumber}:`, err);
    }
}

export async function deleteTransaction(id: string) {
    if (!id) {
        return { success: false, message: 'ID is required.' };
    }
    try {
        const transactionRef = doc(db, 'transactions', id);
        const transactionSnap = await getDoc(transactionRef);
        if (!transactionSnap.exists()) {
             return { success: false, message: 'Transaction not found.' };
        }
        const transactionData = transactionSnap.data() as Transaction;
        
        await deleteDoc(transactionRef);
        await recordDeletionTombstones('transactions', [id]);
        
        if (transactionData.jid) {
            await updateJobSheetPaymentStatus(transactionData.jid, id);
        } else if (transactionData.invoiceNumber) {
            await recalculateStandaloneInvoicePayment(transactionData.invoiceNumber, id);
        }

        revalidatePath('/admin');
        revalidatePath('/reporting');
        revalidatePath('/dashboard');
        revalidatePath('/non-invoicing');
        revalidatePath('/invoice-generator');
        return { success: true, message: 'Transaction deleted successfully.' };
    } catch (error) {
        console.error('Error deleting transaction:', error);
        const errorMessage =
            error instanceof Error ? error.message : 'An unexpected error occurred.';
        return { success: false, message: errorMessage };
    }
}


export async function bulkDeleteTransactions(ids: string[]) {
    if (!ids || ids.length === 0) {
        return { success: false, message: 'No transaction IDs provided.' };
    }
    try {
        const batch = writeBatch(db);
        const jidsToUpdate = new Set<string>();
        const standaloneInvoicesToUpdate = new Set<string>();

        for (const id of ids) {
            const docRef = doc(db, 'transactions', id);
            const docSnap = await getDoc(docRef);
            if (docSnap.exists()) {
                const data = docSnap.data() as Transaction;
                if (data.jid) {
                    jidsToUpdate.add(data.jid);
                } else if (data.invoiceNumber) {
                    standaloneInvoicesToUpdate.add(data.invoiceNumber);
                }
                batch.delete(docRef);
            }
        }
        await batch.commit();
        await recordDeletionTombstones('transactions', ids);

        for (const jid of jidsToUpdate) {
            await updateJobSheetPaymentStatus(jid);
        }
        for (const invNum of standaloneInvoicesToUpdate) {
            await recalculateStandaloneInvoicePayment(invNum);
        }

        revalidatePath('/admin');
        revalidatePath('/reporting');
        revalidatePath('/dashboard');
        revalidatePath('/non-invoicing');
        revalidatePath('/invoice-generator');

        return { success: true, message: `${ids.length} transaction(s) deleted successfully.` };
    } catch (error) {
        console.error('Error bulk deleting transactions:', error);
        return { success: false, message: 'An error occurred during bulk deletion.' };
    }
}

export async function bulkMarkAsChecked(ids: string[]) {
    if (!ids || ids.length === 0) {
        return { success: false, message: 'No transaction IDs provided.' };
    }
    try {
        const batch = writeBatch(db);
        ids.forEach(id => {
            const docRef = doc(db, 'transactions', id);
            batch.update(docRef, {
                adminChecked: true,
                checkedBy: 'admin (bulk)',
                updatedAt: serverTimestamp(),
            });
        });
        await batch.commit();

        revalidatePath('/admin');
        revalidatePath('/reporting');

        return { success: true, message: `${ids.length} transaction(s) marked as checked.` };
    } catch (error) {
        console.error('Error bulk marking transactions:', error);
        return { success: false, message: 'An error occurred during bulk update.' };
    }
}

export async function getTillStats() {
    try {
        const now = new Date();
        const y = now.getFullYear();
        const m = now.getMonth();
        const d = now.getDate();

        const start = startOfDay(now);
        const end = endOfDay(now);

        // Broad query range (+/- 24h) converted to Firestore Timestamp
        const queryStart = Timestamp.fromDate(new Date(start.getTime() - 24 * 3600 * 1000));
        const queryEnd = Timestamp.fromDate(new Date(end.getTime() + 24 * 3600 * 1000));

        const tillQuery = query(
            collection(db, 'transactions'),
            where('date', '>=', queryStart),
            where('date', '<=', queryEnd)
        );

        const snap = await getDocs(tillQuery);
        let dailySales = 0;
        let cashTotal = 0;
        let cardTotal = 0;
        let bankTotal = 0;

        const todayLondonStr = getLondonDateString(now);

        snap.docs.forEach((docSnap) => {
            const data = docSnap.data();
            if (data.type !== 'non-invoicing') return;

            const tDate = (data.date as Timestamp)?.toDate 
                ? (data.date as Timestamp).toDate() 
                : (data.date ? new Date(data.date) : new Date());

            const sameDayLondon = getLondonDateString(tDate) === todayLondonStr;

            const isToday = 
                tDate.getFullYear() === y && 
                tDate.getMonth() === m && 
                tDate.getDate() === d;

            const isTodayUTC = 
                tDate.getUTCFullYear() === now.getUTCFullYear() && 
                tDate.getUTCMonth() === now.getUTCMonth() && 
                tDate.getUTCDate() === now.getUTCDate();

            if (sameDayLondon || isToday || isTodayUTC) {
                const amount = Number(data.paidAmount) || Number(data.totalAmount) || 0;
                dailySales += amount;
                if (data.paymentMethod === 'Cash') {
                    cashTotal += amount;
                } else if (['Card Payment', 'Card Payment - AI', 'Stripe PT', 'Stripe TA', 'Stripe ST'].includes(data.paymentMethod)) {
                    cardTotal += amount;
                } else if (['Bank Transfer', 'ST Bank Transfer', 'AIR Bank Transfer'].includes(data.paymentMethod)) {
                    bankTotal += amount;
                }
            }
        });

        return {
            success: true,
            dailySales,
            cashTotal,
            cardTotal,
            bankTotal,
        };
    } catch (e) {
        console.error("Error fetching till stats: ", e);
        return {
            success: false,
            dailySales: 0,
            cashTotal: 0,
            cardTotal: 0,
            bankTotal: 0,
        };
    }
}

export type TodaySalesSummary = {
    success: boolean;
    londonDateStr: string;
    totalSales: number;
    totalCount: number;
    cardTotal: number;
    cardCount: number;
    bankTotal: number;
    bankCount: number;
    onlinePayTotal: number;
    onlinePayCount: number;
    cashTotal: number;
    cashCount: number;
};

/**
 * Fetches today's sales summary across ALL payment methods (Till + Invoicing + Stripe),
 * strictly scoped to today's London calendar date so figures automatically reset daily at 00:00 UK time.
 */
export async function getTodaySalesSummary(): Promise<TodaySalesSummary> {
    const now = new Date();
    const todayLondonStr = getLondonDateString(now);

    try {
        const start = startOfDay(now);
        const end = endOfDay(now);

        // Tight +/- 24h timestamp window so Firestore only reads today's docs (very low reads)
        const queryStart = Timestamp.fromDate(new Date(start.getTime() - 24 * 3600 * 1000));
        const queryEnd = Timestamp.fromDate(new Date(end.getTime() + 24 * 3600 * 1000));

        const snap = await getDocs(
            query(
                collection(db, 'transactions'),
                where('date', '>=', queryStart),
                where('date', '<=', queryEnd)
            )
        );

        let totalSales = 0;
        let totalCount = 0;
        let cardTotal = 0;
        let cardCount = 0;
        let bankTotal = 0;
        let bankCount = 0;
        let onlinePayTotal = 0;
        let onlinePayCount = 0;
        let cashTotal = 0;
        let cashCount = 0;

        snap.docs.forEach((docSnap) => {
            const data = docSnap.data();
            const tDate = (data.date as Timestamp)?.toDate
                ? (data.date as Timestamp).toDate()
                : data.date
                ? new Date(data.date)
                : new Date();

            // Strictly match today's London date so totals reset cleanly at 00:00 London time
            if (getLondonDateString(tDate) !== todayLondonStr) return;

            const amount = Number(data.paidAmount) || Number(data.totalAmount) || 0;
            const method = String(data.paymentMethod || '');

            totalSales += amount;
            totalCount += 1;

            if (method === 'Cash') {
                cashTotal += amount;
                cashCount += 1;
            } else if (method === 'Card Payment' || method === 'Card Payment - AI') {
                cardTotal += amount;
                cardCount += 1;
            } else if (
                method === 'Bank Transfer' ||
                method === 'ST Bank Transfer' ||
                method === 'AIR Bank Transfer'
            ) {
                bankTotal += amount;
                bankCount += 1;
            } else if (
                method === 'Stripe PT' ||
                method === 'Stripe TA' ||
                method === 'Stripe ST'
            ) {
                onlinePayTotal += amount;
                onlinePayCount += 1;
            }
        });

        return {
            success: true,
            londonDateStr: todayLondonStr,
            totalSales: Number(totalSales.toFixed(2)),
            totalCount,
            cardTotal: Number(cardTotal.toFixed(2)),
            cardCount,
            bankTotal: Number(bankTotal.toFixed(2)),
            bankCount,
            onlinePayTotal: Number(onlinePayTotal.toFixed(2)),
            onlinePayCount,
            cashTotal: Number(cashTotal.toFixed(2)),
            cashCount,
        };
    } catch (e) {
        console.error('Error fetching today sales summary:', e);
        return {
            success: false,
            londonDateStr: todayLondonStr,
            totalSales: 0,
            totalCount: 0,
            cardTotal: 0,
            cardCount: 0,
            bankTotal: 0,
            bankCount: 0,
            onlinePayTotal: 0,
            onlinePayCount: 0,
            cashTotal: 0,
            cashCount: 0,
        };
    }
}

export async function getTillTransactionsByDate(
    targetDate: Date | string
): Promise<Transaction[]> {
    try {
        const dateObj = typeof targetDate === 'string' ? new Date(targetDate) : targetDate;
        const y = dateObj.getFullYear();
        const m = dateObj.getMonth();
        const d = dateObj.getDate();

        const localStart = new Date(y, m, d, 0, 0, 0, 0);
        const localEnd = new Date(y, m, d, 23, 59, 59, 999);

        // Broad query range (+/- 24h) converted to Firestore Timestamp
        const queryStart = Timestamp.fromDate(new Date(localStart.getTime() - 24 * 3600 * 1000));
        const queryEnd = Timestamp.fromDate(new Date(localEnd.getTime() + 24 * 3600 * 1000));

        const tillQuery = query(
            collection(db, 'transactions'),
            where('date', '>=', queryStart),
            where('date', '<=', queryEnd)
        );

        const querySnapshot = await getDocs(tillQuery);
        const list: Transaction[] = [];
        const targetLondonStr = getLondonDateString(dateObj);

        querySnapshot.docs.forEach((docSnap) => {
            const data = docSnap.data();
            if (data.type !== 'non-invoicing') return;

            const tDate = (data.date as Timestamp)?.toDate 
                ? (data.date as Timestamp).toDate() 
                : (data.date ? new Date(data.date) : new Date());

            const sameDayLondon = getLondonDateString(tDate) === targetLondonStr;

            const sameDayLocal = 
                tDate.getFullYear() === y && 
                tDate.getMonth() === m && 
                tDate.getDate() === d;

            const sameDayUTC = 
                tDate.getUTCFullYear() === dateObj.getUTCFullYear() && 
                tDate.getUTCMonth() === dateObj.getUTCMonth() && 
                tDate.getUTCDate() === dateObj.getUTCDate();

            if (sameDayLondon || sameDayLocal || sameDayUTC) {
                list.push({
                    ...data,
                    id: docSnap.id,
                    type: 'non-invoicing',
                    transactionId: data.transactionId || null,
                    date: tDate,
                    createdAt: (data.createdAt as Timestamp)?.toDate ? (data.createdAt as Timestamp).toDate() : new Date(),
                } as Transaction);
            }
        });

        // Sort descending by date / time
        list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        return list;
    } catch (e) {
        console.error('Error fetching till transactions by date:', e);
        return [];
    }
}
    

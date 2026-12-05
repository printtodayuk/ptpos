import { NextRequest, NextResponse } from 'next/server';
import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import Stripe from 'stripe';
import { db } from '@/lib/firebase';
import { recordOnlineInvoicePayment } from '@/lib/stripe-reconciliation';
import { getCompanyStripeCredentials } from '@/lib/stripe-config';
import type { CompanyProfile, Invoice } from '@/lib/types';

export const runtime = 'nodejs';

function sanitizeCompanyProfile(id: string, data: Record<string, any>): CompanyProfile {
  const creds = getCompanyStripeCredentials(data as Partial<CompanyProfile>);
  return {
    id,
    name: data.name || '',
    invoicePrefix: data.invoicePrefix || '',
    logoUrl: data.logoUrl || '',
    address: data.address || '',
    phone: data.phone || '',
    vatNumber: data.vatNumber || '',
    crn: data.crn || '',
    email: data.email || '',
    website: data.website || '',
    accentColor: data.accentColor || '#C8102E',
    bankPayeeName: data.bankPayeeName || '',
    bankAccountNumber: data.bankAccountNumber || '',
    bankSortCode: data.bankSortCode || '',
    bankSwiftCode: data.bankSwiftCode || '',
    bankIban: data.bankIban || '',
    bankDetails: data.bankDetails || '',
    defaultNotes: data.defaultNotes || '',
    footerText: data.footerText || '',
    onlinePaymentsEnabled: Boolean(data.onlinePaymentsEnabled && creds.secretKey),
    stripeMode: data.stripeMode || 'live',
    stripeEnvSlot: creds.slot,
    // Strictly NEVER return stripeSecretKey or stripeWebhookSecret to public clients
    stripePublishableKey: '',
    stripeSecretKey: '',
    stripeWebhookSecret: '',
    stripeConfigured: Boolean(creds.secretKey),
    stripeWebhookConfigured: Boolean(creds.webhookSecret),
    onlinePaymentMethodLabel: data.onlinePaymentMethodLabel || 'Card Payment',
  };
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    if (!token || token.length < 8) {
      return NextResponse.json({ success: false, message: 'Invalid payment link.' }, { status: 400 });
    }

    const invSnap = await getDocs(
      query(collection(db, 'invoices'), where('paymentToken', '==', token), limit(1))
    );

    if (invSnap.empty) {
      return NextResponse.json({ success: false, message: 'Invoice not found.' }, { status: 404 });
    }

    const invDoc = invSnap.docs[0];
    let invData = invDoc.data() as Record<string, any>;

    let rawCompanyData: Record<string, any> | null = null;
    if (invData.companyProfileId) {
      const profSnap = await getDoc(doc(db, 'companyProfiles', invData.companyProfileId));
      if (profSnap.exists()) {
        rawCompanyData = profSnap.data();
      }
    }

    // If redirected back from Stripe Checkout (?session_id=...), verify and reconcile idempotently
    const sessionId = req.nextUrl.searchParams.get('session_id');
    let newlyRecordedTxId: string | null = null;
    const stripeCreds = rawCompanyData
      ? getCompanyStripeCredentials(rawCompanyData as Partial<CompanyProfile>)
      : null;

    if (sessionId && stripeCreds?.secretKey) {
      try {
        const stripe = new Stripe(stripeCreds.secretKey);
        const session = await stripe.checkout.sessions.retrieve(sessionId);
        if (
          session.payment_status === 'paid' &&
          session.metadata?.invoiceDocId === invDoc.id
        ) {
          const amountPaidGbp = Number(((session.amount_total || 0) / 100).toFixed(2));
          const paymentIntentId =
            typeof session.payment_intent === 'string'
              ? session.payment_intent
              : session.payment_intent?.id || session.id;

          const rec = await recordOnlineInvoicePayment({
            invoiceDocId: invDoc.id,
            amountPaidGbp,
            stripePaymentIntentId: paymentIntentId,
            stripeSessionId: session.id,
            payerEmail: session.customer_details?.email || invData.clientEmail || null,
          });
          if (rec.transactionId) {
            newlyRecordedTxId = rec.transactionId;
          }

          // Re-read fresh invoice after reconciliation
          const refreshed = await getDoc(doc(db, 'invoices', invDoc.id));
          if (refreshed.exists()) {
            invData = refreshed.data();
          }
        }
      } catch (verifyErr) {
        console.error('Stripe session verification on return failed:', verifyErr);
      }
    }

    const invoice: Invoice = {
      ...(invData as Omit<Invoice, 'id' | 'date' | 'dueDate'>),
      id: invDoc.id,
      date: invData.date?.toDate ? invData.date.toDate().toISOString() : invData.date,
      dueDate: invData.dueDate?.toDate ? invData.dueDate.toDate().toISOString() : invData.dueDate,
      createdAt: invData.createdAt?.toDate ? invData.createdAt.toDate().toISOString() : null,
    };

    const companyProfile = rawCompanyData
      ? sanitizeCompanyProfile(invData.companyProfileId, rawCompanyData)
      : null;

    return NextResponse.json({
      success: true,
      invoice,
      companyProfile,
      transactionId: newlyRecordedTxId,
    });
  } catch (error) {
    console.error('Public invoice fetch error:', error);
    return NextResponse.json(
      { success: false, message: 'Could not load invoice.' },
      { status: 500 }
    );
  }
}

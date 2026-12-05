import { NextRequest, NextResponse } from 'next/server';
import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import Stripe from 'stripe';
import { db } from '@/lib/firebase';
import { getCompanyStripeCredentials } from '@/lib/stripe-config';
import type { CompanyProfile } from '@/lib/types';

export const runtime = 'nodejs';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    if (!token || token.length < 8) {
      return NextResponse.json({ success: false, message: 'Invalid payment token.' }, { status: 400 });
    }

    const invSnap = await getDocs(
      query(collection(db, 'invoices'), where('paymentToken', '==', token), limit(1))
    );

    if (invSnap.empty) {
      return NextResponse.json({ success: false, message: 'Invoice not found.' }, { status: 404 });
    }

    const invDoc = invSnap.docs[0];
    const invData = invDoc.data();

    const totalAmount = Number(invData.totalAmount || 0);
    const paidAmount = Number(invData.paidAmount || 0);
    const dueAmount =
      typeof invData.dueAmount === 'number'
        ? Math.max(0, invData.dueAmount)
        : Math.max(0, Number((totalAmount - paidAmount).toFixed(2)));

    if (dueAmount <= 0 || invData.status === 'Paid') {
      return NextResponse.json(
        { success: false, message: 'This invoice has already been paid in full.' },
        { status: 400 }
      );
    }

    if (!invData.companyProfileId) {
      return NextResponse.json(
        { success: false, message: 'Invoice has no company profile configured.' },
        { status: 400 }
      );
    }

    const profileSnap = await getDoc(doc(db, 'companyProfiles', invData.companyProfileId));
    if (!profileSnap.exists()) {
      return NextResponse.json(
        { success: false, message: 'Company profile not found.' },
        { status: 404 }
      );
    }

    const company = profileSnap.data() as CompanyProfile;
    const stripeCreds = getCompanyStripeCredentials(company);
    if (!company.onlinePaymentsEnabled || !stripeCreds.secretKey) {
      return NextResponse.json(
        {
          success: false,
          message: `Online card/wallet payment is not enabled yet for ${company.name}. Please pay using the bank transfer details shown on the invoice.`,
        },
        { status: 400 }
      );
    }

    const stripe = new Stripe(stripeCreds.secretKey);
    const amountPence = Math.round(dueAmount * 100);
    if (amountPence < 30) {
      return NextResponse.json(
        { success: false, message: 'Minimum online payment amount is £0.30.' },
        { status: 400 }
      );
    }

    const baseUrl =
      (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/+$/, '') || req.nextUrl.origin;

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      currency: 'gbp',
      customer_email:
        invData.clientEmail && String(invData.clientEmail).includes('@')
          ? String(invData.clientEmail).trim()
          : undefined,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: 'gbp',
            unit_amount: amountPence,
            product_data: {
              name: `Invoice ${invData.invoiceId} — ${company.name}`,
              description: [
                invData.reference || invData.jobId ? `Ref: ${invData.reference || invData.jobId}` : '',
                invData.clientName ? `Client: ${invData.clientName}` : '',
              ]
                .filter(Boolean)
                .join(' • ') || undefined,
            },
          },
        },
      ],
      metadata: {
        invoiceDocId: invDoc.id,
        invoiceNumber: invData.invoiceId || '',
        companyProfileId: invData.companyProfileId,
        paymentToken: token,
        jobId: invData.jobId || '',
      },
      payment_intent_data: {
        metadata: {
          invoiceDocId: invDoc.id,
          invoiceNumber: invData.invoiceId || '',
          companyProfileId: invData.companyProfileId,
          jobId: invData.jobId || '',
        },
      },
      success_url: `${baseUrl}/pay/${token}?paid=1&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/pay/${token}?cancelled=1`,
    });

    return NextResponse.json({
      success: true,
      url: session.url,
    });
  } catch (error) {
    console.error('Stripe checkout creation failed:', error);
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : 'Failed to create online payment session.',
      },
      { status: 500 }
    );
  }
}

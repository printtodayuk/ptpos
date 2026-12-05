import { NextRequest, NextResponse } from 'next/server';
import { doc, getDoc } from 'firebase/firestore';
import Stripe from 'stripe';
import { db } from '@/lib/firebase';
import { recordOnlineInvoicePayment, resolveStripePaymentMethod } from '@/lib/stripe-reconciliation';
import type { CompanyProfile } from '@/lib/types';

export const runtime = 'nodejs';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ companyProfileId: string }> }
) {
  try {
    const { companyProfileId } = await context.params;
    if (!companyProfileId) {
      return NextResponse.json({ error: 'Missing company profile ID.' }, { status: 400 });
    }

    const profileSnap = await getDoc(doc(db, 'companyProfiles', companyProfileId));
    if (!profileSnap.exists()) {
      return NextResponse.json({ error: 'Company profile not found.' }, { status: 404 });
    }

    const company = profileSnap.data() as CompanyProfile;
    if (!company.stripeSecretKey || !company.stripeWebhookSecret) {
      return NextResponse.json(
        { error: 'Stripe keys or webhook secret not configured for this company.' },
        { status: 400 }
      );
    }

    const signature = req.headers.get('stripe-signature');
    if (!signature) {
      return NextResponse.json({ error: 'Missing Stripe signature header.' }, { status: 400 });
    }

    const rawBody = await req.text();
    const stripe = new Stripe(company.stripeSecretKey.trim());

    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(
        rawBody,
        signature,
        company.stripeWebhookSecret.trim()
      );
    } catch (sigErr) {
      console.error('Stripe webhook signature verification failed:', sigErr);
      return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 400 });
    }

    if (
      event.type === 'checkout.session.completed' ||
      event.type === 'checkout.session.async_payment_succeeded'
    ) {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.payment_status === 'paid') {
        const invoiceDocId = session.metadata?.invoiceDocId;
        if (invoiceDocId) {
          const amountPaidGbp = Number(((session.amount_total || 0) / 100).toFixed(2));
          const paymentIntentId =
            typeof session.payment_intent === 'string'
              ? session.payment_intent
              : session.payment_intent?.id || session.id;

          await recordOnlineInvoicePayment({
            invoiceDocId,
            amountPaidGbp,
            stripePaymentIntentId: paymentIntentId,
            stripeSessionId: session.id,
            payerEmail: session.customer_details?.email || null,
            paymentMethodLabel: resolveStripePaymentMethod(company),
          });
        }
      }
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    console.error('Stripe webhook handler error:', error);
    return NextResponse.json({ error: 'Webhook processing error.' }, { status: 500 });
  }
}

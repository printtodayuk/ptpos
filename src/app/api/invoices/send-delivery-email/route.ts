import { NextRequest, NextResponse } from 'next/server';
import { collection, doc, getDoc, getDocs, limit, query, Timestamp, updateDoc, where } from 'firebase/firestore';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { db } from '@/lib/firebase';
import { getSmtpSettings } from '@/lib/server-actions-smtp';
import { createSmtpTransport, translateSmtpError } from '@/lib/smtp-helper';
import { buildDeliveryEmailHtml } from '@/lib/email-templates';
import type { CompanyProfile, Invoice } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 60;

const DeliveryEmailPayloadSchema = z.object({
  invoiceId: z.string().min(1),
  deliveryStatus: z.enum(['Delivered', 'Dispatched']),
  sendEmail: z.boolean().default(true),
  to: z.array(z.string().trim().email()).optional().default([]),
  cc: z.array(z.string().trim().email()).optional().default([]),
  subject: z.string().trim().optional().default(''),
  message: z.string().trim().optional().default(''),
  trackingNote: z.string().trim().optional().default(''),
  updateJobSheet: z.boolean().optional().default(true),
  operator: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = DeliveryEmailPayloadSchema.safeParse(body);

    if (!parsed.success) {
      const firstErr = Object.values(parsed.error.flatten().fieldErrors).flat()[0];
      return NextResponse.json(
        { success: false, message: firstErr || 'Invalid request data.' },
        { status: 400 }
      );
    }

    const {
      invoiceId,
      deliveryStatus,
      sendEmail,
      to,
      cc,
      subject,
      message,
      trackingNote,
      updateJobSheet,
      operator,
    } = parsed.data;

    if (sendEmail && to.length === 0) {
      return NextResponse.json(
        { success: false, message: 'At least one recipient email is required to send confirmation.' },
        { status: 400 }
      );
    }

    const invoiceRef = doc(db, 'invoices', invoiceId);
    const invoiceSnap = await getDoc(invoiceRef);
    if (!invoiceSnap.exists()) {
      return NextResponse.json({ success: false, message: 'Invoice not found.' }, { status: 404 });
    }

    const invData = invoiceSnap.data();
    const invoice: Invoice = {
      ...(invData as Omit<Invoice, 'id' | 'date' | 'dueDate'>),
      id: invoiceSnap.id,
      date: invData.date?.toDate ? invData.date.toDate().toISOString() : invData.date,
      dueDate: invData.dueDate?.toDate ? invData.dueDate.toDate().toISOString() : invData.dueDate,
    };

    let companyProfile: CompanyProfile | null = null;
    if (invoice.companyProfileId) {
      const profileSnap = await getDoc(doc(db, 'companyProfiles', invoice.companyProfileId));
      if (profileSnap.exists()) {
        companyProfile = { id: profileSnap.id, ...(profileSnap.data() as Omit<CompanyProfile, 'id'>) };
      }
    }

    // Send email first if requested so errors don't falsely mark before sending
    if (sendEmail) {
      const smtp = await getSmtpSettings();
      if (!smtp || !smtp.host || !smtp.username || !smtp.password || !smtp.fromEmail) {
        return NextResponse.json(
          {
            success: false,
            message: 'SMTP is not configured. Please configure SMTP settings in the Admin panel first.',
          },
          { status: 400 }
        );
      }

      const finalSubject =
        subject ||
        `${deliveryStatus === 'Delivered' ? 'Order Delivered' : 'Order Dispatched'} — Invoice ${invoice.invoiceId}`;
      const finalMessage =
        message ||
        `Your order for Invoice ${invoice.invoiceId} has been marked as ${deliveryStatus}.`;

      const html = buildDeliveryEmailHtml({
        invoice,
        companyProfile,
        deliveryType: deliveryStatus,
        customMessage: finalMessage,
        trackingNote,
      });

      const transporter = createSmtpTransport(smtp);
      const senderName = smtp.fromName || companyProfile?.name || 'Print Today';

      await transporter.sendMail({
        from: `"${senderName}" <${smtp.fromEmail}>`,
        to: to.join(', '),
        cc: cc.length > 0 ? cc.join(', ') : undefined,
        replyTo: smtp.replyTo || companyProfile?.email || undefined,
        subject: finalSubject,
        text: finalMessage,
        html,
      });
    }

    // Update Invoice delivery state
    await updateDoc(invoiceRef, {
      deliveryStatus,
      deliveredAt: Timestamp.now(),
      deliveryNote: trackingNote || null,
    });

    // Optionally sync linked Job Sheet status to Delivered & log history
    if (updateJobSheet && (invoice.jobSheetId || invoice.jobId)) {
      try {
        let jsDocSnap = invoice.jobSheetId
          ? await getDoc(doc(db, 'jobSheets', invoice.jobSheetId))
          : null;

        if ((!jsDocSnap || !jsDocSnap.exists()) && invoice.jobId) {
          const jsQuery = await getDocs(
            query(collection(db, 'jobSheets'), where('jobId', '==', invoice.jobId), limit(1))
          );
          if (!jsQuery.empty) {
            jsDocSnap = jsQuery.docs[0];
          }
        }

        if (jsDocSnap && jsDocSnap.exists()) {
          const jsData = jsDocSnap.data();
          const historyEntry = {
            timestamp: Timestamp.now(),
            operator: operator || 'System',
            action: deliveryStatus,
            details: `Invoice ${invoice.invoiceId} marked as ${deliveryStatus}${
              sendEmail ? ` & confirmation emailed to ${to.join(', ')}` : ''
            }${trackingNote ? ` (${trackingNote})` : ''}.`,
          };

          await updateDoc(jsDocSnap.ref, {
            ...(deliveryStatus === 'Delivered' ? { status: 'Delivered' } : {}),
            history: [...(jsData.history || []), historyEntry],
          });
        }
      } catch (jsErr) {
        console.error('Error syncing delivery status to linked Job Sheet:', jsErr);
      }
    }

    revalidatePath('/invoice-generator');
    revalidatePath('/job-sheet');
    revalidatePath('/js-report');

    return NextResponse.json({
      success: true,
      message: sendEmail
        ? `Marked as ${deliveryStatus} and confirmation emailed to ${to.join(', ')}.`
        : `Invoice ${invoice.invoiceId} marked as ${deliveryStatus}.`,
    });
  } catch (error) {
    console.error('Error in send-delivery-email route:', error);
    return NextResponse.json(
      { success: false, message: translateSmtpError(error, 'Failed to process delivery notification.') },
      { status: 500 }
    );
  }
}

import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { z } from 'zod';
import { db } from '@/lib/firebase';
import { getSmtpSettings } from '@/lib/server-actions-smtp';
import { createSmtpTransport, translateSmtpError } from '@/lib/smtp-helper';
import { buildInvoiceEmailHtml } from '@/lib/email-templates';
import type { CompanyProfile, Invoice } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 60;

const SendInvoiceEmailPayloadSchema = z.object({
  invoiceId: z.string().min(1),
  to: z.array(z.string().trim().email()).min(1, 'At least one valid recipient email is required.'),
  cc: z.array(z.string().trim().email()).optional().default([]),
  subject: z.string().trim().min(1, 'Email subject is required.'),
  message: z.string().trim().min(1, 'Email message is required.'),
  pdfBase64: z.string().optional(),
  markAsSent: z.boolean().optional().default(true),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = SendInvoiceEmailPayloadSchema.safeParse(body);

    if (!parsed.success) {
      const firstErr = Object.values(parsed.error.flatten().fieldErrors).flat()[0];
      return NextResponse.json(
        { success: false, message: firstErr || 'Invalid email request data.' },
        { status: 400 }
      );
    }

    const { invoiceId, to, cc, subject, message, pdfBase64, markAsSent } = parsed.data;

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

    const invoiceRef = doc(db, 'invoices', invoiceId);
    const invoiceSnap = await getDoc(invoiceRef);
    if (!invoiceSnap.exists()) {
      return NextResponse.json({ success: false, message: 'Invoice not found.' }, { status: 404 });
    }

    const invData = invoiceSnap.data();
    let paymentToken = invData.paymentToken as string | undefined;
    if (!paymentToken) {
      paymentToken = crypto.randomBytes(20).toString('hex');
      await updateDoc(invoiceRef, { paymentToken });
    }

    const baseUrl =
      (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/+$/, '') || req.nextUrl.origin;
    const paymentUrl = `${baseUrl}/pay/${paymentToken}`;

    const invoice: Invoice = {
      ...(invData as Omit<Invoice, 'id' | 'date' | 'dueDate'>),
      id: invoiceSnap.id,
      paymentToken,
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

    const html = buildInvoiceEmailHtml({
      invoice,
      companyProfile,
      customMessage: message,
      paymentUrl,
    });

    const transporter = createSmtpTransport(smtp);

    const attachments = pdfBase64
      ? [
          {
            filename: `Invoice-${invoice.invoiceId}.pdf`,
            content: Buffer.from(pdfBase64, 'base64'),
            contentType: 'application/pdf',
          },
        ]
      : [];

    const senderName = smtp.fromName || companyProfile?.name || 'Print Today';
    await transporter.sendMail({
      from: `"${senderName}" <${smtp.fromEmail}>`,
      to: to.join(', '),
      cc: cc.length > 0 ? cc.join(', ') : undefined,
      replyTo: smtp.replyTo || companyProfile?.email || undefined,
      subject,
      text: message,
      html,
      attachments,
    });

    if (markAsSent && invoice.status === 'Draft') {
      await updateDoc(invoiceRef, { status: 'Sent' });
    }

    return NextResponse.json({
      success: true,
      message: `Invoice emailed to ${to.join(', ')}.`,
      statusUpdated: markAsSent && invoice.status === 'Draft',
    });
  } catch (error) {
    console.error('Error sending invoice email:', error);
    return NextResponse.json(
      { success: false, message: translateSmtpError(error, 'Failed to send email.') },
      { status: 500 }
    );
  }
}

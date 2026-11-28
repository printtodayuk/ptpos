import { NextRequest, NextResponse } from 'next/server';
import { doc, getDoc, Timestamp, updateDoc } from 'firebase/firestore';
import { z } from 'zod';
import { db } from '@/lib/firebase';
import { getSmtpSettings } from '@/lib/server-actions-smtp';
import { createSmtpTransport, translateSmtpError } from '@/lib/smtp-helper';
import { buildQuotationEmailHtml } from '@/lib/email-templates';
import type { CompanyProfile, Quotation } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 60;

const SendQuotationEmailPayloadSchema = z.object({
  quotationId: z.string().min(1),
  to: z.array(z.string().trim().email()).min(1, 'At least one valid recipient email is required.'),
  cc: z.array(z.string().trim().email()).optional().default([]),
  subject: z.string().trim().min(1, 'Email subject is required.'),
  message: z.string().trim().min(1, 'Email message is required.'),
  pdfBase64: z.string().optional(),
  markAsSent: z.boolean().optional().default(true),
  operator: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = SendQuotationEmailPayloadSchema.safeParse(body);

    if (!parsed.success) {
      const firstErr = Object.values(parsed.error.flatten().fieldErrors).flat()[0];
      return NextResponse.json(
        { success: false, message: firstErr || 'Invalid email request data.' },
        { status: 400 }
      );
    }

    const { quotationId, to, cc, subject, message, pdfBase64, markAsSent, operator } = parsed.data;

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

    const quotationRef = doc(db, 'quotations', quotationId);
    const quotationSnap = await getDoc(quotationRef);
    if (!quotationSnap.exists()) {
      return NextResponse.json({ success: false, message: 'Quotation not found.' }, { status: 404 });
    }

    const qData = quotationSnap.data();
    const quotation: Quotation = {
      ...(qData as Omit<Quotation, 'id' | 'date' | 'deliveryBy'>),
      id: quotationSnap.id,
      date: qData.date?.toDate ? qData.date.toDate().toISOString() : qData.date,
      deliveryBy: qData.deliveryBy?.toDate ? qData.deliveryBy.toDate().toISOString() : qData.deliveryBy || null,
    };

    let companyProfile: CompanyProfile | null = null;
    if (quotation.companyProfileId) {
      const profileSnap = await getDoc(doc(db, 'companyProfiles', quotation.companyProfileId));
      if (profileSnap.exists()) {
        companyProfile = { id: profileSnap.id, ...(profileSnap.data() as Omit<CompanyProfile, 'id'>) };
      }
    }

    const html = buildQuotationEmailHtml({
      quotation,
      companyProfile,
      customMessage: message,
    });

    const transporter = createSmtpTransport(smtp);
    const docNumber = quotation.quotationId || quotation.id || 'Quotation';

    const attachments = pdfBase64
      ? [
          {
            filename: `Quotation-${docNumber}.pdf`,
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

    const shouldUpdateStatus = markAsSent && (quotation.status === 'Hold' || quotation.status === 'WFR');
    const historyEntry = {
      timestamp: Timestamp.now(),
      operator: operator || quotation.operator || 'System',
      action: 'Emailed',
      details: `Quotation emailed to ${to.join(', ')}${shouldUpdateStatus ? ' and marked as Sent' : ''}.`,
    };

    await updateDoc(quotationRef, {
      ...(shouldUpdateStatus ? { status: 'Sent' } : {}),
      history: [...(qData.history || []), historyEntry],
    });

    return NextResponse.json({
      success: true,
      message: `Quotation emailed to ${to.join(', ')}.`,
      statusUpdated: shouldUpdateStatus,
    });
  } catch (error) {
    console.error('Error sending quotation email:', error);
    return NextResponse.json(
      { success: false, message: translateSmtpError(error, 'Failed to send email.') },
      { status: 500 }
    );
  }
}

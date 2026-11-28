'use server';

import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/firebase';
import { createSmtpTransport, translateSmtpError } from '@/lib/smtp-helper';
import { SmtpSettingsSchema, type SmtpSettings } from '@/lib/types';

const SMTP_DOC_REF = () => doc(db, 'settings', 'smtp');

export async function getSmtpSettings(): Promise<SmtpSettings | null> {
  try {
    const snap = await getDoc(SMTP_DOC_REF());
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      host: data.host || '',
      port: Number(data.port) || 587,
      secure: Boolean(data.secure),
      username: data.username || '',
      password: data.password || '',
      fromName: data.fromName || 'Print Today',
      fromEmail: data.fromEmail || '',
      replyTo: data.replyTo || '',
      updatedBy: data.updatedBy || '',
      updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : null,
    };
  } catch (error) {
    console.error('Error reading SMTP settings:', error);
    return null;
  }
}

export async function getSmtpStatus(): Promise<{
  configured: boolean;
  fromEmail: string;
  fromName: string;
  host: string;
}> {
  const settings = await getSmtpSettings();
  const configured = Boolean(
    settings?.host &&
      settings?.port &&
      settings?.username &&
      settings?.password &&
      settings?.fromEmail
  );
  return {
    configured,
    fromEmail: settings?.fromEmail || '',
    fromName: settings?.fromName || '',
    host: settings?.host || '',
  };
}

export async function saveSmtpSettings(
  data: SmtpSettings,
  operatorId?: string
): Promise<{ success: boolean; message: string }> {
  const validated = SmtpSettingsSchema.safeParse(data);
  if (!validated.success) {
    const firstErr = Object.values(validated.error.flatten().fieldErrors).flat()[0];
    return {
      success: false,
      message: firstErr || 'Invalid SMTP configuration.',
    };
  }

  try {
    await setDoc(
      SMTP_DOC_REF(),
      {
        ...validated.data,
        replyTo: validated.data.replyTo || '',
        updatedAt: serverTimestamp(),
        updatedBy: operatorId || 'Admin',
      },
      { merge: true }
    );

    revalidatePath('/admin');
    revalidatePath('/invoice-generator');

    return { success: true, message: 'SMTP settings saved successfully.' };
  } catch (error) {
    console.error('Error saving SMTP settings:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Failed to save SMTP settings.',
    };
  }
}

export async function testSmtpConnection(
  settingsInput?: SmtpSettings,
  testRecipient?: string
): Promise<{ success: boolean; message: string }> {
  const settings = settingsInput || (await getSmtpSettings());
  if (!settings) {
    return { success: false, message: 'SMTP settings are not configured yet.' };
  }

  const validated = SmtpSettingsSchema.safeParse(settings);
  if (!validated.success) {
    const firstErr = Object.values(validated.error.flatten().fieldErrors).flat()[0];
    return { success: false, message: firstErr || 'Please complete all required SMTP fields.' };
  }

  const cfg = validated.data;

  try {
    const transporter = createSmtpTransport(cfg);
    await transporter.verify();

    if (testRecipient && testRecipient.trim()) {
      await transporter.sendMail({
        from: cfg.fromName ? `"${cfg.fromName}" <${cfg.fromEmail}>` : cfg.fromEmail,
        to: testRecipient.trim(),
        replyTo: cfg.replyTo || undefined,
        subject: 'Print Today POS - SMTP Test Email',
        text: `This is a test email from Print Today POS verifying your SMTP configuration (${cfg.host}:${cfg.port}).`,
        html: `<div style="font-family:sans-serif;padding:20px;color:#0f172a;">
          <h2 style="margin-top:0;color:#4338ca;">SMTP Connection Verified</h2>
          <p>Your Print Today POS email settings are working properly.</p>
          <p style="font-size:13px;color:#475569;">Host: <strong>${cfg.host}:${cfg.port}</strong> &bull; Sender: <strong>${cfg.fromEmail}</strong></p>
        </div>`,
      });
      return {
        success: true,
        message: `SMTP verified and test email sent to ${testRecipient.trim()}.`,
      };
    }

    return { success: true, message: 'SMTP connection and authentication verified!' };
  } catch (error) {
    console.error('SMTP test failed:', error);
    return { success: false, message: translateSmtpError(error, 'SMTP verification failed.') };
  }
}

import 'server-only';
import nodemailer from 'nodemailer';
import type { SmtpSettings } from '@/lib/types';

export function createSmtpTransport(cfg: SmtpSettings) {
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    requireTLS: !cfg.secure && cfg.port === 587,
    auth: {
      user: cfg.username,
      pass: cfg.password,
    },
    tls: {
      minVersion: 'TLSv1.2',
    },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 25000,
  });
}

export function translateSmtpError(error: unknown, fallback = 'SMTP operation failed.'): string {
  const raw = error instanceof Error ? error.message : fallback;
  if (raw.includes('5.7.139') || raw.includes('SmtpClientAuthentication')) {
    return 'Microsoft 365 rejected SMTP login (5.7.139). Enable Authenticated SMTP for this mailbox in MS365 Admin Center, and use an App Password if MFA / Google Authenticator is active (or check Security Defaults).';
  }
  if (raw.includes('5.2.252') || raw.includes('SendAsDenied')) {
    return 'Microsoft 365 SendAsDenied (5.2.252): From Email must match your authenticated SMTP Username (or an authorized Send-As address).';
  }
  return raw;
}

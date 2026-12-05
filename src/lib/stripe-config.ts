import 'server-only';

import type { CompanyProfile, StripeEnvSlot } from '@/lib/types';

export type StripeEnvStatus = {
  slot: StripeEnvSlot;
  secretKeyConfigured: boolean;
  webhookSecretConfigured: boolean;
  secretEnvName: string;
  webhookEnvName: string;
};

export type StripeCompanyCredentials = {
  slot: StripeEnvSlot;
  secretKey: string;
  webhookSecret: string;
  secretEnvName: string;
  webhookEnvName: string;
};

/**
 * Resolves which server-side environment variable slot (`PT` | `TA` | `ST`)
 * a Company Profile maps to.
 */
export function resolveStripeEnvSlot(
  company?: Partial<CompanyProfile> | null
): StripeEnvSlot {
  const explicit = company?.stripeEnvSlot;
  if (explicit === 'PT' || explicit === 'TA' || explicit === 'ST') {
    return explicit;
  }

  const name = (company?.name || '').toLowerCase();
  const prefix = (company?.invoicePrefix || '').trim().toUpperCase();

  if (name.includes('sign today') || prefix === 'ST') return 'ST';
  if (name.includes('today ai') || prefix === 'TA') return 'TA';
  return 'PT';
}

function getEnvVarNames(slot: StripeEnvSlot, mode: 'test' | 'live' = 'live') {
  const liveSecretName = `STRIPE_${slot}_SECRET_KEY`;
  const liveWebhookName = `STRIPE_${slot}_WEBHOOK_SECRET`;

  if (mode === 'test') {
    return {
      primarySecretName: `STRIPE_${slot}_TEST_SECRET_KEY`,
      fallbackSecretName: liveSecretName,
      primaryWebhookName: `STRIPE_${slot}_TEST_WEBHOOK_SECRET`,
      fallbackWebhookName: liveWebhookName,
    };
  }

  return {
    primarySecretName: liveSecretName,
    fallbackSecretName: null,
    primaryWebhookName: liveWebhookName,
    fallbackWebhookName: null,
  };
}

/**
 * Strictly server-only lookup for Stripe credentials from process.env.
 * Secret keys NEVER come from Firestore or client payloads.
 */
export function getCompanyStripeCredentials(
  company?: Partial<CompanyProfile> | null
): StripeCompanyCredentials {
  const slot = resolveStripeEnvSlot(company);
  const mode: 'test' | 'live' = company?.stripeMode === 'test' ? 'test' : 'live';
  const names = getEnvVarNames(slot, mode);

  const primarySecret = (process.env[names.primarySecretName] || '').trim();
  const fallbackSecret = names.fallbackSecretName
    ? (process.env[names.fallbackSecretName] || '').trim()
    : '';
  const secretKey = primarySecret || fallbackSecret;

  const primaryWebhook = (process.env[names.primaryWebhookName] || '').trim();
  const fallbackWebhook = names.fallbackWebhookName
    ? (process.env[names.fallbackWebhookName] || '').trim()
    : '';
  const webhookSecret = primaryWebhook || fallbackWebhook;

  return {
    slot,
    secretKey,
    webhookSecret,
    secretEnvName: primarySecret
      ? names.primarySecretName
      : names.fallbackSecretName || names.primarySecretName,
    webhookEnvName: primaryWebhook
      ? names.primaryWebhookName
      : names.fallbackWebhookName || names.primaryWebhookName,
  };
}

/**
 * Safe boolean status for UI display — never exposes actual secret strings.
 */
export function getStripeEnvStatus(
  company?: Partial<CompanyProfile> | null
): StripeEnvStatus {
  const creds = getCompanyStripeCredentials(company);
  return {
    slot: creds.slot,
    secretKeyConfigured: Boolean(creds.secretKey),
    webhookSecretConfigured: Boolean(creds.webhookSecret),
    secretEnvName: creds.secretEnvName,
    webhookEnvName: creds.webhookEnvName,
  };
}

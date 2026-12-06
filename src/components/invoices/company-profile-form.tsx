'use client';

import { useEffect, useState, useTransition } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Building2, Check, Copy, CreditCard, Landmark, Loader2, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DialogFooter } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { CompanyProfileSchema, paymentMethods } from '@/lib/types';
import type { CompanyProfile, PaymentMethod, StripeEnvSlot } from '@/lib/types';
import { saveCompanyProfile } from '@/lib/server-actions-invoices';
import { invalidatePersistentCache } from '@/lib/client-cache';

type CompanyProfileFormProps = {
  companyProfile?: CompanyProfile | null;
  onSuccess: () => void;
  onCancel: () => void;
};

const CreateCompanyProfileSchema = CompanyProfileSchema.omit({ id: true, createdAt: true });

function defaultStripeLabelForCompany(profile?: CompanyProfile | null): PaymentMethod {
  if (profile?.onlinePaymentMethodLabel && profile.onlinePaymentMethodLabel !== 'Card Payment') {
    return profile.onlinePaymentMethodLabel;
  }
  const name = (profile?.name || '').toLowerCase();
  const prefix = (profile?.invoicePrefix || '').toUpperCase();
  if (name.includes('sign today') || prefix === 'ST') return 'Stripe ST';
  if (name.includes('today ai') || prefix === 'TA') return 'Stripe TA';
  return 'Stripe PT';
}

function defaultStripeEnvSlotForCompany(profile?: CompanyProfile | null): StripeEnvSlot {
  if (profile?.stripeEnvSlot === 'PT' || profile?.stripeEnvSlot === 'TA' || profile?.stripeEnvSlot === 'ST') {
    return profile.stripeEnvSlot;
  }
  const name = (profile?.name || '').toLowerCase();
  const prefix = (profile?.invoicePrefix || '').toUpperCase();
  if (name.includes('sign today') || prefix === 'ST') return 'ST';
  if (name.includes('today ai') || prefix === 'TA') return 'TA';
  return 'PT';
}

export function CompanyProfileForm({ companyProfile, onSuccess, onCancel }: CompanyProfileFormProps) {
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [origin, setOrigin] = useState('');
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin);
    }
  }, []);

  const form = useForm<z.infer<typeof CreateCompanyProfileSchema>>({
    resolver: zodResolver(CreateCompanyProfileSchema),
    defaultValues: {
      name: companyProfile?.name || '',
      invoicePrefix: companyProfile?.invoicePrefix || '',
      logoUrl: companyProfile?.logoUrl || '',
      address: companyProfile?.address || '',
      phone: companyProfile?.phone || '',
      vatNumber: companyProfile?.vatNumber || '',
      crn: companyProfile?.crn || '',
      email: companyProfile?.email || '',
      website: companyProfile?.website || '',
      accentColor: companyProfile?.accentColor || '#C8102E',
      bankPayeeName: companyProfile?.bankPayeeName || '',
      bankAccountNumber: companyProfile?.bankAccountNumber || '',
      bankSortCode: companyProfile?.bankSortCode || '',
      bankSwiftCode: companyProfile?.bankSwiftCode || '',
      bankIban: companyProfile?.bankIban || '',
      bankDetails: companyProfile?.bankDetails || '',
      defaultNotes: companyProfile?.defaultNotes || '',
      footerText: companyProfile?.footerText || '',
      onlinePaymentsEnabled: Boolean(companyProfile?.onlinePaymentsEnabled),
      stripeMode: companyProfile?.stripeMode || 'live',
      stripeEnvSlot: defaultStripeEnvSlotForCompany(companyProfile),
      onlinePaymentMethodLabel: defaultStripeLabelForCompany(companyProfile),
    },
  });

  const onlinePaymentsEnabled = form.watch('onlinePaymentsEnabled');
  const selectedStripeSlot = form.watch('stripeEnvSlot') || 'PT';
  const selectedStripeMode = form.watch('stripeMode') || 'live';
  const currentLogoUrl = form.watch('logoUrl');
  const webhookUrl = companyProfile?.id
    ? `${origin || 'https://your-domain.com'}/api/webhooks/stripe/${companyProfile.id}`
    : '';

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 4 * 1024 * 1024) {
      toast({
        variant: 'destructive',
        title: 'File Too Large',
        description: 'Logo must be under 4MB.',
      });
      return;
    }

    setIsUploadingLogo(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('companyName', form.getValues('name') || 'company');

      const res = await fetch('/api/companies/upload-logo', {
        method: 'POST',
        body: fd,
      });
      const json = await res.json();

      if (!res.ok || !json.success || !json.url) {
        toast({
          variant: 'destructive',
          title: 'Upload Failed',
          description: json.message || 'Could not upload logo to S3.',
        });
        return;
      }

      form.setValue('logoUrl', json.url, { shouldDirty: true });
      toast({
        title: 'Logo Uploaded to S3',
        description: 'Logo URL populated automatically. Click Save Profile to apply.',
      });
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Upload Error',
        description: err instanceof Error ? err.message : 'Unexpected upload error.',
      });
    } finally {
      setIsUploadingLogo(false);
      e.target.value = '';
    }
  };

  const copyWebhook = () => {
    if (!webhookUrl) return;
    navigator.clipboard.writeText(webhookUrl);
    setCopiedWebhook(true);
    setTimeout(() => setCopiedWebhook(false), 2000);
  };

  const onSubmit = (data: z.infer<typeof CreateCompanyProfileSchema>) => {
    startTransition(async () => {
      const payload = companyProfile ? { ...data, id: companyProfile.id } : data;
      const result = await saveCompanyProfile(payload);
      if (result.success) {
        await invalidatePersistentCache('company_profiles_all');
        onSuccess();
      } else {
        console.error(result.message);
      }
    });
  };

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
      {/* 1. Company & Tax Identity */}
      <div className="space-y-4 rounded-2xl border p-4 bg-muted/15">
        <h3 className="text-sm font-bold flex items-center gap-2 text-foreground">
          <Building2 className="h-4 w-4 text-indigo-600" />
          Company &amp; Tax Information (Shown on Tax Invoice)
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor="name">Legal Company Name *</Label>
            <Input
              id="name"
              placeholder="e.g. Print Today Limited"
              className="min-h-[44px] rounded-xl bg-background"
              {...form.register('name')}
            />
            {form.formState.errors.name && (
              <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="invoicePrefix">Invoice Prefix</Label>
            <Input
              id="invoicePrefix"
              placeholder="e.g. INV, ST, TA"
              className="min-h-[44px] rounded-xl bg-background"
              {...form.register('invoicePrefix')}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="address">Registered Address *</Label>
          <Textarea
            id="address"
            rows={3}
            placeholder={'75 Green Street\nLondon E7 8JF\nUNITED KINGDOM'}
            className="rounded-xl bg-background"
            {...form.register('address')}
          />
          {form.formState.errors.address && (
            <p className="text-xs text-destructive">{form.formState.errors.address.message}</p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="vatNumber">VAT Registration No</Label>
            <Input
              id="vatNumber"
              placeholder="e.g. GB 441 1364 30"
              className="min-h-[44px] rounded-xl bg-background"
              {...form.register('vatNumber')}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="crn">Company Reg No (CRN)</Label>
            <Input
              id="crn"
              placeholder="e.g. 14783449"
              className="min-h-[44px] rounded-xl bg-background"
              {...form.register('crn')}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="phone">Telephone</Label>
            <Input
              id="phone"
              placeholder="e.g. 0330 010 3521"
              className="min-h-[44px] rounded-xl bg-background"
              {...form.register('phone')}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">Contact Email</Label>
            <Input
              id="email"
              type="email"
              placeholder="info@printtodayuk.com"
              className="min-h-[44px] rounded-xl bg-background"
              {...form.register('email')}
            />
            {form.formState.errors.email && (
              <p className="text-xs text-destructive">{form.formState.errors.email.message}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="website">Website</Label>
            <Input
              id="website"
              placeholder="www.printtodayuk.com"
              className="min-h-[44px] rounded-xl bg-background"
              {...form.register('website')}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="logoUrl">Company Logo (Upload to S3 or Paste URL)</Label>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <Input
                id="logoUrl"
                placeholder="https://... or click Upload Logo"
                className="min-h-[44px] rounded-xl bg-background flex-1"
                {...form.register('logoUrl')}
              />
              <label
                htmlFor="company-logo-s3-input"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50/70 hover:bg-indigo-100/70 text-indigo-700 font-semibold text-xs px-3.5 min-h-[44px] cursor-pointer transition-colors shrink-0"
              >
                {isUploadingLogo ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Uploading...
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4" />
                    Upload to S3
                  </>
                )}
              </label>
              <input
                id="company-logo-s3-input"
                type="file"
                accept="image/png,image/jpeg,image/jpg,image/webp,image/svg+xml,.png,.jpg,.jpeg,.webp,.svg"
                onChange={handleLogoUpload}
                disabled={isUploadingLogo}
                className="hidden"
              />
            </div>
            <p className="text-[11px] text-muted-foreground">
              Recommended size: <strong>600 &times; 200 px</strong> (3:1 horizontal transparent PNG, under 500 KB) for crisp A4 PDF printing.
            </p>
            {currentLogoUrl && (
              <div className="flex items-center justify-between gap-3 rounded-xl border bg-white p-2.5">
                <img
                  src={currentLogoUrl}
                  alt="Company logo preview"
                  className="max-h-14 max-w-[190px] w-auto h-auto object-contain"
                />
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  onClick={() => form.setValue('logoUrl', '', { shouldDirty: true })}
                  className="h-8 w-8 text-destructive shrink-0"
                  title="Remove logo"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="accentColor">Invoice Accent Line Color</Label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={form.watch('accentColor') || '#C8102E'}
                onChange={(e) => form.setValue('accentColor', e.target.value)}
                className="h-11 w-12 rounded-xl border cursor-pointer bg-background p-1 shrink-0"
              />
              <Input
                id="accentColor"
                placeholder="#C8102E"
                className="min-h-[44px] rounded-xl bg-background font-mono text-xs"
                {...form.register('accentColor')}
              />
            </div>
          </div>
        </div>
      </div>

      {/* 2. Bank Transfer Details (Revolut / Tide / Barclays) */}
      <div className="space-y-4 rounded-2xl border p-4 bg-muted/15">
        <h3 className="text-sm font-bold flex items-center gap-2 text-foreground">
          <Landmark className="h-4 w-4 text-indigo-600" />
          Bank Transfer Details (Printed under QR Code on Invoice)
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="bankPayeeName">Account / Payee Name</Label>
            <Input
              id="bankPayeeName"
              placeholder="e.g. Print Today Ltd."
              className="min-h-[44px] rounded-xl bg-background"
              {...form.register('bankPayeeName')}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bankAccountNumber">Account Number</Label>
            <Input
              id="bankAccountNumber"
              placeholder="e.g. 90244849"
              className="min-h-[44px] rounded-xl bg-background font-mono"
              {...form.register('bankAccountNumber')}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bankSortCode">Sort Code</Label>
            <Input
              id="bankSortCode"
              placeholder="e.g. 23-01-63"
              className="min-h-[44px] rounded-xl bg-background font-mono"
              {...form.register('bankSortCode')}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bankSwiftCode">SWIFT / BIC Code</Label>
            <Input
              id="bankSwiftCode"
              placeholder="e.g. REVOGB21"
              className="min-h-[44px] rounded-xl bg-background font-mono"
              {...form.register('bankSwiftCode')}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bankIban">IBAN</Label>
            <Input
              id="bankIban"
              placeholder="e.g. GB27 REVO 2301 6390 2448 49"
              className="min-h-[44px] rounded-xl bg-background font-mono"
              {...form.register('bankIban')}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="bankDetails" className="text-xs text-muted-foreground">
            Additional / Legacy Bank Note (Optional)
          </Label>
          <Textarea
            id="bankDetails"
            rows={2}
            placeholder="Optional extra payment instructions or fallback text"
            className="rounded-xl bg-background text-sm"
            {...form.register('bankDetails')}
          />
        </div>
      </div>

      {/* 3. Stripe Online Payments (Apple Pay, Google Pay, Card, Scan-to-Pay QR) */}
      <div className="space-y-4 rounded-2xl border border-indigo-200/80 dark:border-indigo-900/60 p-4 bg-indigo-50/30 dark:bg-indigo-950/20">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2 text-foreground">
              <CreditCard className="h-4 w-4 text-indigo-600" />
              Online Payments (Apple Pay, Google Pay, Card &amp; QR Scan-to-Pay)
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Connect this company&apos;s own Stripe account (payouts go directly to its Revolut / Tide / Barclays bank).
            </p>
          </div>
          <Controller
            control={form.control}
            name="onlinePaymentsEnabled"
            render={({ field }) => (
              <Switch checked={Boolean(field.value)} onCheckedChange={field.onChange} />
            )}
          />
        </div>

        {onlinePaymentsEnabled && (
          <div className="space-y-4 pt-2 border-t border-indigo-200/60">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Stripe Mode</Label>
                <Controller
                  control={form.control}
                  name="stripeMode"
                  render={({ field }) => (
                    <Select
                      value={field.value || 'live'}
                      onValueChange={(v) => field.onChange(v as 'test' | 'live')}
                    >
                      <SelectTrigger className="min-h-[44px] rounded-xl bg-background">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="live">Live Mode (Real Payments)</SelectItem>
                        <SelectItem value="test">Test Mode (Sandbox)</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>

              <div className="space-y-1.5">
                <Label>POS Transaction Payment Method</Label>
                <Controller
                  control={form.control}
                  name="onlinePaymentMethodLabel"
                  render={({ field }) => (
                    <Select
                      value={field.value || 'Card Payment'}
                      onValueChange={(v) => field.onChange(v as PaymentMethod)}
                    >
                      <SelectTrigger className="min-h-[44px] rounded-xl bg-background">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {paymentMethods.map((m) => (
                          <SelectItem key={m} value={m}>
                            {m}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Server Environment Slot</Label>
              <Controller
                control={form.control}
                name="stripeEnvSlot"
                render={({ field }) => (
                  <Select
                    value={field.value || 'PT'}
                    onValueChange={(v) => field.onChange(v as StripeEnvSlot)}
                  >
                    <SelectTrigger className="min-h-[44px] rounded-xl bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="PT">PT — Print Today (STRIPE_PT_*)</SelectItem>
                      <SelectItem value="TA">TA — Today AI (STRIPE_TA_*)</SelectItem>
                      <SelectItem value="ST">ST — Sign Today (STRIPE_ST_*)</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-background p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>Secret Keys Protected in Server Environment Variables Only</span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                For security, Stripe secret keys are <strong>never</strong> stored in Firestore or sent to the browser. Add these variables in your Vercel Project Settings (or local <code>.env</code>):
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px] font-mono">
                <div className="rounded-lg border bg-muted/40 px-2.5 py-2 flex items-center justify-between gap-2">
                  <span className="truncate">
                    {selectedStripeMode === 'test'
                      ? `STRIPE_${selectedStripeSlot}_TEST_SECRET_KEY`
                      : `STRIPE_${selectedStripeSlot}_SECRET_KEY`}
                  </span>
                  {companyProfile && companyProfile.stripeEnvSlot === selectedStripeSlot && (
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-sans font-semibold ${
                        companyProfile.stripeConfigured
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                      }`}
                    >
                      {companyProfile.stripeConfigured ? 'Set' : 'Missing'}
                    </span>
                  )}
                </div>
                <div className="rounded-lg border bg-muted/40 px-2.5 py-2 flex items-center justify-between gap-2">
                  <span className="truncate">
                    {selectedStripeMode === 'test'
                      ? `STRIPE_${selectedStripeSlot}_TEST_WEBHOOK_SECRET`
                      : `STRIPE_${selectedStripeSlot}_WEBHOOK_SECRET`}
                  </span>
                  {companyProfile && companyProfile.stripeEnvSlot === selectedStripeSlot && (
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-sans font-semibold ${
                        companyProfile.stripeWebhookConfigured
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                      }`}
                    >
                      {companyProfile.stripeWebhookConfigured ? 'Set' : 'Missing'}
                    </span>
                  )}
                </div>
              </div>
              {selectedStripeMode === 'test' && (
                <p className="text-[11px] text-muted-foreground">
                  Tip: In Test Mode, if <code>_TEST_</code> vars are unset, the server automatically falls back to <code>STRIPE_{selectedStripeSlot}_SECRET_KEY</code> / <code>STRIPE_{selectedStripeSlot}_WEBHOOK_SECRET</code>.
                </p>
              )}
            </div>

            {webhookUrl ? (
              <div className="rounded-xl border bg-background p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Stripe Webhook Endpoint URL (Events: checkout.session.completed, charge.updated)
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={copyWebhook}
                    className="h-7 px-2 text-xs rounded-lg"
                  >
                    {copiedWebhook ? (
                      <>
                        <Check className="mr-1 h-3.5 w-3.5 text-emerald-600" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="mr-1 h-3.5 w-3.5" /> Copy
                      </>
                    )}
                  </Button>
                </div>
                <code className="block text-[11px] font-mono break-all text-indigo-700 dark:text-indigo-300">
                  {webhookUrl}
                </code>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Save this company profile first to generate its unique Stripe Webhook URL.
              </p>
            )}
          </div>
        )}
      </div>

      {/* 4. Default Notes & Footer */}
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="defaultNotes">Default Invoice Notes (Optional)</Label>
          <Textarea
            id="defaultNotes"
            rows={2}
            placeholder="e.g. Thank you for your business!"
            className="rounded-xl"
            {...form.register('defaultNotes')}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="footerText">Footer Text Line (Optional)</Label>
          <Input
            id="footerText"
            placeholder="e.g. Print Today Limited • Registered in England & Wales No. 14783449"
            className="min-h-[44px] rounded-xl"
            {...form.register('footerText')}
          />
        </div>
      </div>

      <DialogFooter className="gap-2 pt-2 border-t">
        <Button type="button" variant="ghost" onClick={onCancel} className="min-h-[44px] rounded-xl">
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={isPending}
          className="min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-6"
        >
          {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Save Profile
        </Button>
      </DialogFooter>
    </form>
  );
}

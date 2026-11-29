'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  Loader2,
  PackageCheck,
  Send,
  Sparkles,
  Truck,
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmailChipsInput, EMAIL_REGEX, parsePendingEmails } from '@/components/ui/email-chips-input';
import { getContacts } from '@/lib/server-actions-contacts';
import { getSmtpStatus } from '@/lib/server-actions-smtp';
import { buildDefaultDeliveryMessage, buildDeliveryEmailHtml } from '@/lib/email-templates';
import { useSession } from '@/components/auth/session-provider';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import type { CompanyProfile, Contact, Invoice } from '@/lib/types';

type DeliveryEmailDialogProps = {
  invoice: Invoice | null;
  companyProfiles: CompanyProfile[];
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
};

export function DeliveryEmailDialog({
  invoice,
  companyProfiles,
  isOpen,
  onClose,
  onSuccess,
}: DeliveryEmailDialogProps) {
  const { toast } = useToast();
  const { operator } = useSession();

  const [deliveryType, setDeliveryType] = useState<'Delivered' | 'Dispatched'>('Delivered');
  const [trackingNote, setTrackingNote] = useState('');
  const [toEmails, setToEmails] = useState<string[]>([]);
  const [toInput, setToInput] = useState('');
  const [showCc, setShowCc] = useState(false);
  const [ccEmails, setCcEmails] = useState<string[]>([]);
  const [ccInput, setCcInput] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [updateJobSheet, setUpdateJobSheet] = useState(true);
  const [activeTab, setActiveTab] = useState<'compose' | 'preview'>('compose');

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [contactsLoaded, setContactsLoaded] = useState(false);
  const [matchedContactInfo, setMatchedContactInfo] = useState<string | null>(null);
  const [smtpStatus, setSmtpStatus] = useState<{ configured: boolean; fromEmail: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const companyProfile = useMemo(
    () => (invoice ? companyProfiles.find((p) => p.id === invoice.companyProfileId) : undefined),
    [invoice, companyProfiles]
  );

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    Promise.all([getContacts(), getSmtpStatus()])
      .then(([contactList, smtp]) => {
        if (!active) return;
        setContacts(contactList);
        setContactsLoaded(true);
        setSmtpStatus({ configured: smtp.configured, fromEmail: smtp.fromEmail });
      })
      .catch((err) => {
        console.error('Failed loading contacts/smtp for delivery dialog:', err);
        if (active) setContactsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  // Reset form when dialog opens
  useEffect(() => {
    if (!isOpen || !invoice) return;

    const initialType: 'Delivered' | 'Dispatched' =
      invoice.deliveryStatus === 'Dispatched' ? 'Dispatched' : 'Delivered';
    setDeliveryType(initialType);
    setTrackingNote(invoice.deliveryNote || '');
    setCcEmails([]);
    setCcInput('');
    setShowCc(false);
    setToInput('');
    setUpdateJobSheet(true);
    setActiveTab('compose');

    const senderTitle = companyProfile?.name || 'Print Today';
    setSubject(
      `${initialType === 'Delivered' ? 'Order Delivered' : 'Order Dispatched'} — Invoice ${invoice.invoiceId} (${senderTitle})`
    );
    setMessage(
      buildDefaultDeliveryMessage({
        invoice,
        companyProfile,
        deliveryType: initialType,
        trackingNote: invoice.deliveryNote || '',
      })
    );

    if (!contactsLoaded) return;

    const clientLower = (invoice.clientName || '').trim().toLowerCase();
    const companyLower = (invoice.companyName || '').trim().toLowerCase();
    const matched = contacts.find((c) => {
      const nameMatch = c.name && c.name.trim().toLowerCase() === clientLower;
      const compMatch =
        companyLower && c.companyName && c.companyName.trim().toLowerCase() === companyLower;
      return nameMatch || compMatch;
    });

    if (matched?.email && EMAIL_REGEX.test(matched.email.trim())) {
      setToEmails([matched.email.trim()]);
      setMatchedContactInfo(`Auto-filled from contact "${matched.name}"`);
    } else if (matched) {
      setToEmails([]);
      setMatchedContactInfo(`Contact "${matched.name}" has no saved email. Enter recipient manually.`);
    } else {
      setToEmails([]);
      setMatchedContactInfo('No matching contact email found. Enter recipient manually.');
    }
  }, [isOpen, invoice, companyProfile, contacts, contactsLoaded]);

  const handleModeChange = (nextType: 'Delivered' | 'Dispatched') => {
    setDeliveryType(nextType);
    if (!invoice) return;
    const senderTitle = companyProfile?.name || 'Print Today';
    setSubject(
      `${nextType === 'Delivered' ? 'Order Delivered' : 'Order Dispatched'} — Invoice ${invoice.invoiceId} (${senderTitle})`
    );
    setMessage(
      buildDefaultDeliveryMessage({
        invoice,
        companyProfile,
        deliveryType: nextType,
        trackingNote,
      })
    );
  };

  const handleTrackingChange = (val: string) => {
    setTrackingNote(val);
    if (!invoice) return;
    setMessage(
      buildDefaultDeliveryMessage({
        invoice,
        companyProfile,
        deliveryType,
        trackingNote: val,
      })
    );
  };

  const previewHtml = useMemo(() => {
    if (!invoice) return '';
    return buildDeliveryEmailHtml({
      invoice,
      companyProfile,
      deliveryType,
      customMessage: message,
      trackingNote,
    });
  }, [invoice, companyProfile, deliveryType, message, trackingNote]);

  const submitAction = async (sendEmail: boolean) => {
    if (!invoice?.id) return;

    let finalTo: string[] = [];
    let finalCc: string[] = [];

    if (sendEmail) {
      const parsedTo = parsePendingEmails(toEmails, toInput);
      if (parsedTo.invalid.length > 0) {
        toast({
          variant: 'destructive',
          title: 'Invalid Recipient Email',
          description: `Please check: ${parsedTo.invalid.join(', ')}`,
        });
        return;
      }
      if (parsedTo.valid.length === 0) {
        toast({
          variant: 'destructive',
          title: 'Recipient Required',
          description: 'Please enter at least one recipient email address (or use Mark Only).',
        });
        return;
      }

      const parsedCc = parsePendingEmails(ccEmails, ccInput);
      if (parsedCc.invalid.length > 0) {
        toast({
          variant: 'destructive',
          title: 'Invalid CC Email',
          description: `Please check CC: ${parsedCc.invalid.join(', ')}`,
        });
        return;
      }

      if (!subject.trim() || !message.trim()) {
        toast({
          variant: 'destructive',
          title: 'Missing Subject or Message',
          description: 'Please enter both subject and confirmation message.',
        });
        return;
      }

      finalTo = parsedTo.valid;
      finalCc = parsedCc.valid;
      setToEmails(finalTo);
      setToInput('');
      setCcEmails(finalCc);
      setCcInput('');
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/invoices/send-delivery-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceId: invoice.id,
          deliveryStatus: deliveryType,
          sendEmail,
          to: finalTo,
          cc: finalCc,
          subject: subject.trim(),
          message: message.trim(),
          trackingNote: trackingNote.trim(),
          updateJobSheet,
          operator: operator || undefined,
        }),
      });

      const result = await res.json();
      if (!res.ok || !result.success) {
        toast({
          variant: 'destructive',
          title: 'Failed',
          description: result.message || 'Could not update delivery status.',
        });
        return;
      }

      toast({
        title: deliveryType === 'Delivered' ? 'Marked as Delivered' : 'Marked as Dispatched',
        description: result.message,
      });
      onSuccess();
      onClose();
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: error instanceof Error ? error.message : 'Unexpected error occurred.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!invoice) return null;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {deliveryType === 'Delivered' ? (
              <PackageCheck className="h-5 w-5 text-emerald-600" />
            ) : (
              <Truck className="h-5 w-5 text-blue-600" />
            )}
            <span>Delivery / Dispatch Confirmation — {invoice.invoiceId}</span>
          </DialogTitle>
          <DialogDescription>
            Mark this order as Delivered or Dispatched and optionally email confirmation to {invoice.clientName}.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Status Selector */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleModeChange('Delivered')}
              className={cn(
                'flex items-center gap-3 rounded-xl border p-3 text-left transition-all',
                deliveryType === 'Delivered'
                  ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40 ring-1 ring-emerald-600'
                  : 'hover:bg-muted/40'
              )}
            >
              <PackageCheck className="h-5 w-5 text-emerald-600 shrink-0" />
              <div>
                <div className="text-sm font-bold">Delivered</div>
                <div className="text-[11px] text-muted-foreground">Order handed over / delivered</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleModeChange('Dispatched')}
              className={cn(
                'flex items-center gap-3 rounded-xl border p-3 text-left transition-all',
                deliveryType === 'Dispatched'
                  ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 ring-1 ring-blue-600'
                  : 'hover:bg-muted/40'
              )}
            >
              <Truck className="h-5 w-5 text-blue-600 shrink-0" />
              <div>
                <div className="text-sm font-bold">Dispatched</div>
                <div className="text-[11px] text-muted-foreground">Sent out with courier / post</div>
              </div>
            </button>
          </div>

          {smtpStatus && !smtpStatus.configured && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                SMTP is not configured in Admin yet. You can still use <strong>Mark Only (No Email)</strong>, or configure SMTP under Admin to send emails.
              </span>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="delivery-tracking" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Courier / Tracking / Collection Note (Optional)
            </Label>
            <Input
              id="delivery-tracking"
              value={trackingNote}
              onChange={(e) => handleTrackingChange(e.target.value)}
              placeholder="e.g. Royal Mail Tracked #GB123456 or Collected by customer"
              className="rounded-xl"
            />
          </div>

          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'compose' | 'preview')}>
            <TabsList className="grid grid-cols-2 w-full">
              <TabsTrigger value="compose" className="text-xs font-semibold">
                <Sparkles className="h-3.5 w-3.5 mr-1.5" />
                Compose Email
              </TabsTrigger>
              <TabsTrigger value="preview" className="text-xs font-semibold">
                <Eye className="h-3.5 w-3.5 mr-1.5" />
                Template Preview
              </TabsTrigger>
            </TabsList>

            <TabsContent value="compose" className="space-y-4 mt-4">
              <EmailChipsInput
                id="delivery-email-to"
                label="Recipient Email(s)"
                emails={toEmails}
                onChange={setToEmails}
                inputValue={toInput}
                onInputChange={setToInput}
                placeholder={toEmails.length === 0 ? 'Enter email and press Enter...' : 'Add another recipient...'}
                helperText={matchedContactInfo || 'Press Enter or comma to add multiple recipients.'}
              />

              {!showCc ? (
                <button
                  type="button"
                  onClick={() => setShowCc(true)}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  + Add CC recipients
                </button>
              ) : (
                <EmailChipsInput
                  id="delivery-email-cc"
                  label="CC Email(s)"
                  emails={ccEmails}
                  onChange={setCcEmails}
                  inputValue={ccInput}
                  onInputChange={setCcInput}
                  placeholder="Add CC email and press Enter..."
                />
              )}

              <div className="space-y-1.5">
                <Label htmlFor="delivery-subject" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Subject
                </Label>
                <Input
                  id="delivery-subject"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="rounded-xl"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="delivery-message" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Confirmation Message
                </Label>
                <Textarea
                  id="delivery-message"
                  rows={5}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="rounded-xl text-sm leading-relaxed"
                />
              </div>
            </TabsContent>

            <TabsContent value="preview" className="mt-4">
              <div className="rounded-xl border overflow-hidden bg-slate-100">
                <iframe
                  title="Delivery Email Preview"
                  srcDoc={previewHtml}
                  sandbox=""
                  className="w-full h-[380px] border-0 bg-slate-100"
                />
              </div>
            </TabsContent>
          </Tabs>

          {(invoice.jobSheetId || invoice.jobId) && (
            <div className="flex items-center space-x-2 rounded-xl border bg-muted/30 p-3">
              <Checkbox
                id="sync-js-delivery"
                checked={updateJobSheet}
                onCheckedChange={(v) => setUpdateJobSheet(Boolean(v))}
              />
              <label htmlFor="sync-js-delivery" className="text-xs text-muted-foreground cursor-pointer">
                {deliveryType === 'Delivered'
                  ? `Also mark linked Job Sheet (${invoice.jobId || 'Linked'}) status as Delivered & log history`
                  : `Log dispatch confirmation on linked Job Sheet (${invoice.jobId || 'Linked'}) history`}
              </label>
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-3 border-t">
            <Button type="button" variant="ghost" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => submitAction(false)}
              disabled={isSubmitting}
              className="rounded-xl"
            >
              <CheckCircle2 className="mr-2 h-4 w-4 text-emerald-600" />
              Mark Only (No Email)
            </Button>
            <Button
              type="button"
              onClick={() => submitAction(true)}
              disabled={isSubmitting || (smtpStatus ? !smtpStatus.configured : false)}
              className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
            >
              {isSubmitting ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Send className="mr-2 h-4 w-4" />
              )}
              Mark {deliveryType} & Send Email
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

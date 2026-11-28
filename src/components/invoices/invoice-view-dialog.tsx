'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  Loader2,
  Mail,
  Paperclip,
  Plus,
  Printer,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { InvoiceView } from './invoice-view';
import { exportToPdfA4, generatePdfBase64A4 } from '@/lib/pdf-utils';
import { getContacts } from '@/lib/server-actions-contacts';
import { getSmtpStatus } from '@/lib/server-actions-smtp';
import { buildDefaultInvoiceMessage, buildInvoiceEmailHtml } from '@/lib/email-templates';
import { useToast } from '@/hooks/use-toast';
import type { CompanyProfile, Contact, Invoice } from '@/lib/types';

type InvoiceViewDialogProps = {
  invoice: Invoice | null;
  companyProfiles: CompanyProfile[];
  isOpen: boolean;
  onClose: () => void;
  onEmailSent?: () => void;
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type EmailChipsInputProps = {
  id: string;
  label: string;
  emails: string[];
  onChange: (emails: string[]) => void;
  inputValue: string;
  onInputChange: (val: string) => void;
  placeholder: string;
  helperText?: string;
};

function EmailChipsInput({
  id,
  label,
  emails,
  onChange,
  inputValue,
  onInputChange,
  placeholder,
  helperText,
}: EmailChipsInputProps) {
  const [error, setError] = useState<string | null>(null);

  const commitTokens = (raw: string) => {
    const tokens = raw
      .split(/[\s,;]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    if (tokens.length === 0) return;

    const next = [...emails];
    const invalid: string[] = [];

    for (const token of tokens) {
      if (!EMAIL_REGEX.test(token)) {
        invalid.push(token);
      } else if (!next.some((e) => e.toLowerCase() === token.toLowerCase())) {
        next.push(token);
      }
    }

    onChange(next);
    if (invalid.length > 0) {
      setError(`Invalid email: ${invalid.join(', ')}`);
      onInputChange(invalid.join(' '));
    } else {
      setError(null);
      onInputChange('');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === 'Tab') {
      if (inputValue.trim()) {
        e.preventDefault();
        commitTokens(inputValue);
      }
    } else if (e.key === 'Backspace' && !inputValue && emails.length > 0) {
      onChange(emails.slice(0, -1));
    }
  };

  const removeEmail = (target: string) => {
    onChange(emails.filter((e) => e !== target));
  };

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
        {label}
      </Label>
      <div className="rounded-xl border bg-background p-2 focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-1 space-y-2">
        {emails.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {emails.map((email) => (
              <Badge
                key={email}
                variant="secondary"
                className="pl-2.5 pr-1 py-1 text-xs font-medium bg-indigo-50 text-indigo-800 border border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-800 flex items-center gap-1"
              >
                <span>{email}</span>
                <button
                  type="button"
                  onClick={() => removeEmail(email)}
                  className="rounded-full p-0.5 hover:bg-indigo-200/70 dark:hover:bg-indigo-800/70"
                  aria-label={`Remove ${email}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            ))}
          </div>
        )}
        <div className="flex items-center gap-1.5">
          <Input
            id={id}
            type="email"
            value={inputValue}
            onChange={(e) => {
              setError(null);
              onInputChange(e.target.value);
            }}
            onKeyDown={handleKeyDown}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData('text');
              if (/[\s,;]/.test(pasted)) {
                e.preventDefault();
                commitTokens(pasted);
              }
            }}
            placeholder={placeholder}
            className="border-0 shadow-none focus-visible:ring-0 h-8 px-1.5 text-sm"
          />
          {inputValue.trim() && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => commitTokens(inputValue)}
              className="h-7 px-2 text-xs text-indigo-600 hover:text-indigo-700 shrink-0"
            >
              <Plus className="h-3.5 w-3.5 mr-0.5" />
              Add
            </Button>
          )}
        </div>
      </div>
      {error && <p className="text-xs text-destructive font-medium">{error}</p>}
      {helperText && !error && <p className="text-[11px] text-muted-foreground">{helperText}</p>}
    </div>
  );
}

export function InvoiceViewDialog({
  invoice,
  companyProfiles,
  isOpen,
  onClose,
  onEmailSent,
}: InvoiceViewDialogProps) {
  const viewRef = React.useRef<HTMLDivElement>(null);
  const { toast } = useToast();

  const [isSaving, setIsSaving] = useState(false);
  const [isSending, setIsSending] = useState(false);

  // Contacts & SMTP status
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [contactsLoaded, setContactsLoaded] = useState(false);
  const [smtpStatus, setSmtpStatus] = useState<{
    configured: boolean;
    fromEmail: string;
    fromName: string;
    host: string;
  } | null>(null);

  // Email composer state
  const [toEmails, setToEmails] = useState<string[]>([]);
  const [toInput, setToInput] = useState('');
  const [showCc, setShowCc] = useState(false);
  const [ccEmails, setCcEmails] = useState<string[]>([]);
  const [ccInput, setCcInput] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [attachPdf, setAttachPdf] = useState(true);
  const [markAsSent, setMarkAsSent] = useState(true);
  const [matchedContactInfo, setMatchedContactInfo] = useState<string | null>(null);
  const [activeEmailTab, setActiveEmailTab] = useState<'compose' | 'preview'>('compose');

  const companyProfile = useMemo(
    () => (invoice ? companyProfiles.find((p) => p.id === invoice.companyProfileId) : undefined),
    [invoice, companyProfiles]
  );

  // Fetch contacts & SMTP status whenever dialog opens
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    Promise.all([getContacts(), getSmtpStatus()])
      .then(([contactList, smtp]) => {
        if (!active) return;
        setContacts(contactList);
        setContactsLoaded(true);
        setSmtpStatus(smtp);
      })
      .catch((err) => {
        console.error('Failed loading contacts or SMTP status:', err);
        if (active) setContactsLoaded(true);
      });

    return () => {
      active = false;
    };
  }, [isOpen]);

  // Reset & auto-populate email fields when invoice changes or contacts load
  useEffect(() => {
    if (!isOpen || !invoice) return;

    const senderTitle = companyProfile?.name || 'Print Today';
    setSubject(`Invoice ${invoice.invoiceId} from ${senderTitle}`);
    setMessage(buildDefaultInvoiceMessage(invoice, companyProfile));
    setAttachPdf(true);
    setMarkAsSent(invoice.status === 'Draft');
    setCcEmails([]);
    setCcInput('');
    setShowCc(false);
    setToInput('');
    setActiveEmailTab('compose');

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

  const previewHtml = useMemo(() => {
    if (!invoice) return '';
    return buildInvoiceEmailHtml({
      invoice,
      companyProfile,
      customMessage: message,
    });
  }, [invoice, companyProfile, message]);

  const handlePrint = () => {
    if (!viewRef.current) return;
    const printContent = viewRef.current.innerHTML;
    const printWindow = window.open('', '_blank', 'height=800,width=800');
    if (printWindow) {
      printWindow.document.write('<html><head><title>Print Invoice</title>');
      printWindow.document.write(`<style>
        @media print { 
            @page { size: A4; margin: 0; } 
            body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        } 
        body { font-family: sans-serif; }
        .invoice-view { width: 210mm; min-height: 297mm; margin: auto; padding: 2rem; background: white; color: black; }
        .grid { display: grid; } .gap-4 { gap: 1rem; } .gap-8 { gap: 2rem; } .mt-8 { margin-top: 2rem; } .mb-8 { margin-bottom: 2rem; }
        .flex { display: flex; } .justify-between { justify-content: space-between; } .items-start { align-items: flex-start; } .flex-col { flex-direction: column; }
        .text-right { text-align: right; } .text-sm { font-size: 0.875rem; } .text-xs { font-size: 0.75rem; } .text-lg { font-size: 1.125rem; } .text-2xl { font-size: 1.5rem; } .text-4xl { font-size: 2.25rem; }
        .font-bold { font-weight: 700; } .font-light { font-weight: 300; }
        .text-muted-foreground { color: #64748b; }
        .border-b { border-bottom-width: 1px; } .border-t { border-top-width: 1px; } .border-black { border-color: #000; } .pb-8 { padding-bottom: 2rem; }
        .bg-gray-50 { background-color: #f9fafb; } .border { border-style: solid; border-width: 1px; } .rounded-md { border-radius: 0.375rem; } .p-4 { padding: 1rem; } .mb-4 { margin-bottom: 1rem; } .mt-4 { margin-top: 1rem; } .pt-3 { padding-top: 0.75rem; } .text-center { text-align: center; } .tracking-wide { letter-spacing: 0.025em; }
        .whitespace-pre-wrap { white-space: pre-wrap; }
        table { width: 100%; border-collapse: collapse; } th { text-align: left; }
        thead th { border-bottom: 1px solid #000; padding: 0.5rem 0; }
        tbody tr td { border-bottom: 1px solid #e5e7eb; padding: 0.5rem 0; }
        tbody tr:last-child td { border-bottom: none; }
        .w-1\\/2 { width: 50%; } .w-full { width: 100%; }
        img { max-width: 150px; }
      </style>`);
      printWindow.document.write('</head><body>');
      printWindow.document.write(printContent);
      printWindow.document.write('</body></html>');
      printWindow.document.close();
      printWindow.focus();
      setTimeout(() => {
        printWindow.print();
        printWindow.close();
      }, 250);
    }
  };

  const handleSavePdf = async () => {
    if (!viewRef.current || !invoice) return;
    setIsSaving(true);
    try {
      const target = (viewRef.current.querySelector('#invoice-to-print') as HTMLElement) || viewRef.current;
      await exportToPdfA4(target, `Invoice-${invoice.invoiceId}.pdf`);
    } catch (err) {
      console.error('Failed to export PDF:', err);
      toast({ variant: 'destructive', title: 'Export Failed', description: 'Could not generate invoice PDF.' });
    } finally {
      setIsSaving(false);
    }
  };

  const parsePendingEmails = (list: string[], pendingInput: string): { valid: string[]; invalid: string[] } => {
    const merged = [...list];
    const invalid: string[] = [];
    const tokens = pendingInput
      .split(/[\s,;]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    for (const token of tokens) {
      if (!EMAIL_REGEX.test(token)) {
        invalid.push(token);
      } else if (!merged.some((e) => e.toLowerCase() === token.toLowerCase())) {
        merged.push(token);
      }
    }
    return { valid: merged, invalid };
  };

  const handleSendEmail = async () => {
    if (!invoice?.id) return;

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
        description: 'Please enter at least one recipient email address.',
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
        description: 'Please provide both an email subject and message.',
      });
      return;
    }

    // Commit any valid pending typed tokens into chips cleanly
    setToEmails(parsedTo.valid);
    setToInput('');
    setCcEmails(parsedCc.valid);
    setCcInput('');

    setIsSending(true);
    try {
      let pdfBase64: string | undefined;
      if (attachPdf && viewRef.current) {
        const target = (viewRef.current.querySelector('#invoice-to-print') as HTMLElement) || viewRef.current;
        pdfBase64 = await generatePdfBase64A4(target);
      }

      const response = await fetch('/api/invoices/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceId: invoice.id,
          to: parsedTo.valid,
          cc: parsedCc.valid,
          subject: subject.trim(),
          message: message.trim(),
          pdfBase64,
          markAsSent,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        toast({
          variant: 'destructive',
          title: 'Failed to Send Email',
          description: result.message || 'An error occurred while sending the invoice email.',
        });
        return;
      }

      toast({
        title: 'Invoice Emailed!',
        description: result.message,
      });

      if (result.statusUpdated) {
        onEmailSent?.();
      }
    } catch (error) {
      console.error('Error sending invoice email:', error);
      toast({
        variant: 'destructive',
        title: 'Error',
        description: error instanceof Error ? error.message : 'Unexpected network error.',
      });
    } finally {
      setIsSending(false);
    }
  };

  if (!invoice) return null;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-[1440px] w-[96vw] h-[92vh] p-0 flex flex-col overflow-hidden gap-0">
        <DialogHeader className="px-6 py-4 border-b bg-background shrink-0 flex flex-row items-center justify-between space-y-0">
          <div className="flex items-center gap-3">
            <DialogTitle className="text-lg font-bold">Invoice — {invoice.invoiceId}</DialogTitle>
            <Badge variant="outline" className="font-semibold">
              {invoice.status}
            </Badge>
          </div>
          <div className="flex items-center gap-2 pr-8">
            <Button type="button" variant="outline" size="sm" onClick={handlePrint}>
              <Printer className="mr-1.5 h-4 w-4" />
              Print
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={handleSavePdf} disabled={isSaving}>
              {isSaving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Download className="mr-1.5 h-4 w-4" />}
              Save PDF
            </Button>
          </div>
        </DialogHeader>

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* LEFT: Invoice Preview */}
          <div className="lg:col-span-7 bg-slate-200/80 dark:bg-slate-900/70 overflow-auto p-4 sm:p-6 border-b lg:border-b-0 lg:border-r">
            <div ref={viewRef} className="shadow-xl mx-auto w-fit bg-white">
              <InvoiceView invoice={invoice} companyProfile={companyProfile} />
            </div>
          </div>

          {/* RIGHT: Email Composer & Template Preview */}
          <div className="lg:col-span-5 flex flex-col min-h-0 bg-background overflow-y-auto">
            <div className="p-5 sm:p-6 space-y-4 flex-1 flex flex-col">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300">
                    <Mail className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="font-bold text-base leading-tight">Send Invoice by Email</h3>
                    <p className="text-xs text-muted-foreground">
                      {smtpStatus?.configured
                        ? `Sending via ${smtpStatus.fromEmail}`
                        : 'Configure SMTP in Admin to enable sending'}
                    </p>
                  </div>
                </div>
              </div>

              {smtpStatus && !smtpStatus.configured && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/80 dark:bg-rose-950/30 dark:border-rose-800/50 p-3 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>
                    SMTP is not configured yet. Go to <strong>Admin &rarr; SMTP Email Configuration</strong> to add your Microsoft 365 credentials.
                  </span>
                </div>
              )}

              <Tabs value={activeEmailTab} onValueChange={(v) => setActiveEmailTab(v as 'compose' | 'preview')} className="flex-1 flex flex-col">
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

                <TabsContent value="compose" className="space-y-4 mt-4 flex-1">
                  <EmailChipsInput
                    id="invoice-email-to"
                    label="Recipient Email(s)"
                    emails={toEmails}
                    onChange={setToEmails}
                    inputValue={toInput}
                    onInputChange={setToInput}
                    placeholder={toEmails.length === 0 ? 'Enter email and press Enter...' : 'Add another recipient...'}
                    helperText={
                      matchedContactInfo ||
                      'Press Enter or comma to add multiple recipients.'
                    }
                  />

                  {!showCc ? (
                    <button
                      type="button"
                      onClick={() => setShowCc(true)}
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                    >
                      + Add CC recipients
                    </button>
                  ) : (
                    <EmailChipsInput
                      id="invoice-email-cc"
                      label="CC Email(s)"
                      emails={ccEmails}
                      onChange={setCcEmails}
                      inputValue={ccInput}
                      onInputChange={setCcInput}
                      placeholder="Add CC email and press Enter..."
                    />
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="invoice-email-subject" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Subject
                    </Label>
                    <Input
                      id="invoice-email-subject"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Invoice subject..."
                      className="rounded-xl"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="invoice-email-message" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Message
                    </Label>
                    <Textarea
                      id="invoice-email-message"
                      rows={6}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      className="rounded-xl text-sm leading-relaxed"
                      placeholder="Write your message to the client..."
                    />
                  </div>

                  {/* Attachment & Status options */}
                  <div className="rounded-xl border bg-muted/30 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center space-x-2">
                        <Checkbox
                          id="attach-pdf"
                          checked={attachPdf}
                          onCheckedChange={(v) => setAttachPdf(Boolean(v))}
                        />
                        <label htmlFor="attach-pdf" className="text-xs font-medium flex items-center gap-1.5 cursor-pointer">
                          <Paperclip className="h-3.5 w-3.5 text-indigo-600" />
                          <span>Attach PDF ({`Invoice-${invoice.invoiceId}.pdf`})</span>
                        </label>
                      </div>
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    </div>

                    {invoice.status === 'Draft' && (
                      <div className="flex items-center space-x-2 pt-1 border-t border-border/60">
                        <Checkbox
                          id="mark-as-sent"
                          checked={markAsSent}
                          onCheckedChange={(v) => setMarkAsSent(Boolean(v))}
                        />
                        <label htmlFor="mark-as-sent" className="text-xs text-muted-foreground cursor-pointer">
                          Automatically update status from <strong>Draft</strong> to <strong>Sent</strong>
                        </label>
                      </div>
                    )}
                  </div>
                </TabsContent>

                <TabsContent value="preview" className="mt-4 flex-1 flex flex-col">
                  <div className="rounded-xl border overflow-hidden bg-slate-100 flex-1 min-h-[380px]">
                    <iframe
                      title="Invoice Email Template Preview"
                      srcDoc={previewHtml}
                      sandbox=""
                      className="w-full h-full min-h-[420px] border-0 bg-slate-100"
                    />
                  </div>
                </TabsContent>
              </Tabs>

              <div className="pt-3 border-t mt-auto">
                <Button
                  type="button"
                  onClick={handleSendEmail}
                  disabled={isSending || (smtpStatus ? !smtpStatus.configured : false)}
                  className="w-full h-11 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-md"
                >
                  {isSending ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      {attachPdf ? 'Generating PDF & Sending...' : 'Sending Email...'}
                    </>
                  ) : (
                    <>
                      <Send className="mr-2 h-4 w-4" />
                      Send Invoice Email
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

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
  Printer,
  Send,
  Sparkles,
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmailChipsInput, EMAIL_REGEX, parsePendingEmails } from '@/components/ui/email-chips-input';
import { QuotationView } from './quotation-view';
import { exportToPdfA4, generatePdfBase64A4 } from '@/lib/pdf-utils';
import { getContacts } from '@/lib/server-actions-contacts';
import { getSmtpStatus } from '@/lib/server-actions-smtp';
import { getCompanyProfiles } from '@/lib/server-actions-invoices';
import { buildDefaultQuotationMessage, buildQuotationEmailHtml } from '@/lib/email-templates';
import { useSession } from '@/components/auth/session-provider';
import { useToast } from '@/hooks/use-toast';
import type { CompanyProfile, Contact, Quotation } from '@/lib/types';

type QuotationViewDialogProps = {
  quotation: Quotation | null;
  companyProfiles?: CompanyProfile[];
  isOpen: boolean;
  onClose: () => void;
  onEmailSent?: () => void;
};

export function QuotationViewDialog({
  quotation,
  companyProfiles: propCompanyProfiles,
  isOpen,
  onClose,
  onEmailSent,
}: QuotationViewDialogProps) {
  const viewRef = React.useRef<HTMLDivElement>(null);
  const { toast } = useToast();
  const { operator } = useSession();

  const [isSaving, setIsSaving] = useState(false);
  const [isSending, setIsSending] = useState(false);

  const [fetchedProfiles, setFetchedProfiles] = useState<CompanyProfile[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [contactsLoaded, setContactsLoaded] = useState(false);
  const [smtpStatus, setSmtpStatus] = useState<{
    configured: boolean;
    fromEmail: string;
    fromName: string;
    host: string;
  } | null>(null);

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

  const profilesList = propCompanyProfiles && propCompanyProfiles.length > 0 ? propCompanyProfiles : fetchedProfiles;

  const companyProfile = useMemo(() => {
    if (!quotation?.companyProfileId) return null;
    return profilesList.find((p) => p.id === quotation.companyProfileId) || null;
  }, [quotation, profilesList]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const needsProfiles = !propCompanyProfiles || propCompanyProfiles.length === 0;
    Promise.all([
      getContacts(),
      getSmtpStatus(),
      needsProfiles ? getCompanyProfiles() : Promise.resolve([]),
    ])
      .then(([contactList, smtp, profiles]) => {
        if (!active) return;
        setContacts(contactList);
        setContactsLoaded(true);
        setSmtpStatus(smtp);
        if (needsProfiles && profiles.length > 0) {
          setFetchedProfiles(profiles);
        }
      })
      .catch((err) => {
        console.error('Failed loading quotation dialog dependencies:', err);
        if (active) setContactsLoaded(true);
      });

    return () => {
      active = false;
    };
  }, [isOpen, propCompanyProfiles]);

  useEffect(() => {
    if (!isOpen || !quotation) return;

    const senderTitle = companyProfile?.name || 'Print Today';
    const qNumber = quotation.quotationId || '';
    setSubject(`Quotation ${qNumber} from ${senderTitle}`);
    setMessage(buildDefaultQuotationMessage(quotation, companyProfile));
    setAttachPdf(true);
    setMarkAsSent(quotation.status === 'Hold' || quotation.status === 'WFR');
    setCcEmails([]);
    setCcInput('');
    setShowCc(false);
    setToInput('');
    setActiveEmailTab('compose');

    if (!contactsLoaded) return;

    const clientLower = (quotation.clientName || '').trim().toLowerCase();
    const companyLower = (quotation.companyName || '').trim().toLowerCase();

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
  }, [isOpen, quotation, companyProfile, contacts, contactsLoaded]);

  const previewHtml = useMemo(() => {
    if (!quotation) return '';
    return buildQuotationEmailHtml({
      quotation,
      companyProfile,
      customMessage: message,
    });
  }, [quotation, companyProfile, message]);

  const handlePrint = () => {
    if (!viewRef.current) return;
    const printContent = viewRef.current.innerHTML;
    const printWindow = window.open('', '_blank', 'height=800,width=800');
    if (printWindow) {
      printWindow.document.write(`<html><head><base href="${window.location.origin}/" /><title>Print Quotation</title>`);
      printWindow.document.write('<style>@media print { @page { size: A4; margin: 0; } body { margin: 1.5cm; } } body { font-family: sans-serif; } table { width: 100%; border-collapse: collapse; } th, td { border: 1px solid black; padding: 8px; text-align: left; } .grid { display: grid; } .grid-cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); } .grid-cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); } .gap-4 { gap: 1rem; } .mt-4 { margin-top: 1rem; } .p-2 { padding: 0.5rem; } .border { border: 1px solid black; } .font-bold { font-weight: bold; } .text-right { text-align: right; } .text-center { text-align: center; } .text-xs { font-size: 0.75rem; } .text-sm { font-size: 0.875rem; } .text-lg { font-size: 1.125rem; } .whitespace-pre-wrap { white-space: pre-wrap; } .min-h-\\[80px\\] { min-height: 80px; } .justify-between { justify-content: space-between; } .items-start { align-items: flex-start; } .items-center { align-items: center; } .pb-4 { padding-bottom: 1rem; } .border-b-2 { border-bottom-width: 2px; } .w-1\\/3 { width: 33.333333%; } .flex { display: flex; } .bg-gray-200 { background-color: #E5E7EB; } .w-\\[60\\%\\] { width: 60%; } .h-8 { height: 2rem; } .min-h-\\[297mm\\] { min-height: 297mm; } .mx-auto { margin-left: auto; margin-right: auto; } .w-\\[210mm\\] { width: 210mm; } .p-8 { padding: 2rem; } .border-black { border-color: #000; } .border-2 { border-width: 2px; } .text-2xl { font-size: 1.5rem; } .font-semibold { font-weight: 600; } .mb-1 { margin-bottom: 0.25rem; } .align-top { vertical-align: top; } .pt-1 { padding-top: 0.25rem; } .text-\\[10px\\] { font-size: 10px; } .border-t { border-top-width: 1px; } .pt-2 { padding-top: 0.5rem; } .mt-8 { margin-top: 2rem; } img { max-width: 200px; max-height: 60px; object-fit: contain; } </style>');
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
    if (!viewRef.current || !quotation) return;
    setIsSaving(true);
    try {
      const target = (viewRef.current.querySelector('#quotation-to-print') as HTMLElement) || viewRef.current;
      await exportToPdfA4(target, `Quotation-${quotation.quotationId}.pdf`);
    } catch (err) {
      console.error('Failed to export PDF:', err);
      toast({ variant: 'destructive', title: 'Export Failed', description: 'Could not generate quotation PDF.' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSendEmail = async () => {
    if (!quotation?.id) return;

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

    setToEmails(parsedTo.valid);
    setToInput('');
    setCcEmails(parsedCc.valid);
    setCcInput('');

    setIsSending(true);
    try {
      let pdfBase64: string | undefined;
      if (attachPdf && viewRef.current) {
        const target = (viewRef.current.querySelector('#quotation-to-print') as HTMLElement) || viewRef.current;
        pdfBase64 = await generatePdfBase64A4(target);
      }

      const response = await fetch('/api/quotations/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          quotationId: quotation.id,
          to: parsedTo.valid,
          cc: parsedCc.valid,
          subject: subject.trim(),
          message: message.trim(),
          pdfBase64,
          markAsSent,
          operator: operator || undefined,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        toast({
          variant: 'destructive',
          title: 'Failed to Send Email',
          description: result.message || 'An error occurred while sending the quotation email.',
        });
        return;
      }

      toast({
        title: 'Quotation Emailed!',
        description: result.message,
      });

      onEmailSent?.();
    } catch (error) {
      console.error('Error sending quotation email:', error);
      toast({
        variant: 'destructive',
        title: 'Error',
        description: error instanceof Error ? error.message : 'Unexpected network error.',
      });
    } finally {
      setIsSending(false);
    }
  };

  if (!quotation) return null;

  const docNum = quotation.quotationId || 'Quotation';
  const showStatusToggle = quotation.status === 'Hold' || quotation.status === 'WFR';

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-[1440px] w-[96vw] h-[92dvh] p-0 flex flex-col overflow-hidden gap-0">
        <DialogHeader className="px-4 sm:px-6 py-3 sm:py-4 border-b bg-background shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2 space-y-0">
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap pr-8 min-w-0">
            <DialogTitle className="text-base sm:text-lg font-bold truncate">Quotation — {docNum}</DialogTitle>
            <Badge variant="outline" className="font-semibold shrink-0">
              {quotation.status}
            </Badge>
            {companyProfile && (
              <Badge variant="secondary" className="font-semibold shrink-0">
                {companyProfile.name}
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2 sm:pr-8">
            <Button type="button" variant="outline" size="sm" onClick={handlePrint} className="min-h-[40px] sm:min-h-0 flex-1 sm:flex-initial">
              <Printer className="mr-1.5 h-4 w-4" />
              Print
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={handleSavePdf} disabled={isSaving} className="min-h-[40px] sm:min-h-0 flex-1 sm:flex-initial">
              {isSaving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Download className="mr-1.5 h-4 w-4" />}
              Save PDF
            </Button>
          </div>
        </DialogHeader>

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden">
          {/* LEFT: Quotation Preview */}
          <div className="lg:col-span-7 bg-slate-200/80 dark:bg-slate-900/70 overflow-auto p-3 sm:p-6 max-h-[42dvh] lg:max-h-none border-b lg:border-b-0 lg:border-r">
            <div ref={viewRef} className="shadow-xl mx-auto w-fit bg-white">
              <QuotationView quotation={quotation} companyProfile={companyProfile} />
            </div>
          </div>

          {/* RIGHT: Email Composer & Template Preview */}
          <div className="lg:col-span-5 flex flex-col min-h-0 bg-background lg:overflow-y-auto">
            <div className="p-5 sm:p-6 space-y-4 flex-1 flex flex-col">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300">
                    <Mail className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="font-bold text-base leading-tight">Send Quotation by Email</h3>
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
                    SMTP is not configured yet. Go to <strong>Admin &rarr; SMTP Email Configuration</strong> to add your email credentials.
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
                    id="quotation-email-to"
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
                      id="quotation-email-cc"
                      label="CC Email(s)"
                      emails={ccEmails}
                      onChange={setCcEmails}
                      inputValue={ccInput}
                      onInputChange={setCcInput}
                      placeholder="Add CC email and press Enter..."
                    />
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="quotation-email-subject" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Subject
                    </Label>
                    <Input
                      id="quotation-email-subject"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Quotation subject..."
                      className="rounded-xl"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="quotation-email-message" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Message
                    </Label>
                    <Textarea
                      id="quotation-email-message"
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
                          id="quotation-attach-pdf"
                          checked={attachPdf}
                          onCheckedChange={(v) => setAttachPdf(Boolean(v))}
                        />
                        <label htmlFor="quotation-attach-pdf" className="text-xs font-medium flex items-center gap-1.5 cursor-pointer">
                          <Paperclip className="h-3.5 w-3.5 text-indigo-600" />
                          <span>Attach PDF ({`Quotation-${docNum}.pdf`})</span>
                        </label>
                      </div>
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    </div>

                    {showStatusToggle && (
                      <div className="flex items-center space-x-2 pt-1 border-t border-border/60">
                        <Checkbox
                          id="quotation-mark-as-sent"
                          checked={markAsSent}
                          onCheckedChange={(v) => setMarkAsSent(Boolean(v))}
                        />
                        <label htmlFor="quotation-mark-as-sent" className="text-xs text-muted-foreground cursor-pointer">
                          Automatically update status from <strong>{quotation.status}</strong> to <strong>Sent</strong>
                        </label>
                      </div>
                    )}
                  </div>
                </TabsContent>

                <TabsContent value="preview" className="mt-4 flex-1 flex flex-col">
                  <div className="rounded-xl border overflow-hidden bg-slate-100 flex-1 min-h-[380px]">
                    <iframe
                      title="Quotation Email Template Preview"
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
                      Send Quotation Email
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

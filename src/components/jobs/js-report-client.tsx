
'use client';

import { useState, useTransition, useEffect, useCallback, useMemo } from 'react';
import { syncJobSheetsDelta, exportAllJobSheets, deleteJobSheet } from '@/lib/server-actions-jobs';
import { getJobSheetLinkedSummary, type LinkedRecordSummary } from '@/lib/server-actions-cascade-delete';
import { getCompanyProfiles } from '@/lib/server-actions-invoices';
import { InvoiceForm } from '@/components/invoices/invoice-form';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Loader2, Search, Download, Filter, RefreshCw, AlertTriangle } from 'lucide-react';
import {
  getPersistentCache,
  setPersistentCache,
  mergeDeltaItems,
  patchPersistentList,
  invalidateCache,
} from '@/lib/client-cache';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import type { JobSheet, JobSheetStatus, PaymentStatus, Operator, CompanyProfile, Transaction } from '@/lib/types';
import { jobSheetStatus, paymentStatuses } from '@/lib/types';
import { useSession } from '@/components/auth/session-provider';
import { useDebounce } from '@/hooks/use-debounce';
import { JobSheetsTable } from './job-sheets-table';
import { JobSheetForm } from './job-sheet-form';
import { JobSheetViewDialog } from './job-sheet-view-dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { exportToCsv } from '@/lib/utils';
import { PaymentDialog } from './payment-dialog';
import { ReceiptDialog } from '../transactions/receipt-dialog';
import { Label } from '../ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { JobSheetHistoryDialog } from './job-sheet-history-dialog';
import { MobileFilterSheet } from '@/components/mobile/mobile-filter-sheet';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { JobSheetPrintDialog } from './job-sheet-print-dialog';
import { DeliveryNoteDialog } from './delivery-note-dialog';

export function JsReportClient() {
  const { operators: dynamicOperators } = useSession();
  const [searchTerm, setSearchTerm] = useState('');
  const [jobStatusFilter, setJobStatusFilter] = useState<JobSheetStatus | 'all'>('all');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<PaymentStatus | 'all'>('all');
  const [operatorFilter, setOperatorFilter] = useState<Operator | 'all'>('all');
  const [allJobSheets, setAllJobSheets] = useState<JobSheet[]>([]);
  const [isSearching, startSearchTransition] = useTransition();
  const [isExporting, startExportTransition] = useTransition();
  const [jobSheetToEdit, setJobSheetToEdit] = useState<JobSheet | null>(null);
  const [jobSheetToView, setJobSheetToView] = useState<JobSheet | null>(null);
  const [jobSheetToPrint, setJobSheetToPrint] = useState<JobSheet | null>(null);
  const [jobSheetToPay, setJobSheetToPay] = useState<JobSheet | null>(null);
  const [jobSheetToDelete, setJobSheetToDelete] = useState<JobSheet | null>(null);
  const [jobSheetToViewHistory, setJobSheetToViewHistory] = useState<JobSheet | null>(null);
  const [jobSheetForDN, setJobSheetForDN] = useState<JobSheet | null>(null);
  const [jobSheetToInvoice, setJobSheetToInvoice] = useState<JobSheet | null>(null);
  const [companyProfiles, setCompanyProfiles] = useState<CompanyProfile[]>([]);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [lastTransaction, setLastTransaction] = useState<Transaction | null>(null);
  const [isPinDialogOpen, setIsPinDialogOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [linkedSummary, setLinkedSummary] = useState<LinkedRecordSummary | null>(null);
  const [loadingLinkedSummary, setLoadingLinkedSummary] = useState(false);
  const [cascadeDelete, setCascadeDelete] = useState(true);

  useEffect(() => {
    getCompanyProfiles().then(setCompanyProfiles);
  }, []);

  const { toast } = useToast();
  const debouncedSearchTerm = useDebounce(searchTerm, 300);

  const fetchJobSheets = useCallback((mode: 'auto' | 'delta' | 'full' = 'auto') => {
    startSearchTransition(async () => {
      const cached = mode === 'full' ? null : await getPersistentCache<JobSheet[]>('job_sheets_all');
      if (cached && mode !== 'full') {
        setAllJobSheets(cached.data);
      }

      // Skip delta check on 'auto' if synced within the last 30 seconds
      if (cached && mode === 'auto' && Date.now() - cached.timestamp < 30 * 1000) {
        return;
      }

      const res = await syncJobSheetsDelta(cached ? cached.lastSyncMs : undefined);
      const nextList =
        res.mode === 'full' || !cached
          ? res.items
          : mergeDeltaItems(cached.data, res.items, res.deletedIds);

      await setPersistentCache('job_sheets_all', nextList, res.serverTimeMs);
      setAllJobSheets(nextList);
    });
  }, []);

  useEffect(() => {
    fetchJobSheets('auto');
  }, [fetchJobSheets]);

  const results = useMemo(() => {
    let list = allJobSheets;

    if (jobStatusFilter !== 'all') {
      list = list.filter(js => js.status === jobStatusFilter);
    }
    if (paymentStatusFilter !== 'all') {
      list = list.filter(js => js.paymentStatus === paymentStatusFilter);
    }
    if (operatorFilter !== 'all') {
      list = list.filter(js => js.operator === operatorFilter);
    }

    if (debouncedSearchTerm) {
      const lowerTerm = debouncedSearchTerm.toLowerCase().trim();
      const tokens = lowerTerm.split(/[\s,.-]+/).filter(Boolean);
      list = list.filter((js) => {
        const jobIdLower = (js.jobId || '').toLowerCase();
        const clientLower = (js.clientName || '').toLowerCase();
        const companyLower = (js.companyName || '').toLowerCase();
        const detailsLower = (js.clientDetails || '').toLowerCase();
        const irLower = (js.irNumber || '').toLowerCase();
        const invoiceLower = (js.invoiceNumber || '').toLowerCase();
        const noteLower = (js.specialNote || '').toLowerCase();
        const tidLower = (js.tid || '').toLowerCase();
        const itemsText = (js.jobItems || [])
          .map(item => item.description || '')
          .join(' ')
          .toLowerCase();

        const combinedText = `${jobIdLower} ${clientLower} ${companyLower} ${detailsLower} ${irLower} ${invoiceLower} ${noteLower} ${tidLower} ${itemsText}`;
        return tokens.every(token => combinedText.includes(token));
      });
    }

    return [...list].sort((a, b) => {
      const timeA = a.date ? new Date(a.date).getTime() : 0;
      const timeB = b.date ? new Date(b.date).getTime() : 0;
      if (timeA !== timeB) return timeB - timeA;
      const numA = parseInt((a.jobId || '').replace(/\D/g, '') || '0', 10);
      const numB = parseInt((b.jobId || '').replace(/\D/g, '') || '0', 10);
      return numB - numA;
    });
  }, [allJobSheets, jobStatusFilter, paymentStatusFilter, operatorFilter, debouncedSearchTerm]);

  const handleExport = () => {
    startExportTransition(async () => {
      if (results.length === 0) {
        toast({ variant: 'destructive', title: 'Nothing to Export', description: 'No job sheets match the current filters.' });
        return;
      }
      
      const dataToExport = await exportAllJobSheets(
          debouncedSearchTerm,
          jobStatusFilter === 'all' ? undefined : jobStatusFilter,
          paymentStatusFilter === 'all' ? undefined : paymentStatusFilter,
          operatorFilter === 'all' ? undefined : operatorFilter
      );

      if (dataToExport.length > 0) {
        exportToCsv(`job-sheets-report_${new Date().toISOString().split('T')[0]}.csv`, dataToExport);
        toast({ title: 'Success', description: 'Job sheets exported successfully.' });
      } else {
        toast({ variant: 'destructive', title: 'Nothing to Export', description: 'No job sheets found to export.' });
      }
    });
  };

  const handleEdit = (jobSheet: JobSheet) => {
    setJobSheetToEdit(jobSheet);
    setIsEditDialogOpen(true);
  };
  
  const handleView = (jobSheet: JobSheet) => {
    setJobSheetToView(jobSheet);
  };

  const handlePrint = (jobSheet: JobSheet) => {
    setJobSheetToPrint(jobSheet);
  };
  
  const handleDeliveryNote = (jobSheet: JobSheet) => {
    setJobSheetForDN(jobSheet);
  };

  const handleViewHistory = (jobSheet: JobSheet) => {
    setJobSheetToViewHistory(jobSheet);
  };
  
  const handlePay = (jobSheet: JobSheet) => {
    setJobSheetToPay(jobSheet);
  };

  const handleDeleteRequest = (jobSheet: JobSheet) => {
    setJobSheetToDelete(jobSheet);
    setCascadeDelete(true);
    setLinkedSummary(null);
    setPin('');
    setIsPinDialogOpen(true);
  };

  useEffect(() => {
    let cancelled = false;
    if (!isPinDialogOpen || !jobSheetToDelete?.id) {
      setLoadingLinkedSummary(false);
      return;
    }

    setLoadingLinkedSummary(true);
    getJobSheetLinkedSummary(jobSheetToDelete.id)
      .then((summary) => {
        if (!cancelled) setLinkedSummary(summary);
      })
      .catch(() => {
        if (!cancelled) setLinkedSummary(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingLinkedSummary(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isPinDialogOpen, jobSheetToDelete?.id]);

  const hasLinkedRecordsForJobSheet = Boolean(
    linkedSummary &&
      (linkedSummary.invoices.length > 0 ||
        linkedSummary.transactions.length > 0 ||
        linkedSummary.stripeFeeExpenses.length > 0)
  );

  const confirmDelete = async () => {
    if (!jobSheetToDelete?.id || isDeleting) return;
    setIsDeleting(true);
    const result = await deleteJobSheet(jobSheetToDelete.id, { cascade: cascadeDelete });
    setIsDeleting(false);
    if (result.success) {
      const deletedId = jobSheetToDelete.id;
      toast({ title: 'Success', description: result.message || 'Job Sheet deleted.' });
      setAllJobSheets((prev) => prev.filter((js) => js.id !== deletedId));
      await patchPersistentList<JobSheet>('job_sheets_all', (items) =>
        items.filter((js) => js.id !== deletedId)
      );
      invalidateCache('transactions_all');
      setIsPinDialogOpen(false);
      setJobSheetToDelete(null);
      setPin('');
      setLinkedSummary(null);
    } else {
      toast({ variant: 'destructive', title: 'Error', description: result.message });
    }
  };
  
  const handlePinSubmit = () => {
    const adminOps = dynamicOperators.filter(op => op.id === 'PTITAdmin' || op.isAdmin);
    const isValidPin =
      adminOps.length > 0
        ? adminOps.some(op => op.pin === pin)
        : pin === '5206';

    if (!isValidPin) {
        toast({ variant: 'destructive', title: 'Incorrect PIN', description: 'The admin PIN you entered is incorrect.' });
        setPin('');
        return;
    }
    confirmDelete();
  };

  const handleUpdate = () => {
    setIsEditDialogOpen(false);
    setJobSheetToEdit(null);
    fetchJobSheets('delta');
  };
  
  const handlePaymentSuccess = (transaction: Transaction) => {
    setJobSheetToPay(null);
    setLastTransaction(transaction);
    toast({ title: 'Success', description: `Payment recorded. Transaction ID: ${transaction.transactionId}` });
    invalidateCache('transactions_all');
    fetchJobSheets('delta');
  };

  const jobStatusFilters: (JobSheetStatus | 'all')[] = ['all', ...jobSheetStatus];
  const paymentStatusFilters: (PaymentStatus | 'all')[] = ['all', ...paymentStatuses];
  const operatorFilters: (string | 'all')[] = ['all', ...dynamicOperators.map(op => op.id)];


  return (
    <>
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="sm:max-w-4xl p-0 flex flex-col h-full max-h-[90vh]">
          <DialogHeader className="p-6 pb-4">
            <DialogTitle>Edit Job Sheet {jobSheetToEdit?.jobId}</DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto px-6 pb-6">
             <JobSheetForm
                onJobSheetAdded={handleUpdate}
                jobSheetToEdit={jobSheetToEdit}
              />
          </div>
        </DialogContent>
      </Dialog>

      <JobSheetViewDialog
        jobSheet={jobSheetToView}
        isOpen={!!jobSheetToView}
        onClose={() => setJobSheetToView(null)}
        onCreateInvoice={(js) => setJobSheetToInvoice(js)}
      />

      <Dialog open={!!jobSheetToInvoice} onOpenChange={(open) => { if (!open) setJobSheetToInvoice(null); }}>
        <DialogContent className="sm:max-w-4xl p-0 flex flex-col h-full max-h-[90vh]">
          <DialogHeader className="p-6 pb-4">
            <DialogTitle>Make Invoice from Job Sheet {jobSheetToInvoice?.jobId}</DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto px-6 pb-6">
            {jobSheetToInvoice && (
              <InvoiceForm
                companyProfiles={companyProfiles}
                jobSheetToInvoice={jobSheetToInvoice}
                onSuccess={() => {
                  const jobId = jobSheetToInvoice.jobId;
                  setJobSheetToInvoice(null);
                  toast({ title: 'Success', description: `Invoice created from Job Sheet ${jobId}.` });
                  fetchJobSheets('delta');
                }}
                onCancel={() => setJobSheetToInvoice(null)}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>

      <JobSheetPrintDialog
        jobSheet={jobSheetToPrint}
        isOpen={!!jobSheetToPrint}
        onClose={() => setJobSheetToPrint(null)}
      />

      <DeliveryNoteDialog
        jobSheet={jobSheetForDN}
        isOpen={!!jobSheetForDN}
        onClose={() => setJobSheetForDN(null)}
      />

       <JobSheetHistoryDialog
        jobSheet={jobSheetToViewHistory}
        isOpen={!!jobSheetToViewHistory}
        onClose={() => setJobSheetToViewHistory(null)}
      />

       <PaymentDialog
        jobSheet={jobSheetToPay}
        isOpen={!!jobSheetToPay}
        onClose={() => setJobSheetToPay(null)}
        onPaymentSuccess={handlePaymentSuccess}
      />
      
      <ReceiptDialog
        transaction={lastTransaction}
        isOpen={!!lastTransaction}
        onClose={() => setLastTransaction(null)}
      />

       <Dialog
         open={isPinDialogOpen}
         onOpenChange={(open) => {
           if (!open && !isDeleting) {
             setJobSheetToDelete(null);
             setPin('');
             setLinkedSummary(null);
             setIsPinDialogOpen(false);
           }
         }}
       >
        <DialogContent className="w-[95vw] sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Delete Job Sheet {jobSheetToDelete?.jobId}</DialogTitle>
            <DialogDescription>
              Review linked records below and enter an admin PIN to confirm deletion.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-sm">
            {loadingLinkedSummary ? (
              <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-3 text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                <span>Checking linked Invoices &amp; payment transactions...</span>
              </div>
            ) : linkedSummary && (hasLinkedRecordsForJobSheet || linkedSummary.quotationId) ? (
              <div className="space-y-2.5 rounded-lg border bg-muted/30 p-3">
                <p className="font-medium text-foreground">Linked Records Found:</p>
                <ul className="space-y-1.5 text-xs text-muted-foreground">
                  {linkedSummary.invoices.length > 0 && (
                    <li>
                      <span className="font-semibold text-foreground">
                        Invoice(s) ({linkedSummary.invoices.length}):
                      </span>{' '}
                      {linkedSummary.invoices
                        .map((inv) => `${inv.invoiceId} (£${inv.totalAmount.toFixed(2)}, ${inv.status})`)
                        .join(', ')}
                    </li>
                  )}
                  {linkedSummary.transactions.length > 0 && (
                    <li>
                      <span className="font-semibold text-foreground">
                        Transactions ({linkedSummary.transactions.length}):
                      </span>{' '}
                      {linkedSummary.transactions
                        .map((t) => `${t.transactionId} (£${t.paidAmount.toFixed(2)}, ${t.paymentMethod})`)
                        .join(', ')}
                    </li>
                  )}
                  {linkedSummary.stripeFeeExpenses.length > 0 && (
                    <li>
                      <span className="font-semibold text-foreground">
                        Stripe Fee Expenses ({linkedSummary.stripeFeeExpenses.length}):
                      </span>{' '}
                      {linkedSummary.stripeFeeExpenses
                        .map((e) => `${e.exId} (£${e.totalAmount.toFixed(2)})`)
                        .join(', ')}
                    </li>
                  )}
                  {linkedSummary.quotationId && (
                    <li>
                      <span className="font-semibold text-foreground">Quotation:</span> {linkedSummary.quotationId}{' '}
                      (will be unlocked back to <strong>Hold</strong> so it can be edited or re-converted)
                    </li>
                  )}
                </ul>

                {linkedSummary.hasStripePayments && (
                  <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                      Includes Stripe payment(s). Deleting POS records does <strong>not</strong> refund the customer in Stripe — issue any refund directly in your Stripe Dashboard.
                    </span>
                  </div>
                )}

                {hasLinkedRecordsForJobSheet && (
                  <label
                    htmlFor="js-report-cascade-delete"
                    className="flex items-start gap-3 rounded-md border bg-background p-3 cursor-pointer min-h-[44px]"
                  >
                    <Checkbox
                      id="js-report-cascade-delete"
                      checked={cascadeDelete}
                      onCheckedChange={(checked) => setCascadeDelete(Boolean(checked))}
                      className="mt-0.5"
                    />
                    <div className="space-y-0.5 leading-snug">
                      <Label htmlFor="js-report-cascade-delete" className="cursor-pointer font-medium text-foreground">
                        Also delete linked Invoice(s), all Transaction(s), and Stripe fee expense(s)
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        {cascadeDelete
                          ? 'Full cascade: cleans up the Job Sheet and every linked Invoice/Payment in one step.'
                          : 'Job Sheet only: linked Invoice(s) and Transaction(s) will remain in the system.'}
                      </p>
                    </div>
                  </label>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                No linked invoices or transactions were found for this job sheet.
              </p>
            )}

            <div className="space-y-2 pt-1">
              <Label htmlFor="pin">Admin PIN</Label>
              <Input
                id="pin"
                type="password"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !isDeleting && !loadingLinkedSummary) {
                    handlePinSubmit();
                  }
                }}
                className="min-h-[44px]"
                autoFocus
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="ghost"
              onClick={() => setIsPinDialogOpen(false)}
              disabled={isDeleting}
              className="min-h-[44px]"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handlePinSubmit}
              disabled={isDeleting || loadingLinkedSummary}
              className="min-h-[44px]"
            >
              {isDeleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {cascadeDelete && hasLinkedRecordsForJobSheet
                ? 'Confirm & Delete All Linked'
                : 'Confirm & Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      
      <Card>
        <CardContent className="p-3.5 sm:p-4 space-y-4">
          <div className="flex items-center gap-2 min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Search Job ID, client, description..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 min-h-[44px] md:h-10 rounded-xl"
              />
            </div>

            <MobileFilterSheet
              title="Filter Job Sheets"
              activeCount={
                (operatorFilter !== 'all' ? 1 : 0) +
                (jobStatusFilter !== 'all' ? 1 : 0) +
                (paymentStatusFilter !== 'all' ? 1 : 0)
              }
              onClear={() => {
                setOperatorFilter('all');
                setJobStatusFilter('all');
                setPaymentStatusFilter('all');
              }}
            >
              <div className="space-y-2">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Operator</Label>
                <Select value={operatorFilter} onValueChange={(v) => setOperatorFilter(v as Operator | 'all')}>
                  <SelectTrigger className="min-h-[44px] rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {operatorFilters.map((op) => (
                      <SelectItem key={op} value={op}>{op}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Job Status</Label>
                <Select value={jobStatusFilter} onValueChange={(v) => setJobStatusFilter(v as JobSheetStatus | 'all')}>
                  <SelectTrigger className="min-h-[44px] rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {jobStatusFilters.map((status) => (
                      <SelectItem key={status} value={status}>{status}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Payment Status</Label>
                <Select value={paymentStatusFilter} onValueChange={(v) => setPaymentStatusFilter(v as PaymentStatus | 'all')}>
                  <SelectTrigger className="min-h-[44px] rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {paymentStatusFilters.map((status) => (
                      <SelectItem key={status} value={status}>{status}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button onClick={handleExport} disabled={isExporting} variant="outline" className="w-full min-h-[44px] rounded-xl">
                {isExporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                Export as CSV
              </Button>
            </MobileFilterSheet>

            <Button onClick={handleExport} disabled={isExporting} variant="outline" className="hidden md:inline-flex shrink-0">
              {isExporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
              Export as CSV
            </Button>
            <Button
              onClick={(e) => {
                const full = e.shiftKey;
                fetchJobSheets(full ? 'full' : 'delta');
                toast({
                  title: full ? 'Full Sync Started' : 'Synced',
                  description: full
                    ? 'Reloading all job sheets from database.'
                    : 'Synced latest job sheet changes (Shift+Click for full reload).',
                });
              }}
              disabled={isSearching}
              variant="outline"
              size="icon"
              title="Sync latest changes (Shift+Click for full reload)"
              className="min-h-[44px] min-w-[44px] md:h-10 md:w-10 shrink-0 rounded-xl"
            >
              <RefreshCw className={`h-4 w-4 ${isSearching ? 'animate-spin' : ''}`} />
            </Button>
          </div>
          
          <div className="hidden md:flex flex-wrap items-center gap-4">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="w-full sm:w-auto">
                      <Filter className="mr-2 h-4 w-4" />
                      <span>Operator: <span className="font-semibold capitalize">{operatorFilter}</span></span>
                  </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                  <DropdownMenuLabel>Operator</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuRadioGroup value={operatorFilter} onValueChange={(v) => setOperatorFilter(v as Operator | 'all')}>
                      {operatorFilters.map((op) => (
                          <DropdownMenuRadioItem key={op} value={op} className="capitalize">
                              {op}
                          </DropdownMenuRadioItem>
                      ))}
                  </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="w-full sm:w-auto">
                      <Filter className="mr-2 h-4 w-4" />
                      <span>Job Status: <span className="font-semibold capitalize">{jobStatusFilter}</span></span>
                  </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                  <DropdownMenuLabel>Job Status</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuRadioGroup value={jobStatusFilter} onValueChange={(v) => setJobStatusFilter(v as JobSheetStatus | 'all')}>
                      {jobStatusFilters.map((status) => (
                          <DropdownMenuRadioItem key={status} value={status} className="capitalize">
                              {status}
                          </DropdownMenuRadioItem>
                      ))}
                  </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="w-full sm:w-auto">
                      <Filter className="mr-2 h-4 w-4" />
                      <span>Payment Status: <span className="font-semibold capitalize">{paymentStatusFilter}</span></span>
                  </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                  <DropdownMenuLabel>Payment Status</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuRadioGroup value={paymentStatusFilter} onValueChange={(v) => setPaymentStatusFilter(v as PaymentStatus | 'all')}>
                      {paymentStatusFilters.map((status) => (
                          <DropdownMenuRadioItem key={status} value={status} className="capitalize">
                              {status}
                          </DropdownMenuRadioItem>
                      ))}
                  </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {isSearching && results.length === 0 ? (
            <div className="flex justify-center items-center p-10">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : (
            <div className={isSearching ? "opacity-50 pointer-events-none transition-opacity" : ""}>
              <JobSheetsTable
                jobSheets={results}
                onEdit={handleEdit}
                onView={handleView}
                onDelete={handleDeleteRequest}
                onPay={handlePay}
                onViewHistory={handleViewHistory}
                onPrint={handlePrint}
                onDeliveryNote={handleDeliveryNote}
                onCreateInvoice={(js) => setJobSheetToInvoice(js)}
              />
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}

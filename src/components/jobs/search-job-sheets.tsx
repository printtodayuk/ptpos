
'use client';
import { useState, useTransition, useEffect, useCallback } from 'react';
import { searchJobSheets, deleteJobSheet, addTransactionFromJobSheet } from '@/lib/server-actions-jobs';
import { getJobSheetLinkedSummary, type LinkedRecordSummary } from '@/lib/server-actions-cascade-delete';
import { getCompanyProfiles } from '@/lib/server-actions-invoices';
import { invalidateCache } from '@/lib/client-cache';
import { InvoiceForm } from '@/components/invoices/invoice-form';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Loader2, Search, AlertTriangle } from 'lucide-react';
import type { JobSheet, CompanyProfile, Transaction } from '@/lib/types';
import { useDebounce } from '@/hooks/use-debounce';
import { JobSheetForm } from './job-sheet-form';
import { JobSheetsTable } from './job-sheets-table';
import { JobSheetViewDialog } from './job-sheet-view-dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { PaymentDialog } from './payment-dialog';
import { ReceiptDialog } from '../transactions/receipt-dialog';
import { Button } from '../ui/button';
import { Label } from '../ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { useSession } from '@/components/auth/session-provider';
import { JobSheetHistoryDialog } from './job-sheet-history-dialog';
import { JobSheetPrintDialog } from './job-sheet-print-dialog';
import { DeliveryNoteDialog } from './delivery-note-dialog';

type SearchJobSheetsProps = {
  onJobSheetUpdated: () => void;
};

export function SearchJobSheets({ onJobSheetUpdated }: SearchJobSheetsProps) {
  const { operators: dynamicOperators } = useSession();
  const [searchTerm, setSearchTerm] = useState('');
  const [results, setResults] = useState<JobSheet[]>([]);
  const [isSearching, startSearchTransition] = useTransition();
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

  const performSearch = useCallback((term: string) => {
    startSearchTransition(async () => {
      const allResults = await searchJobSheets(term);
      const sorted = [...allResults].sort((a, b) => {
        const timeA = a.date ? new Date(a.date).getTime() : 0;
        const timeB = b.date ? new Date(b.date).getTime() : 0;
        if (timeA !== timeB) return timeB - timeA;
        const numA = parseInt((a.jobId || '').replace(/\D/g, '') || '0', 10);
        const numB = parseInt((b.jobId || '').replace(/\D/g, '') || '0', 10);
        return numB - numA;
      });
      setResults(sorted);
    });
  }, []);

  useEffect(() => {
    performSearch(debouncedSearchTerm);
  }, [debouncedSearchTerm, performSearch]);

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
      toast({ title: 'Success', description: result.message || 'Job Sheet deleted.' });
      invalidateCache('job_sheets_all');
      invalidateCache('transactions_all');
      performSearch(debouncedSearchTerm);
      onJobSheetUpdated();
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
    onJobSheetUpdated();
    performSearch(debouncedSearchTerm);
  };

  const handlePaymentSuccess = (transaction: Transaction) => {
    setJobSheetToPay(null);
    setLastTransaction(transaction);
    toast({ title: 'Success', description: `Payment recorded. Transaction ID: ${transaction.transactionId}` });
    performSearch(debouncedSearchTerm);
  }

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
                  invalidateCache('job_sheets_all');
                  performSearch(debouncedSearchTerm);
                  onJobSheetUpdated();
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
                    htmlFor="search-js-cascade-delete"
                    className="flex items-start gap-3 rounded-md border bg-background p-3 cursor-pointer min-h-[44px]"
                  >
                    <Checkbox
                      id="search-js-cascade-delete"
                      checked={cascadeDelete}
                      onCheckedChange={(checked) => setCascadeDelete(Boolean(checked))}
                      className="mt-0.5"
                    />
                    <div className="space-y-0.5 leading-snug">
                      <Label htmlFor="search-js-cascade-delete" className="cursor-pointer font-medium text-foreground">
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
              <Label htmlFor="search-js-pin">Admin PIN</Label>
              <Input
                id="search-js-pin"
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
        <CardHeader>
          <CardTitle>Search Job Sheets</CardTitle>
          <CardDescription>
            Search by Job ID, client name, or job description.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2 mb-4">
            <Search className="h-5 w-5 text-muted-foreground" />
            <Input
              type="text"
              placeholder="e.g. JID0001, John Doe, Flyer Design..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full"
            />
          </div>
          {isSearching ? (
            <div className="flex justify-center items-center p-10">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : (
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
          )}
        </CardContent>
      </Card>
    </>
  );
}

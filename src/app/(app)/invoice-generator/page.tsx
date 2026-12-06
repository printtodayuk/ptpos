'use client';

import { useState, useEffect, useTransition, useMemo } from 'react';
import { Plus, Loader2, AlertTriangle } from 'lucide-react';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { InvoiceForm } from '@/components/invoices/invoice-form';
import { InvoicesTable } from '@/components/invoices/invoices-table';
import { InvoiceViewDialog } from '@/components/invoices/invoice-view-dialog';
import { DeliveryEmailDialog } from '@/components/invoices/delivery-email-dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { FeatureGuard } from '@/components/features/feature-guard';
import { getPersistentCache, setPersistentCache, invalidateCache } from '@/lib/client-cache';

import { getCompanyProfiles, deleteInvoice } from '@/lib/server-actions-invoices';
import { getInvoiceLinkedSummary, type LinkedRecordSummary } from '@/lib/server-actions-cascade-delete';
import type { CompanyProfile, Invoice } from '@/lib/types';

export default function InvoicesPage() {
  const [profiles, setProfiles] = useState<CompanyProfile[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [isLoading, startLoading] = useTransition();
  const { toast } = useToast();

  const [isInvoiceDialogOpen, setIsInvoiceDialogOpen] = useState(false);

  const [invoiceToEdit, setInvoiceToEdit] = useState<Invoice | null>(null);
  const [invoiceToView, setInvoiceToView] = useState<Invoice | null>(null);
  const [invoiceForDelivery, setInvoiceForDelivery] = useState<Invoice | null>(null);
  const [invoiceToDelete, setInvoiceToDelete] = useState<Invoice | null>(null);
  const [linkedSummary, setLinkedSummary] = useState<LinkedRecordSummary | null>(null);
  const [loadingLinkedSummary, setLoadingLinkedSummary] = useState(false);
  const [cascadeDelete, setCascadeDelete] = useState(false);
  const [isDeletingInvoice, setIsDeletingInvoice] = useState(false);

  const fetchProfiles = () => {
    startLoading(async () => {
      const cached = await getPersistentCache<CompanyProfile[]>('company_profiles_all');
      if (cached && Date.now() - cached.timestamp < 10 * 60 * 1000) {
        setProfiles(cached.data);
        return;
      }
      const profilesData = await getCompanyProfiles();
      await setPersistentCache('company_profiles_all', profilesData);
      setProfiles(profilesData);
    });
  };

  useEffect(() => {
    fetchProfiles();

    // Single live listener (removed duplicate getInvoices() call that doubled reads on every load/save)
    const q = query(collection(db, 'invoices'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const liveInvoices = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          ...data,
          id: d.id,
          date: data.date?.toDate ? data.date.toDate().toISOString() : data.date,
          dueDate: data.dueDate?.toDate ? data.dueDate.toDate().toISOString() : data.dueDate,
          createdAt: data.createdAt?.toDate
            ? data.createdAt.toDate().toISOString()
            : data.createdAt
            ? String(data.createdAt)
            : null,
        } as Invoice;
      });
      setInvoices(liveInvoices);
    });

    return () => unsubscribe();
  }, []);

  const liveInvoiceToView = useMemo(() => {
    if (!invoiceToView) return null;
    return invoices.find((inv) => inv.id === invoiceToView.id) || invoiceToView;
  }, [invoices, invoiceToView]);

  const handleInvoiceSaved = () => {
    setIsInvoiceDialogOpen(false);
    setInvoiceToEdit(null);
    toast({ title: 'Success', description: 'Invoice saved.' });
  };

  const handleEditInvoice = (invoice: Invoice) => {
    setInvoiceToEdit(invoice);
    setIsInvoiceDialogOpen(true);
  };

  const handleViewInvoice = (invoice: Invoice) => {
    setInvoiceToView(invoice);
  };

  useEffect(() => {
    let cancelled = false;
    setCascadeDelete(false);
    setLinkedSummary(null);

    if (!invoiceToDelete?.id) {
      setLoadingLinkedSummary(false);
      return;
    }

    setLoadingLinkedSummary(true);
    getInvoiceLinkedSummary(invoiceToDelete.id)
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
  }, [invoiceToDelete?.id]);

  const hasLinkedRecordsForInvoice = Boolean(
    linkedSummary &&
      (linkedSummary.jobId ||
        linkedSummary.transactions.length > 0 ||
        linkedSummary.stripeFeeExpenses.length > 0)
  );

  const handleDeleteInvoice = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (!invoiceToDelete?.id || isDeletingInvoice) return;
    setIsDeletingInvoice(true);
    const result = await deleteInvoice(invoiceToDelete.id, { cascade: cascadeDelete });
    setIsDeletingInvoice(false);
    if (result.success) {
      toast({ title: 'Success', description: result.message || 'Invoice deleted.' });
      invalidateCache('job_sheets_all');
      if (cascadeDelete) {
        invalidateCache('transactions_all');
      }
      setInvoiceToDelete(null);
    } else {
      toast({ variant: 'destructive', title: 'Error', description: result.message });
    }
  };

  return (
    <FeatureGuard featureKey="createInvoice">
      <div className="flex flex-col gap-6">
        <Dialog open={isInvoiceDialogOpen} onOpenChange={setIsInvoiceDialogOpen}>
          <DialogContent className="sm:max-w-4xl p-0 flex flex-col h-full max-h-[90vh]">
            <DialogHeader className="p-6 pb-4">
              <DialogTitle>{invoiceToEdit ? 'Edit' : 'Create'} Invoice</DialogTitle>
            </DialogHeader>
            <div className="flex-1 overflow-y-auto px-6 pb-6">
              <InvoiceForm
                companyProfiles={profiles}
                invoiceToEdit={invoiceToEdit}
                onSuccess={handleInvoiceSaved}
                onCancel={() => setIsInvoiceDialogOpen(false)}
              />
            </div>
          </DialogContent>
        </Dialog>

        <InvoiceViewDialog
          invoice={liveInvoiceToView}
          companyProfiles={profiles}
          isOpen={!!liveInvoiceToView}
          onClose={() => setInvoiceToView(null)}
          onEmailSent={() => {}}
        />

        <DeliveryEmailDialog
          invoice={invoiceForDelivery}
          companyProfiles={profiles}
          isOpen={!!invoiceForDelivery}
          onClose={() => setInvoiceForDelivery(null)}
          onSuccess={() => {}}
        />

        <AlertDialog
          open={!!invoiceToDelete}
          onOpenChange={(open) => {
            if (!open && !isDeletingInvoice) setInvoiceToDelete(null);
          }}
        >
          <AlertDialogContent className="w-[95vw] sm:max-w-lg max-h-[90vh] overflow-y-auto">
            <AlertDialogHeader>
              <AlertDialogTitle>Delete Invoice {invoiceToDelete?.invoiceId}?</AlertDialogTitle>
              <AlertDialogDescription>
                Choose whether to delete only this invoice or also remove all linked records in one step.
              </AlertDialogDescription>
            </AlertDialogHeader>

            <div className="space-y-3 py-2 text-sm">
              {loadingLinkedSummary ? (
                <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-3 text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                  <span>Checking linked Job Sheet &amp; payment transactions...</span>
                </div>
              ) : hasLinkedRecordsForInvoice && linkedSummary ? (
                <div className="space-y-2.5 rounded-lg border bg-muted/30 p-3">
                  <p className="font-medium text-foreground">Linked Records Found:</p>
                  <ul className="space-y-1.5 text-xs text-muted-foreground">
                    {linkedSummary.jobId && (
                      <li>
                        <span className="font-semibold text-foreground">Job Sheet:</span> {linkedSummary.jobId}
                        {linkedSummary.quotationId ? ` (unlocks Quotation ${linkedSummary.quotationId} to Hold if deleted)` : ''}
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
                  </ul>

                  {linkedSummary.hasStripePayments && (
                    <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>
                        This invoice has Stripe payment(s). Deleting POS records does <strong>not</strong> refund the customer in Stripe — issue refunds directly in your Stripe Dashboard.
                      </span>
                    </div>
                  )}

                  <label
                    htmlFor="invoice-cascade-delete"
                    className="flex items-start gap-3 rounded-md border bg-background p-3 cursor-pointer min-h-[44px]"
                  >
                    <Checkbox
                      id="invoice-cascade-delete"
                      checked={cascadeDelete}
                      onCheckedChange={(checked) => setCascadeDelete(Boolean(checked))}
                      className="mt-0.5"
                    />
                    <div className="space-y-0.5 leading-snug">
                      <Label htmlFor="invoice-cascade-delete" className="cursor-pointer font-medium text-foreground">
                        Also delete linked Job Sheet, all Transaction(s), and Stripe fee expense(s)
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        {cascadeDelete
                          ? 'Full cascade: deletes this invoice AND all linked records listed above.'
                          : 'Safe default: deletes only this invoice and keeps the linked Job Sheet & payment history intact.'}
                      </p>
                    </div>
                  </label>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No linked Job Sheet or payment transactions were found for this invoice.
                </p>
              )}
            </div>

            <AlertDialogFooter className="gap-2 sm:gap-0">
              <AlertDialogCancel disabled={isDeletingInvoice} className="min-h-[44px]">
                Cancel
              </AlertDialogCancel>
              <AlertDialogAction
                onClick={handleDeleteInvoice}
                disabled={isDeletingInvoice || loadingLinkedSummary}
                className="min-h-[44px] bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {isDeletingInvoice && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {cascadeDelete && hasLinkedRecordsForInvoice
                  ? 'Delete Invoice + Linked Records'
                  : 'Delete Invoice Only'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <CardHeader className="p-0">
          <CardTitle>Invoices</CardTitle>
          <CardDescription>Create, manage, email, and track delivery status for invoices.</CardDescription>
        </CardHeader>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>All Invoices</CardTitle>
              <CardDescription>
                Prices, payments, due amounts, and Paid/Partially Paid status sync automatically with linked Job Sheets.
              </CardDescription>
            </div>
            <Button
              onClick={() => {
                setInvoiceToEdit(null);
                setIsInvoiceDialogOpen(true);
              }}
              disabled={profiles.length === 0}
            >
              <Plus className="mr-2 h-4 w-4" /> Create Invoice
            </Button>
          </CardHeader>
          <CardContent>
            {isLoading && invoices.length === 0 ? (
              <div className="flex justify-center p-10">
                <Loader2 className="h-8 w-8 animate-spin" />
              </div>
            ) : (
              <InvoicesTable
                invoices={invoices}
                companyProfiles={profiles}
                onEdit={handleEditInvoice}
                onDelete={setInvoiceToDelete}
                onView={handleViewInvoice}
                onDeliveryEmail={setInvoiceForDelivery}
                onStatusChange={() => {}}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </FeatureGuard>
  );
}

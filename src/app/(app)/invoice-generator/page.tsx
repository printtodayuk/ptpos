'use client';

import { useState, useEffect, useTransition, useMemo } from 'react';
import { Plus, Loader2 } from 'lucide-react';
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
import { FeatureGuard } from '@/components/features/feature-guard';

import { getCompanyProfiles, getInvoices, deleteInvoice } from '@/lib/server-actions-invoices';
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

  const fetchData = () => {
    startLoading(async () => {
      const [profilesData, invoicesData] = await Promise.all([
        getCompanyProfiles(),
        getInvoices(),
      ]);
      setProfiles(profilesData);
      setInvoices(invoicesData);
    });
  };

  useEffect(() => {
    fetchData();

    // Live listener so changes to linked JIDs (prices, payments, status, delivery) reflect immediately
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
    fetchData();
  };

  const handleEditInvoice = (invoice: Invoice) => {
    setInvoiceToEdit(invoice);
    setIsInvoiceDialogOpen(true);
  };

  const handleViewInvoice = (invoice: Invoice) => {
    setInvoiceToView(invoice);
  };

  const handleDeleteInvoice = async () => {
    if (!invoiceToDelete) return;
    const result = await deleteInvoice(invoiceToDelete.id!);
    if (result.success) {
      toast({ title: 'Success', description: 'Invoice deleted.' });
      fetchData();
    } else {
      toast({ variant: 'destructive', title: 'Error', description: result.message });
    }
    setInvoiceToDelete(null);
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
          onEmailSent={fetchData}
        />

        <DeliveryEmailDialog
          invoice={invoiceForDelivery}
          companyProfiles={profiles}
          isOpen={!!invoiceForDelivery}
          onClose={() => setInvoiceForDelivery(null)}
          onSuccess={fetchData}
        />

        <AlertDialog open={!!invoiceToDelete} onOpenChange={() => setInvoiceToDelete(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
              <AlertDialogDescription>
                This will permanently delete invoice <span className="font-bold">{invoiceToDelete?.invoiceId}</span>.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={handleDeleteInvoice}>Continue</AlertDialogAction>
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
                onStatusChange={fetchData}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </FeatureGuard>
  );
}

'use client';

import React, { useEffect, useState } from 'react';
import { Loader2, Save, Truck } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { saveSupplier } from '@/lib/server-actions-suppliers';
import type { Supplier } from '@/lib/types';

type SupplierFormDialogProps = {
  isOpen: boolean;
  onClose: () => void;
  supplierToEdit?: Supplier | null;
  onSaved: (saved?: Supplier) => void;
};

export function SupplierFormDialog({
  isOpen,
  onClose,
  supplierToEdit,
  onSaved,
}: SupplierFormDialogProps) {
  const { toast } = useToast();
  const isEdit = !!supplierToEdit?.id;

  const [supplierName, setSupplierName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [website, setWebsite] = useState('');
  const [vatNumber, setVatNumber] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (supplierToEdit) {
      setSupplierName(supplierToEdit.supplierName || '');
      setContactPerson(supplierToEdit.contactPerson || '');
      setPhone(supplierToEdit.phone || '');
      setEmail(supplierToEdit.email || '');
      setAddress(supplierToEdit.address || '');
      setWebsite(supplierToEdit.website || '');
      setVatNumber(supplierToEdit.vatNumber || '');
      setAccountNumber(supplierToEdit.accountNumber || '');
      setNotes(supplierToEdit.notes || '');
    } else {
      setSupplierName('');
      setContactPerson('');
      setPhone('');
      setEmail('');
      setAddress('');
      setWebsite('');
      setVatNumber('');
      setAccountNumber('');
      setNotes('');
    }
  }, [isOpen, supplierToEdit]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierName.trim()) {
      toast({
        variant: 'destructive',
        title: 'Supplier Name Required',
        description: 'Please enter the supplier company name.',
      });
      return;
    }

    setIsSaving(true);
    const res = await saveSupplier({
      id: supplierToEdit?.id,
      supplierName: supplierName.trim(),
      contactPerson: contactPerson.trim(),
      phone: phone.trim(),
      email: email.trim(),
      address: address.trim(),
      website: website.trim(),
      vatNumber: vatNumber.trim(),
      accountNumber: accountNumber.trim(),
      notes: notes.trim() || null,
    });
    setIsSaving(false);

    if (res.success) {
      toast({ title: isEdit ? 'Supplier Updated' : 'Supplier Added', description: res.message });
      onSaved(res.supplier);
      onClose();
    } else {
      toast({ variant: 'destructive', title: 'Error', description: res.message });
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-lg w-[95vw] max-h-[92dvh] p-0 flex flex-col overflow-hidden gap-0">
        <DialogHeader className="px-4 sm:px-6 py-3.5 border-b bg-background shrink-0">
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-bold pr-8">
            <Truck className="h-5 w-5 text-indigo-600 shrink-0" />
            <span>{isEdit ? 'Edit Supplier' : 'Add New Supplier'}</span>
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Supplier Name *
                </Label>
                <Input
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="e.g. Antalis Paper UK Ltd"
                  className="rounded-xl min-h-[44px]"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Contact Person
                </Label>
                <Input
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                  placeholder="Account manager / contact"
                  className="rounded-xl min-h-[44px]"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Phone
                </Label>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+44 ..."
                  className="rounded-xl min-h-[44px]"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Email
                </Label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="orders@supplier.com"
                  className="rounded-xl min-h-[44px]"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Website
                </Label>
                <Input
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://supplier.com"
                  className="rounded-xl min-h-[44px]"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Account Number
                </Label>
                <Input
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder="Customer/Acc Ref #"
                  className="rounded-xl min-h-[44px]"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  VAT Number
                </Label>
                <Input
                  value={vatNumber}
                  onChange={(e) => setVatNumber(e.target.value)}
                  placeholder="GB..."
                  className="rounded-xl min-h-[44px]"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Address
                </Label>
                <Textarea
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Supplier billing / warehouse address"
                  className="rounded-xl text-sm"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Notes
                </Label>
                <Textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Payment terms, lead time, bank details..."
                  className="rounded-xl text-sm"
                />
              </div>
            </div>
          </div>

          <div className="px-4 sm:px-6 py-3.5 border-t bg-background shrink-0 flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSaving}
              className="min-h-[44px] rounded-xl"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isSaving}
              className="flex-1 min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
            >
              {isSaving ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Save className="mr-2 h-4 w-4" />
              )}
              {isEdit ? 'Update Supplier' : 'Save Supplier'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

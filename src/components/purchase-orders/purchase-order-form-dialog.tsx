'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { enGB } from 'date-fns/locale';
import {
  Calendar as CalendarIcon,
  Check,
  ChevronsUpDown,
  ClipboardList,
  Loader2,
  Plus,
  PlusCircle,
  Save,
  Search,
  Trash2,
  Truck,
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { useSession } from '@/components/auth/session-provider';
import { savePurchaseOrder } from '@/lib/server-actions-purchase-orders';
import { SupplierFormDialog } from '@/components/contacts/supplier-form-dialog';
import type { CompanyProfile, PurchaseOrder, PurchaseOrderItem, Supplier } from '@/lib/types';

type PurchaseOrderFormDialogProps = {
  isOpen: boolean;
  onClose: () => void;
  companyProfiles: CompanyProfile[];
  suppliers?: Supplier[];
  defaultCompanyId?: string;
  poToEdit?: PurchaseOrder | null;
  onSaved: () => void;
  onSuppliersUpdated?: () => void;
};

const emptyItem = (): PurchaseOrderItem => ({
  item: '',
  description: '',
  quantity: 1,
});

export function PurchaseOrderFormDialog({
  isOpen,
  onClose,
  companyProfiles,
  suppliers = [],
  defaultCompanyId,
  poToEdit,
  onSaved,
  onSuppliersUpdated,
}: PurchaseOrderFormDialogProps) {
  const { toast } = useToast();
  const { operator } = useSession();
  const isEdit = !!poToEdit?.id;

  const [poDate, setPoDate] = useState<Date>(new Date());
  const [companyProfileId, setCompanyProfileId] = useState('');
  const [supplierId, setSupplierId] = useState<string | null>(null);
  const [supplierName, setSupplierName] = useState('');
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [supplierQuery, setSupplierQuery] = useState('');
  const [isNewSupplierOpen, setIsNewSupplierOpen] = useState(false);
  const [purpose, setPurpose] = useState('');
  const [description, setDescription] = useState('');
  const [items, setItems] = useState<PurchaseOrderItem[]>([emptyItem()]);
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    setSupplierOpen(false);
    setSupplierQuery('');
    if (poToEdit) {
      setPoDate(new Date(poToEdit.poDate));
      setCompanyProfileId(poToEdit.companyProfileId || companyProfiles[0]?.id || '');
      setSupplierId(poToEdit.supplierId || null);
      setSupplierName(poToEdit.supplierName || '');
      setPurpose(poToEdit.purpose || '');
      setDescription(poToEdit.description || '');
      setItems(
        poToEdit.items && poToEdit.items.length > 0
          ? poToEdit.items.map((it) => ({
              item: it.item || '',
              description: it.description || '',
              quantity: Number(it.quantity) || 1,
            }))
          : [emptyItem()]
      );
      setNotes(poToEdit.notes || '');
    } else {
      setPoDate(new Date());
      setCompanyProfileId(defaultCompanyId || companyProfiles[0]?.id || '');
      setSupplierId(null);
      setSupplierName('');
      setPurpose('');
      setDescription('');
      setItems([emptyItem()]);
      setNotes('');
    }
  }, [isOpen, poToEdit, defaultCompanyId, companyProfiles]);

  const linkedSupplier = useMemo(
    () =>
      suppliers.find((s) => (supplierId ? s.id === supplierId : s.supplierName === supplierName)) ||
      null,
    [suppliers, supplierId, supplierName]
  );

  const filteredSuppliers = useMemo(() => {
    const q = supplierQuery.toLowerCase().trim();
    if (!q) return suppliers;
    return suppliers.filter(
      (s) =>
        s.supplierName.toLowerCase().includes(q) ||
        (s.contactPerson || '').toLowerCase().includes(q) ||
        (s.phone || '').toLowerCase().includes(q) ||
        (s.email || '').toLowerCase().includes(q)
    );
  }, [suppliers, supplierQuery]);

  const handleItemChange = (
    index: number,
    field: keyof PurchaseOrderItem,
    value: string | number
  ) => {
    setItems((prev) =>
      prev.map((row, idx) =>
        idx === index
          ? {
              ...row,
              [field]: field === 'quantity' ? Math.max(1, Number(value) || 1) : value,
            }
          : row
      )
    );
  };

  const addItemRow = () => {
    setItems((prev) => [...prev, emptyItem()]);
  };

  const removeItemRow = (index: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const selectedCompany = companyProfiles.find((p) => p.id === companyProfileId);
    if (!selectedCompany) {
      toast({
        variant: 'destructive',
        title: 'Company Required',
        description: 'Please select a company profile.',
      });
      return;
    }

    if (!supplierName.trim()) {
      toast({
        variant: 'destructive',
        title: 'Supplier Required',
        description: 'Please enter the supplier name.',
      });
      return;
    }

    if (!purpose.trim()) {
      toast({
        variant: 'destructive',
        title: 'Purpose Required',
        description: 'Please specify the purpose of this purchase order.',
      });
      return;
    }

    const cleanedItems = items
      .map((it) => ({
        item: it.item.trim(),
        description: (it.description || '').trim(),
        quantity: Math.max(1, Number(it.quantity) || 1),
      }))
      .filter((it) => it.item.length > 0);

    if (cleanedItems.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Item Required',
        description: 'Please enter at least one item name and quantity.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await savePurchaseOrder({
        id: poToEdit?.id,
        poNumber: poToEdit?.poNumber,
        poDate,
        companyProfileId: selectedCompany.id!,
        companyName: selectedCompany.name,
        supplierId: supplierId || linkedSupplier?.id || null,
        supplierName: supplierName.trim(),
        purpose: purpose.trim(),
        description: description.trim(),
        items: cleanedItems,
        status: poToEdit?.status || 'Issued',
        issuedBy: poToEdit?.issuedBy || operator || 'System',
        approvedBy: poToEdit?.approvedBy || null,
        purchasedBy: poToEdit?.purchasedBy || null,
        linkedExpenseId: poToEdit?.linkedExpenseId || null,
        linkedExId: poToEdit?.linkedExId || null,
        notes: notes.trim() || null,
      });

      if (!res.success) {
        toast({
          variant: 'destructive',
          title: 'Failed to Save PO',
          description: res.message,
        });
        return;
      }

      toast({
        title: isEdit ? 'Purchase Order Updated' : 'Purchase Order Issued',
        description: `${res.purchaseOrder?.poNumber || ''} — ${selectedCompany.name} (${supplierName.trim()})`,
      });
      onSaved();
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

  return (
    <>
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-3xl w-[96vw] max-h-[92dvh] p-0 flex flex-col overflow-hidden gap-0">
        <DialogHeader className="px-4 sm:px-6 py-3.5 sm:py-4 border-b bg-background shrink-0">
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-bold pr-8">
            <ClipboardList className="h-5 w-5 text-indigo-600 shrink-0" />
            <span className="truncate">
              {isEdit ? `Edit Purchase Order ${poToEdit?.poNumber || ''}` : 'Issue Purchase Order'}
            </span>
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Issue Date */}
              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  PO Date
                </Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className={cn(
                        'w-full justify-start text-left font-normal rounded-xl min-h-[44px]',
                        !poDate && 'text-muted-foreground'
                      )}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4 text-indigo-600 shrink-0" />
                      {poDate ? format(poDate, 'dd/MM/yyyy', { locale: enGB }) : 'Pick a date'}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      selected={poDate}
                      onSelect={(d) => d && setPoDate(d)}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
              </div>

              {/* Company Profile */}
              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Company Profile
                </Label>
                <Select value={companyProfileId} onValueChange={setCompanyProfileId}>
                  <SelectTrigger className="rounded-xl min-h-[44px] font-medium">
                    <SelectValue placeholder="Select company profile" />
                  </SelectTrigger>
                  <SelectContent>
                    {companyProfiles.map((profile) => (
                      <SelectItem key={profile.id} value={profile.id!}>
                        {profile.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Supplier Selector (Linked to Contacts -> Suppliers) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Supplier
                  </Label>
                  <button
                    type="button"
                    onClick={() => setIsNewSupplierOpen(true)}
                    className="text-[11px] font-bold text-indigo-600 hover:underline inline-flex items-center gap-0.5"
                  >
                    <Plus className="h-3 w-3" /> New Supplier
                  </button>
                </div>

                <Popover open={supplierOpen} onOpenChange={setSupplierOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      role="combobox"
                      aria-expanded={supplierOpen}
                      className="w-full justify-between rounded-xl min-h-[44px] font-medium text-left"
                    >
                      <span className="truncate flex items-center gap-2">
                        <Truck className="h-4 w-4 text-indigo-600 shrink-0" />
                        {supplierName ? (
                          <span className="truncate font-semibold">{supplierName}</span>
                        ) : (
                          <span className="text-muted-foreground">Select or search supplier...</span>
                        )}
                      </span>
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-[min(90vw,360px)] p-0 rounded-xl shadow-xl">
                    <div className="p-2 border-b space-y-2">
                      <div className="relative">
                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                          value={supplierQuery}
                          onChange={(e) => setSupplierQuery(e.target.value)}
                          placeholder="Search supplier or contact..."
                          className="pl-8 min-h-[40px] rounded-lg"
                          autoFocus
                        />
                      </div>
                    </div>
                    <div className="max-h-56 overflow-y-auto p-1.5 space-y-1">
                      {filteredSuppliers.map((sup) => {
                        const selected = supplierId === sup.id || supplierName === sup.supplierName;
                        return (
                          <button
                            key={sup.id}
                            type="button"
                            onClick={() => {
                              setSupplierId(sup.id || null);
                              setSupplierName(sup.supplierName);
                              setSupplierOpen(false);
                              setSupplierQuery('');
                            }}
                            className={cn(
                              'w-full text-left rounded-lg p-2.5 text-xs transition-colors flex flex-col gap-0.5',
                              selected ? 'bg-indigo-50 dark:bg-indigo-950/60' : 'hover:bg-muted/60'
                            )}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold flex items-center gap-1.5 truncate">
                                <Check
                                  className={cn(
                                    'h-3.5 w-3.5 text-indigo-600 shrink-0',
                                    selected ? 'opacity-100' : 'opacity-0'
                                  )}
                                />
                                {sup.supplierName}
                              </span>
                              {sup.accountNumber && (
                                <Badge variant="outline" className="text-[10px] font-mono shrink-0">
                                  {sup.accountNumber}
                                </Badge>
                              )}
                            </div>
                            {(sup.contactPerson || sup.phone) && (
                              <span className="pl-5 text-[11px] text-muted-foreground truncate">
                                {[sup.contactPerson, sup.phone].filter(Boolean).join(' • ')}
                              </span>
                            )}
                          </button>
                        );
                      })}

                      {supplierQuery.trim() &&
                        !filteredSuppliers.some(
                          (s) => s.supplierName.toLowerCase() === supplierQuery.trim().toLowerCase()
                        ) && (
                          <button
                            type="button"
                            onClick={() => {
                              setSupplierId(null);
                              setSupplierName(supplierQuery.trim());
                              setSupplierOpen(false);
                              setSupplierQuery('');
                            }}
                            className="w-full text-left rounded-lg p-2.5 text-xs text-indigo-700 bg-indigo-50/50 hover:bg-indigo-100/60 font-semibold"
                          >
                            Use &ldquo;{supplierQuery.trim()}&rdquo; directly
                          </button>
                        )}

                      {filteredSuppliers.length === 0 && !supplierQuery.trim() && (
                        <div className="py-5 text-center text-xs text-muted-foreground">
                          No suppliers saved yet. Click &ldquo;New Supplier&rdquo; to add one.
                        </div>
                      )}
                    </div>
                    <div className="p-2 border-t bg-muted/20">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setSupplierOpen(false);
                          setIsNewSupplierOpen(true);
                        }}
                        className="w-full min-h-[38px] rounded-lg text-xs font-semibold text-indigo-700 border-indigo-200"
                      >
                        <Plus className="mr-1.5 h-3.5 w-3.5" /> Add New Supplier to Directory
                      </Button>
                    </div>
                  </PopoverContent>
                </Popover>

                {linkedSupplier && (
                  <p className="text-[11px] text-muted-foreground truncate px-0.5">
                    {[linkedSupplier.contactPerson, linkedSupplier.phone, linkedSupplier.email]
                      .filter(Boolean)
                      .join(' • ') || 'Linked from Suppliers directory'}
                  </p>
                )}
              </div>

              {/* Purpose */}
              <div className="space-y-1.5">
                <Label htmlFor="po-purpose" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Purpose
                </Label>
                <Input
                  id="po-purpose"
                  placeholder="e.g. Stock replenishment, JID-1042 material"
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  className="rounded-xl min-h-[44px]"
                  required
                />
              </div>
            </div>

            {/* Overall Description */}
            <div className="space-y-1.5">
              <Label htmlFor="po-description" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Description
              </Label>
              <Textarea
                id="po-description"
                rows={2}
                placeholder="Overall purchase order details or specifications..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="rounded-xl text-sm"
              />
            </div>

            {/* Line Items */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Purchase Items
                </Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addItemRow}
                  className="rounded-xl min-h-[40px] px-3 font-semibold"
                >
                  <PlusCircle className="mr-1.5 h-4 w-4 text-indigo-600" />
                  Add Item
                </Button>
              </div>

              <div className="space-y-3">
                {items.map((row, idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl border bg-muted/20 p-3 sm:p-3.5 space-y-2.5"
                  >
                    <div className="grid grid-cols-4 md:grid-cols-12 gap-2.5 items-end">
                      <div className="col-span-4 md:col-span-5 space-y-1">
                        <Label className="text-[11px] font-semibold text-muted-foreground">
                          Item {items.length > 1 ? `#${idx + 1}` : 'Name'}
                        </Label>
                        <Input
                          placeholder="e.g. 350gsm Silk A3"
                          value={row.item}
                          onChange={(e) => handleItemChange(idx, 'item', e.target.value)}
                          className="rounded-xl min-h-[44px] bg-background"
                          required
                        />
                      </div>

                      <div className="col-span-4 md:col-span-4 space-y-1">
                        <Label className="text-[11px] font-semibold text-muted-foreground">
                          Item Description
                        </Label>
                        <Input
                          placeholder="Size / colour / spec"
                          value={row.description || ''}
                          onChange={(e) => handleItemChange(idx, 'description', e.target.value)}
                          className="rounded-xl min-h-[44px] bg-background"
                        />
                      </div>

                      <div className="col-span-3 md:col-span-2 space-y-1">
                        <Label className="text-[11px] font-semibold text-muted-foreground">
                          Qty
                        </Label>
                        <Input
                          type="number"
                          min={1}
                          value={row.quantity}
                          onChange={(e) => handleItemChange(idx, 'quantity', e.target.value)}
                          className="rounded-xl min-h-[44px] bg-background font-semibold text-center"
                          required
                        />
                      </div>

                      <div className="col-span-1 md:col-span-1 flex justify-end">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          disabled={items.length <= 1}
                          onClick={() => removeItemRow(idx)}
                          className="min-h-[44px] min-w-[44px] rounded-xl text-destructive disabled:opacity-30"
                          title="Remove item"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Optional Notes */}
            <div className="space-y-1.5">
              <Label htmlFor="po-notes" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Internal Notes (Optional)
              </Label>
              <Textarea
                id="po-notes"
                rows={2}
                placeholder="Urgency, delivery instructions, etc."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="rounded-xl text-sm"
              />
            </div>
          </div>

          <div className="px-4 sm:px-6 py-3.5 border-t bg-background shrink-0 flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-xl min-h-[44px]"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-md"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving Purchase Order...
                </>
              ) : (
                <>
                  <Save className="mr-2 h-4 w-4" />
                  {isEdit ? 'Update Purchase Order' : 'Issue Purchase Order'}
                </>
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>

    <SupplierFormDialog
      isOpen={isNewSupplierOpen}
      onClose={() => setIsNewSupplierOpen(false)}
      onSaved={(saved) => {
        if (saved) {
          setSupplierId(saved.id || null);
          setSupplierName(saved.supplierName);
        }
        onSuppliersUpdated?.();
      }}
    />
    </>
  );
}

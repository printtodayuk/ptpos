'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { enGB } from 'date-fns/locale';
import {
  Calendar as CalendarIcon,
  Check,
  ChevronsUpDown,
  ClipboardList,
  FileCheck2,
  Loader2,
  Lock,
  Receipt,
  Save,
  Search,
  Trash2,
  Upload,
  X,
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
import { saveExpense } from '@/lib/server-actions-expenses';
import { ExpenseA4Preview } from './expense-a4-preview';
import type { CompanyProfile, Expense, ExpenseVatMode, PurchaseOrder } from '@/lib/types';

type ExpenseFormDialogProps = {
  isOpen: boolean;
  onClose: () => void;
  companyProfiles: CompanyProfile[];
  purchaseOrders?: PurchaseOrder[];
  defaultCompanyId?: string;
  defaultPurchaseOrderId?: string | null;
  expenseToEdit?: Expense | null;
  onSaved: () => void;
};

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function ExpenseFormDialog({
  isOpen,
  onClose,
  companyProfiles,
  purchaseOrders = [],
  defaultCompanyId,
  defaultPurchaseOrderId,
  expenseToEdit,
  onSaved,
}: ExpenseFormDialogProps) {
  const { toast } = useToast();
  const { operator } = useSession();
  const isEdit = !!expenseToEdit?.id;

  const [spentDate, setSpentDate] = useState<Date>(new Date());
  const [companyProfileId, setCompanyProfileId] = useState<string>('');
  const [selectedPoId, setSelectedPoId] = useState<string | null>(null);
  const [poNumber, setPoNumber] = useState<string | null>(null);
  const [supplierName, setSupplierName] = useState<string | null>(null);
  const [poSearchOpen, setPoSearchOpen] = useState(false);
  const [poSearchQuery, setPoSearchQuery] = useState('');
  const [reference, setReference] = useState('');
  const [autoRefValue, setAutoRefValue] = useState<string | null>(null);
  const [taxInclusion, setTaxInclusion] = useState<'including' | 'excluding'>('including');
  const [excludingVatOption, setExcludingVatOption] = useState<'vat20' | 'manual'>('vat20');
  const [enteredAmountStr, setEnteredAmountStr] = useState('');
  const [manualVatStr, setManualVatStr] = useState('0');
  const [notes, setNotes] = useState('');

  // File & preview state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [existingAttachment, setExistingAttachment] = useState<{
    url: string | null;
    key: string | null;
    name: string | null;
    type: string | null;
  }>({ url: null, key: null, name: null, type: null });

  const [isSubmitting, setIsSubmitting] = useState(false);

  // Revoke object URL on unmount or file change
  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  // Reset form when dialog opens
  useEffect(() => {
    if (!isOpen) return;

    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
    }
    setSelectedFile(null);
    setLocalPreviewUrl(null);

    if (expenseToEdit) {
      setSpentDate(new Date(expenseToEdit.spentDate));
      setCompanyProfileId(expenseToEdit.companyProfileId);
      setSelectedPoId(expenseToEdit.purchaseOrderId || null);
      setPoNumber(expenseToEdit.poNumber || null);
      setSupplierName(expenseToEdit.supplierName || null);
      setPoSearchQuery('');
      setPoSearchOpen(false);
      setReference(expenseToEdit.reference || '');
      setAutoRefValue(null);
      setEnteredAmountStr(String(expenseToEdit.enteredAmount ?? expenseToEdit.totalAmount ?? ''));
      setNotes(expenseToEdit.notes || '');

      if (expenseToEdit.vatMode === 'including_vat') {
        setTaxInclusion('including');
        setExcludingVatOption('vat20');
        setManualVatStr(String(expenseToEdit.vatAmount ?? 0));
      } else if (expenseToEdit.vatMode === 'excluding_vat_manual') {
        setTaxInclusion('excluding');
        setExcludingVatOption('manual');
        setManualVatStr(String(expenseToEdit.vatAmount ?? 0));
      } else {
        setTaxInclusion('excluding');
        setExcludingVatOption('vat20');
        setManualVatStr(String(expenseToEdit.vatAmount ?? 0));
      }

      setExistingAttachment({
        url: expenseToEdit.attachmentUrl || null,
        key: expenseToEdit.attachmentKey || null,
        name: expenseToEdit.attachmentName || null,
        type: expenseToEdit.attachmentType || null,
      });
    } else {
      setSpentDate(new Date());
      setPoSearchQuery('');
      setPoSearchOpen(false);
      const preselectedPo = defaultPurchaseOrderId
        ? purchaseOrders.find((p) => p.id === defaultPurchaseOrderId)
        : undefined;

      if (preselectedPo) {
        setSelectedPoId(preselectedPo.id || null);
        setPoNumber(preselectedPo.poNumber || null);
        setSupplierName(preselectedPo.supplierName || null);
        setCompanyProfileId(preselectedPo.companyProfileId || defaultCompanyId || companyProfiles[0]?.id || '');
        const suggested = `${preselectedPo.poNumber || 'PO'} — ${preselectedPo.supplierName}`;
        setReference(suggested);
        setAutoRefValue(suggested);
      } else {
        setSelectedPoId(null);
        setPoNumber(null);
        setSupplierName(null);
        setCompanyProfileId(defaultCompanyId || companyProfiles[0]?.id || '');
        setReference('');
        setAutoRefValue(null);
      }

      setTaxInclusion('including');
      setExcludingVatOption('vat20');
      setEnteredAmountStr('');
      setManualVatStr('0');
      setNotes('');
      setExistingAttachment({ url: null, key: null, name: null, type: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, expenseToEdit, defaultCompanyId, defaultPurchaseOrderId, companyProfiles]);

  const selectedPo = useMemo(
    () => purchaseOrders.find((p) => p.id === selectedPoId) || null,
    [purchaseOrders, selectedPoId]
  );

  const searchablePurchaseOrders = useMemo(() => {
    const q = poSearchQuery.toLowerCase().trim();
    const sorted = [...purchaseOrders].sort((a, b) => {
      const rank = (s: string) =>
        s === 'Approved' ? 0 : s === 'Purchased' ? 1 : s === 'Issued' ? 2 : 3;
      const diff = rank(a.status) - rank(b.status);
      if (diff !== 0) return diff;
      return new Date(b.poDate).getTime() - new Date(a.poDate).getTime();
    });

    if (!q) return sorted.filter((p) => p.status !== 'Cancelled');

    return sorted.filter((po) => {
      if (po.status === 'Cancelled') return false;
      const itemsText = (po.items || []).map((i) => i.item).join(' ').toLowerCase();
      return (
        (po.poNumber || '').toLowerCase().includes(q) ||
        (po.supplierName || '').toLowerCase().includes(q) ||
        (po.companyName || '').toLowerCase().includes(q) ||
        (po.purpose || '').toLowerCase().includes(q) ||
        itemsText.includes(q)
      );
    });
  }, [purchaseOrders, poSearchQuery]);

  const handleSelectPo = (po: PurchaseOrder) => {
    if (po.status === 'Issued') {
      toast({
        variant: 'destructive',
        title: 'PO Needs Approval First',
        description: `${po.poNumber} is still Issued. Please approve the Purchase Order before linking an expense.`,
      });
      return;
    }

    setSelectedPoId(po.id || null);
    setPoNumber(po.poNumber || null);
    setSupplierName(po.supplierName || null);
    if (po.companyProfileId) {
      setCompanyProfileId(po.companyProfileId);
    }

    const suggestedRef = `${po.poNumber || 'PO'} — ${po.supplierName}`;
    if (!reference.trim() || reference === autoRefValue) {
      setReference(suggestedRef);
      setAutoRefValue(suggestedRef);
    }
    setPoSearchOpen(false);
    setPoSearchQuery('');
  };

  const handleClearPo = () => {
    setSelectedPoId(null);
    setPoNumber(null);
    setSupplierName(null);
    if (reference === autoRefValue) {
      setReference('');
      setAutoRefValue(null);
    }
  };

  const enteredAmount = Math.max(0, parseFloat(enteredAmountStr) || 0);
  const manualVat = Math.max(0, parseFloat(manualVatStr) || 0);

  const { netAmount, vatAmount, totalAmount, vatMode } = useMemo(() => {
    if (taxInclusion === 'including') {
      const total = round2(enteredAmount);
      const net = round2(total / 1.2);
      const vat = round2(total - net);
      return {
        netAmount: net,
        vatAmount: vat,
        totalAmount: total,
        vatMode: 'including_vat' as ExpenseVatMode,
      };
    }

    const net = round2(enteredAmount);
    if (excludingVatOption === 'vat20') {
      const vat = round2(net * 0.2);
      return {
        netAmount: net,
        vatAmount: vat,
        totalAmount: round2(net + vat),
        vatMode: 'excluding_vat_20' as ExpenseVatMode,
      };
    }

    const vat = round2(manualVat);
    return {
      netAmount: net,
      vatAmount: vat,
      totalAmount: round2(net + vat),
      vatMode: 'excluding_vat_manual' as ExpenseVatMode,
    };
  }, [taxInclusion, excludingVatOption, enteredAmount, manualVat]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const lower = file.name.toLowerCase();
    const valid =
      file.type === 'application/pdf' ||
      file.type === 'image/jpeg' ||
      file.type === 'image/jpg' ||
      file.type === 'image/png' ||
      lower.endsWith('.pdf') ||
      lower.endsWith('.jpg') ||
      lower.endsWith('.jpeg') ||
      lower.endsWith('.png');

    if (!valid) {
      toast({
        variant: 'destructive',
        title: 'Unsupported File',
        description: 'Please upload a PDF, JPG, JPEG, or PNG file.',
      });
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      toast({
        variant: 'destructive',
        title: 'File Too Large',
        description: 'Maximum file size is 15MB.',
      });
      return;
    }

    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
    }

    const objUrl = URL.createObjectURL(file);
    setSelectedFile(file);
    setLocalPreviewUrl(objUrl);
  };

  const clearSelectedFile = () => {
    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
    }
    setSelectedFile(null);
    setLocalPreviewUrl(null);
    setExistingAttachment({ url: null, key: null, name: null, type: null });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const selectedCompany = companyProfiles.find((p) => p.id === companyProfileId);
    if (!selectedCompany) {
      toast({
        variant: 'destructive',
        title: 'Company Required',
        description: 'Please select a company.',
      });
      return;
    }

    if (!reference.trim()) {
      toast({
        variant: 'destructive',
        title: 'Reference Required',
        description: 'Please enter a receipt or invoice reference.',
      });
      return;
    }

    if (enteredAmount <= 0) {
      toast({
        variant: 'destructive',
        title: 'Amount Required',
        description: 'Please enter a valid expense amount greater than 0.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      let attachmentUrl = existingAttachment.url;
      let attachmentKey = existingAttachment.key;
      let attachmentName = existingAttachment.name;
      let attachmentType = existingAttachment.type;

      // Upload new file to AWS S3 /epos folder if selected
      if (selectedFile) {
        const fd = new FormData();
        fd.append('file', selectedFile);
        fd.append('companyName', selectedCompany.name);

        const uploadRes = await fetch('/api/expenses/upload', {
          method: 'POST',
          body: fd,
        });
        const uploadJson = await uploadRes.json();

        if (!uploadRes.ok || !uploadJson.success) {
          toast({
            variant: 'destructive',
            title: 'Upload Failed',
            description: uploadJson.message || 'Could not upload file to Amazon S3.',
          });
          setIsSubmitting(false);
          return;
        }

        attachmentUrl = uploadJson.url;
        attachmentKey = uploadJson.key;
        attachmentName = uploadJson.fileName;
        attachmentType = uploadJson.contentType;
      }

      const saveRes = await saveExpense({
        id: expenseToEdit?.id,
        spentDate,
        companyProfileId: selectedCompany.id!,
        companyName: selectedCompany.name,
        purchaseOrderId: selectedPoId || null,
        poNumber: poNumber || selectedPo?.poNumber || null,
        supplierName: supplierName || selectedPo?.supplierName || null,
        reference: reference.trim(),
        vatMode,
        enteredAmount,
        netAmount,
        vatAmount,
        totalAmount,
        notes: notes.trim() || null,
        attachmentUrl,
        attachmentKey,
        attachmentName,
        attachmentType,
        operator: operator || 'System',
      });

      if (!saveRes.success) {
        toast({
          variant: 'destructive',
          title: 'Failed to Save',
          description: saveRes.message,
        });
        return;
      }

      toast({
        title: isEdit ? 'Expense Updated' : 'Expense Recorded',
        description: `${selectedCompany.name} — ${reference.trim()} (£${totalAmount.toFixed(2)})`,
      });
      onSaved();
      onClose();
    } catch (error) {
      console.error('Error submitting expense:', error);
      toast({
        variant: 'destructive',
        title: 'Error',
        description: error instanceof Error ? error.message : 'Unexpected error occurred.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const activePreviewUrl = localPreviewUrl || existingAttachment.url;
  const activePreviewName = selectedFile?.name || existingAttachment.name;
  const activePreviewType = selectedFile?.type || existingAttachment.type;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-[1440px] w-[96vw] h-[92dvh] p-0 flex flex-col overflow-hidden gap-0">
        <DialogHeader className="px-4 sm:px-6 py-3 sm:py-4 border-b bg-background shrink-0">
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-bold pr-8">
            <Receipt className="h-5 w-5 text-indigo-600 shrink-0" />
            <span className="truncate">{isEdit ? 'Edit Expense' : 'Add New Expense'}</span>
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden">
          {/* LEFT: Full A4 Format Document Preview */}
          <div className="lg:col-span-7 bg-slate-200/80 dark:bg-slate-900/70 overflow-auto p-3 sm:p-6 max-h-[42dvh] lg:max-h-none border-b lg:border-b-0 lg:border-r">
            <ExpenseA4Preview
              previewUrl={activePreviewUrl}
              fileName={activePreviewName}
              fileType={activePreviewType}
            />
          </div>

          {/* RIGHT: Expense Form */}
          <div className="lg:col-span-5 flex flex-col min-h-0 bg-background lg:overflow-y-auto">
            <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-5 flex-1 flex flex-col">
              {/* Search & Link Purchase Order */}
              <div className="rounded-2xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs font-bold uppercase tracking-wider text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                    <ClipboardList className="h-3.5 w-3.5 text-indigo-600" />
                    Link Purchase Order (PO)
                  </Label>
                  {(selectedPoId || poNumber) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleClearPo}
                      className="h-7 px-2 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                    >
                      <X className="h-3.5 w-3.5 mr-1" />
                      Unlink PO
                    </Button>
                  )}
                </div>

                <Popover open={poSearchOpen} onOpenChange={setPoSearchOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      role="combobox"
                      aria-expanded={poSearchOpen}
                      className="w-full justify-between rounded-xl min-h-[44px] bg-background font-medium text-left"
                    >
                      <span className="truncate flex items-center gap-2">
                        <Search className="h-4 w-4 text-muted-foreground shrink-0" />
                        {poNumber ? (
                          <span>
                            <strong className="font-mono text-indigo-600">{poNumber}</strong>
                            {supplierName ? ` — ${supplierName}` : ''}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">
                            Search PO number, supplier, or item...
                          </span>
                        )}
                      </span>
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    className="w-[min(90vw,420px)] p-0 rounded-xl shadow-xl"
                  >
                    <div className="p-2 border-b">
                      <div className="relative">
                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                          value={poSearchQuery}
                          onChange={(e) => setPoSearchQuery(e.target.value)}
                          placeholder="Search PO0001, supplier, company..."
                          className="pl-8 min-h-[40px] rounded-lg"
                          autoFocus
                        />
                      </div>
                    </div>
                    <div className="max-h-64 overflow-y-auto p-1.5 space-y-1">
                      {searchablePurchaseOrders.length === 0 ? (
                        <div className="py-6 text-center text-xs text-muted-foreground">
                          No matching Purchase Orders found.
                        </div>
                      ) : (
                        searchablePurchaseOrders.map((po) => {
                          const isSelected = po.id === selectedPoId;
                          const isPendingApproval = po.status === 'Issued';
                          return (
                            <button
                              key={po.id}
                              type="button"
                              onClick={() => handleSelectPo(po)}
                              className={cn(
                                'w-full text-left rounded-lg p-2.5 text-xs transition-colors flex flex-col gap-1 border',
                                isSelected
                                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60'
                                  : isPendingApproval
                                    ? 'border-transparent opacity-60 bg-muted/30 cursor-not-allowed'
                                    : 'border-transparent hover:bg-muted/60 cursor-pointer'
                              )}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <Check
                                    className={cn(
                                      'h-3.5 w-3.5 text-indigo-600 shrink-0',
                                      isSelected ? 'opacity-100' : 'opacity-0'
                                    )}
                                  />
                                  <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">
                                    {po.poNumber}
                                  </span>
                                  <span className="font-semibold truncate">{po.supplierName}</span>
                                </div>
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    'text-[10px] shrink-0',
                                    po.status === 'Approved'
                                      ? 'border-sky-300 text-sky-700 bg-sky-50'
                                      : po.status === 'Purchased'
                                        ? 'border-emerald-300 text-emerald-700 bg-emerald-50'
                                        : 'border-amber-300 text-amber-700 bg-amber-50'
                                  )}
                                >
                                  {isPendingApproval ? 'Needs Approval' : po.status}
                                </Badge>
                              </div>
                              <div className="flex items-center justify-between gap-2 pl-5 text-[11px] text-muted-foreground">
                                <span className="truncate">{po.companyName} &bull; {po.purpose}</span>
                                {po.linkedExId && (
                                  <span className="font-mono text-[10px] text-emerald-700 shrink-0">
                                    Linked: {po.linkedExId}
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </PopoverContent>
                </Popover>

                {(selectedPo || poNumber) && (
                  <div className="rounded-xl bg-background border p-3 text-xs space-y-1.5">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="text-muted-foreground block text-[10px] uppercase font-semibold">
                          PO Number
                        </span>
                        <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">
                          {poNumber || selectedPo?.poNumber}
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block text-[10px] uppercase font-semibold">
                          Supplier
                        </span>
                        <span className="font-bold break-words">
                          {supplierName || selectedPo?.supplierName || '—'}
                        </span>
                      </div>
                    </div>
                    {selectedPo && (
                      <div className="pt-1 border-t text-[11px] text-muted-foreground break-words">
                        <span>Purpose: </span>
                        <strong className="text-foreground">{selectedPo.purpose}</strong>
                        {selectedPo.items && selectedPo.items.length > 0 && (
                          <span>
                            {' '}
                            ({selectedPo.items.map((i) => `${i.item} × ${i.quantity}`).join(', ')})
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Spent Date */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Spent Date
                  </Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        className={cn(
                          'w-full justify-start text-left font-normal rounded-xl min-h-[44px]',
                          !spentDate && 'text-muted-foreground'
                        )}
                      >
                        <CalendarIcon className="mr-2 h-4 w-4 text-indigo-600" />
                        {spentDate ? format(spentDate, 'dd/MM/yyyy', { locale: enGB }) : 'Pick a date'}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={spentDate}
                        onSelect={(d) => d && setSpentDate(d)}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                </div>

                {/* Company */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center justify-between gap-1">
                    <span>Company</span>
                    {selectedPoId && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-600 normal-case">
                        <Lock className="h-3 w-3" /> Auto-selected
                      </span>
                    )}
                  </Label>
                  <Select
                    value={companyProfileId}
                    onValueChange={setCompanyProfileId}
                    disabled={!!selectedPoId}
                  >
                    <SelectTrigger className="rounded-xl min-h-[44px] font-medium">
                      <SelectValue placeholder="Select company" />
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

              {/* Reference */}
              <div className="space-y-1.5">
                <Label htmlFor="expense-reference" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Reference
                </Label>
                <Input
                  id="expense-reference"
                  placeholder="e.g. Supplier name, Invoice # or Receipt Ref"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  className="rounded-xl h-10"
                  required
                />
              </div>

              {/* VAT Mode Toggle */}
              <div className="space-y-2">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  VAT Calculation Mode
                </Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTaxInclusion('including')}
                    className={cn(
                      'rounded-xl border p-3 text-left transition-all',
                      taxInclusion === 'including'
                        ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 ring-1 ring-indigo-600'
                        : 'bg-background hover:bg-muted/40'
                    )}
                  >
                    <div className="text-sm font-bold">Including VAT</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">
                      Auto-extracts 20% VAT from gross amount
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTaxInclusion('excluding')}
                    className={cn(
                      'rounded-xl border p-3 text-left transition-all',
                      taxInclusion === 'excluding'
                        ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 ring-1 ring-indigo-600'
                        : 'bg-background hover:bg-muted/40'
                    )}
                  >
                    <div className="text-sm font-bold">Excluding VAT</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">
                      Add 20% VAT or enter manual VAT
                    </div>
                  </button>
                </div>
              </div>

              {/* Amount & Excluding VAT Sub-options */}
              <div className="space-y-3 rounded-xl border p-4 bg-muted/20">
                <div className="space-y-1.5">
                  <Label htmlFor="expense-amount" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    {taxInclusion === 'including' ? 'Total Amount (Including 20% VAT) (£)' : 'Net Amount (Excluding VAT) (£)'}
                  </Label>
                  <Input
                    id="expense-amount"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={enteredAmountStr}
                    onChange={(e) => setEnteredAmountStr(e.target.value)}
                    className="rounded-xl h-11 text-base font-bold bg-background"
                    required
                  />
                </div>

                {taxInclusion === 'excluding' && (
                  <div className="space-y-3 pt-2 border-t">
                    <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      VAT Option
                    </Label>
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="button"
                        variant={excludingVatOption === 'vat20' ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => setExcludingVatOption('vat20')}
                        className="rounded-xl"
                      >
                        Add 20% VAT
                      </Button>
                      <Button
                        type="button"
                        variant={excludingVatOption === 'manual' ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => setExcludingVatOption('manual')}
                        className="rounded-xl"
                      >
                        Manual VAT Amount
                      </Button>
                    </div>

                    {excludingVatOption === 'manual' && (
                      <div className="space-y-1.5">
                        <Label htmlFor="manual-vat-amount" className="text-xs font-semibold text-muted-foreground">
                          Manual VAT Amount (£)
                        </Label>
                        <Input
                          id="manual-vat-amount"
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="0.00"
                          value={manualVatStr}
                          onChange={(e) => setManualVatStr(e.target.value)}
                          className="rounded-xl h-10 font-semibold bg-background"
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Calculated Summary Breakdown */}
                <div className="pt-2 border-t space-y-1.5 text-sm">
                  <div className="flex justify-between text-muted-foreground">
                    <span>Net Amount:</span>
                    <span className="font-semibold text-foreground">£{netAmount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>
                      VAT ({taxInclusion === 'including' ? '20% Included' : excludingVatOption === 'vat20' ? '20%' : 'Manual'}):
                    </span>
                    <span className="font-semibold text-foreground">£{vatAmount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between pt-1.5 border-t font-bold text-base">
                    <span>Total Amount:</span>
                    <span className="text-indigo-700 dark:text-indigo-300">£{totalAmount.toFixed(2)}</span>
                  </div>
                </div>
              </div>

              {/* PDF / JPEG Upload */}
              <div className="space-y-2">
                <Label htmlFor="expense-file" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Upload Receipt / Bill (PDF / JPG / JPEG)
                </Label>
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="expense-file"
                    className="flex-1 flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-indigo-300 hover:border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/20 px-4 py-3 text-xs font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer transition-colors"
                  >
                    {activePreviewName ? (
                      <>
                        <FileCheck2 className="h-4 w-4 text-emerald-600 shrink-0" />
                        <span className="truncate">{activePreviewName}</span>
                      </>
                    ) : (
                      <>
                        <Upload className="h-4 w-4 shrink-0" />
                        <span>Choose PDF or JPG/JPEG file (Preview shows on left)</span>
                      </>
                    )}
                  </label>
                  <input
                    id="expense-file"
                    type="file"
                    accept="application/pdf,image/jpeg,image/jpg,image/png,.pdf,.jpg,.jpeg,.png"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  {activePreviewUrl && (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={clearSelectedFile}
                      title="Remove attachment"
                      className="rounded-xl text-destructive shrink-0"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>

              {/* Optional Notes */}
              <div className="space-y-1.5">
                <Label htmlFor="expense-notes" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Notes (Optional)
                </Label>
                <Textarea
                  id="expense-notes"
                  rows={2}
                  placeholder="Optional internal note..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="rounded-xl text-sm"
                />
              </div>

              <div className="pt-3 border-t mt-auto flex items-center gap-2">
                <Button type="button" variant="outline" onClick={onClose} className="rounded-xl" disabled={isSubmitting}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 h-11 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-md"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      {selectedFile ? 'Uploading to S3 & Saving...' : 'Saving Expense...'}
                    </>
                  ) : (
                    <>
                      <Save className="mr-2 h-4 w-4" />
                      {isEdit ? 'Update Expense' : 'Save Expense'}
                    </>
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

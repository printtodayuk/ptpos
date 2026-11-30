'use client';

import { format } from 'date-fns';
import {
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Edit,
  PackageCheck,
  Receipt,
  ShoppingBag,
  Trash2,
  User,
  XCircle,
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import type { PurchaseOrder, PurchaseOrderStatus } from '@/lib/types';

type PurchaseOrderViewDialogProps = {
  purchaseOrder: PurchaseOrder | null;
  isOpen: boolean;
  onClose: () => void;
  onEdit: (po: PurchaseOrder) => void;
  onDelete: (po: PurchaseOrder) => void;
  onStatusChange: (po: PurchaseOrder, status: PurchaseOrderStatus) => void;
  onRecordExpense: (po: PurchaseOrder) => void;
};

export function getPoStatusBadgeClass(status: PurchaseOrderStatus): string {
  switch (status) {
    case 'Issued':
      return 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300';
    case 'Approved':
      return 'bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/60 dark:text-sky-300';
    case 'Purchased':
      return 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300';
    case 'Cancelled':
      return 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300';
    default:
      return '';
  }
}

export function PurchaseOrderViewDialog({
  purchaseOrder,
  isOpen,
  onClose,
  onEdit,
  onDelete,
  onStatusChange,
  onRecordExpense,
}: PurchaseOrderViewDialogProps) {
  if (!purchaseOrder) return null;

  const totalQty = (purchaseOrder.items || []).reduce(
    (sum, item) => sum + (Number(item.quantity) || 0),
    0
  );

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-3xl w-[96vw] max-h-[92dvh] p-0 flex flex-col overflow-hidden gap-0">
        <DialogHeader className="px-4 sm:px-6 py-3.5 sm:py-4 border-b bg-background shrink-0">
          <div className="flex items-center gap-2 flex-wrap pr-8 min-w-0">
            {purchaseOrder.poNumber && (
              <Badge variant="outline" className="font-mono font-bold shrink-0">
                {purchaseOrder.poNumber}
              </Badge>
            )}
            <DialogTitle className="text-base sm:text-lg font-bold truncate">
              Purchase Order — {purchaseOrder.supplierName}
            </DialogTitle>
            <Badge
              variant="outline"
              className={cn('font-semibold shrink-0', getPoStatusBadgeClass(purchaseOrder.status))}
            >
              {purchaseOrder.status}
            </Badge>
          </div>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* Workflow Pipeline Stepper */}
          {purchaseOrder.status !== 'Cancelled' && (
            <div className="grid grid-cols-3 gap-2 rounded-2xl border bg-muted/20 p-3">
              {(['Issued', 'Approved', 'Purchased'] as PurchaseOrderStatus[]).map((step, i) => {
                const orderRank =
                  purchaseOrder.status === 'Purchased'
                    ? 2
                    : purchaseOrder.status === 'Approved'
                      ? 1
                      : 0;
                const done = i <= orderRank;
                return (
                  <div
                    key={step}
                    className={cn(
                      'rounded-xl px-2.5 py-2 text-center border text-xs font-bold transition-colors',
                      done
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-background text-muted-foreground border-border'
                    )}
                  >
                    {i + 1}. {step}
                  </div>
                );
              })}
            </div>
          )}

          {/* Core Details Grid */}
          <div className="rounded-2xl border bg-muted/20 p-4 space-y-3 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex items-center justify-between sm:justify-start sm:gap-2">
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <Building2 className="h-4 w-4 text-indigo-500 shrink-0" /> Company:
                </span>
                <span className="font-semibold text-right sm:text-left">{purchaseOrder.companyName}</span>
              </div>

              <div className="flex items-center justify-between sm:justify-start sm:gap-2">
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-indigo-500 shrink-0" /> PO Date:
                </span>
                <span className="font-semibold">
                  {format(new Date(purchaseOrder.poDate), 'dd/MM/yyyy')}
                </span>
              </div>

              <div className="flex items-center justify-between sm:justify-start sm:gap-2">
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <ShoppingBag className="h-4 w-4 text-indigo-500 shrink-0" /> Supplier:
                </span>
                <span className="font-semibold text-right sm:text-left">{purchaseOrder.supplierName}</span>
              </div>

              <div className="flex items-center justify-between sm:justify-start sm:gap-2">
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <ClipboardList className="h-4 w-4 text-indigo-500 shrink-0" /> Purpose:
                </span>
                <span className="font-semibold text-right sm:text-left">{purchaseOrder.purpose}</span>
              </div>
            </div>

            {purchaseOrder.description && (
              <div className="pt-2 border-t">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                  Description
                </span>
                <p className="text-sm whitespace-pre-wrap">{purchaseOrder.description}</p>
              </div>
            )}

            {purchaseOrder.linkedExId && (
              <div className="pt-2 border-t flex items-center justify-between">
                <span className="text-muted-foreground">Linked Expense Entry:</span>
                <Badge className="font-mono bg-emerald-600 text-white">
                  {purchaseOrder.linkedExId}
                </Badge>
              </div>
            )}
          </div>

          {/* Items Section */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Requested Items ({purchaseOrder.items?.length || 0})
              </h4>
              <Badge variant="secondary" className="font-semibold">
                Total Qty: {totalQty}
              </Badge>
            </div>

            {/* Mobile Items */}
            <div className="md:hidden space-y-2">
              {(purchaseOrder.items || []).map((item, idx) => (
                <div key={idx} className="rounded-xl border p-3 bg-background flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-sm break-words">{item.item}</p>
                    {item.description && (
                      <p className="text-xs text-muted-foreground break-words mt-0.5">{item.description}</p>
                    )}
                  </div>
                  <Badge variant="outline" className="font-mono font-bold shrink-0">
                    × {item.quantity}
                  </Badge>
                </div>
              ))}
            </div>

            {/* Desktop Items Table */}
            <div className="hidden md:block rounded-xl border overflow-hidden">
              <Table>
                <TableHeader className="bg-muted/30">
                  <TableRow>
                    <TableHead>#</TableHead>
                    <TableHead>Item</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(purchaseOrder.items || []).map((item, idx) => (
                    <TableRow key={idx}>
                      <TableCell className="text-muted-foreground font-mono text-xs">{idx + 1}</TableCell>
                      <TableCell className="font-semibold">{item.item}</TableCell>
                      <TableCell className="text-muted-foreground">{item.description || '—'}</TableCell>
                      <TableCell className="text-right font-bold">{item.quantity}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>

          {/* Audit Trail */}
          <div className="rounded-xl border p-3.5 bg-muted/10 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <div className="flex items-center gap-1.5 text-muted-foreground">
              <User className="h-3.5 w-3.5 shrink-0" />
              <span>Issued by: <strong className="text-foreground">{purchaseOrder.issuedBy || 'System'}</strong></span>
            </div>
            <div className="flex items-center gap-1.5 text-muted-foreground">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-sky-600" />
              <span>Approved by: <strong className="text-foreground">{purchaseOrder.approvedBy || 'Pending'}</strong></span>
            </div>
            <div className="flex items-center gap-1.5 text-muted-foreground">
              <PackageCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>Purchased by: <strong className="text-foreground">{purchaseOrder.purchasedBy || 'Pending'}</strong></span>
            </div>
          </div>

          {purchaseOrder.notes && (
            <div className="rounded-xl border p-3.5 bg-amber-50/50 dark:bg-amber-950/20 text-sm">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-900 dark:text-amber-300 block mb-1">
                Notes
              </span>
              <p className="whitespace-pre-wrap">{purchaseOrder.notes}</p>
            </div>
          )}
        </div>

        {/* Footer Workflow Actions */}
        <div className="px-4 sm:px-6 py-3.5 border-t bg-background shrink-0 flex flex-wrap items-center gap-2">
          {purchaseOrder.status === 'Issued' && (
            <Button
              type="button"
              onClick={() => onStatusChange(purchaseOrder, 'Approved')}
              className="flex-1 sm:flex-none min-h-[44px] rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold"
            >
              <CheckCircle2 className="mr-1.5 h-4 w-4" />
              Approve PO
            </Button>
          )}

          {purchaseOrder.status === 'Approved' && (
            <Button
              type="button"
              onClick={() => onStatusChange(purchaseOrder, 'Purchased')}
              className="flex-1 sm:flex-none min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            >
              <PackageCheck className="mr-1.5 h-4 w-4" />
              Mark Purchased
            </Button>
          )}

          {(purchaseOrder.status === 'Approved' || purchaseOrder.status === 'Purchased') && (
            <Button
              type="button"
              onClick={() => {
                onClose();
                onRecordExpense(purchaseOrder);
              }}
              className="flex-1 sm:flex-none min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
            >
              <Receipt className="mr-1.5 h-4 w-4" />
              {purchaseOrder.linkedExId ? `Add Expense (${purchaseOrder.linkedExId})` : 'Record Expense'}
            </Button>
          )}

          <div className="flex items-center gap-2 ml-auto w-full sm:w-auto">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onClose();
                onEdit(purchaseOrder);
              }}
              className="flex-1 sm:flex-none min-h-[44px] rounded-xl"
            >
              <Edit className="mr-1.5 h-4 w-4 text-amber-600" />
              Edit
            </Button>
            {purchaseOrder.status === 'Issued' && (
              <Button
                type="button"
                variant="outline"
                onClick={() => onStatusChange(purchaseOrder, 'Cancelled')}
                className="min-h-[44px] rounded-xl text-rose-600"
              >
                <XCircle className="mr-1.5 h-4 w-4" />
                Cancel PO
              </Button>
            )}
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                onClose();
                onDelete(purchaseOrder);
              }}
              className="min-h-[44px] rounded-xl"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

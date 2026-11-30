'use client';

import { format } from 'date-fns';
import { Calendar, ClipboardList, Edit, FileText, ShoppingBag, Trash2, Building2, User } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ExpenseA4Preview } from './expense-a4-preview';
import type { Expense, ExpenseVatMode } from '@/lib/types';

type ExpenseViewDialogProps = {
  expense: Expense | null;
  isOpen: boolean;
  onClose: () => void;
  onEdit: (expense: Expense) => void;
  onDelete: (expense: Expense) => void;
};

export function formatVatModeLabel(mode: ExpenseVatMode): string {
  switch (mode) {
    case 'including_vat':
      return 'Including VAT (20%)';
    case 'excluding_vat_20':
      return 'Excluding VAT + 20%';
    case 'excluding_vat_manual':
      return 'Excluding VAT + Manual VAT';
    default:
      return mode;
  }
}

export function ExpenseViewDialog({
  expense,
  isOpen,
  onClose,
  onEdit,
  onDelete,
}: ExpenseViewDialogProps) {
  if (!expense) return null;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-[1440px] w-[96vw] h-[92dvh] p-0 flex flex-col overflow-hidden gap-0">
        <DialogHeader className="px-4 sm:px-6 py-3 sm:py-4 border-b bg-background shrink-0 flex flex-row items-center justify-between space-y-0">
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap pr-8 min-w-0">
            {expense.exId && (
              <Badge variant="outline" className="font-mono font-bold shrink-0">
                {expense.exId}
              </Badge>
            )}
            <DialogTitle className="text-base sm:text-lg font-bold truncate">
              Expense Details — {expense.reference}
            </DialogTitle>
            <Badge variant="secondary" className="font-semibold shrink-0">
              {expense.companyName}
            </Badge>
          </div>
        </DialogHeader>

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden">
          {/* LEFT: Full A4 Attachment Preview */}
          <div className="lg:col-span-7 bg-slate-200/80 dark:bg-slate-900/70 overflow-auto p-3 sm:p-6 max-h-[42dvh] lg:max-h-none border-b lg:border-b-0 lg:border-r">
            <ExpenseA4Preview
              previewUrl={expense.attachmentUrl}
              fileName={expense.attachmentName}
              fileType={expense.attachmentType}
              emptyHint="No receipt or PDF document was attached to this expense."
            />
          </div>

          {/* RIGHT: Expense Details Breakdown */}
          <div className="lg:col-span-5 flex flex-col min-h-0 bg-background lg:overflow-y-auto p-4 sm:p-6 space-y-6">
            <div className="rounded-2xl border bg-muted/20 p-5 space-y-4">
              <div className="flex items-center justify-between border-b pb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Total Expense
                </span>
                <span className="text-3xl font-black text-indigo-700 dark:text-indigo-300">
                  £{Number(expense.totalAmount || 0).toFixed(2)}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 text-sm">
                {expense.exId && (
                  <div className="flex items-center justify-between py-1 border-b border-border/50">
                    <span className="text-muted-foreground">ExID</span>
                    <span className="font-mono font-bold">{expense.exId}</span>
                  </div>
                )}

                <div className="flex items-center justify-between py-1 border-b border-border/50">
                  <span className="text-muted-foreground flex items-center gap-1.5">
                    <Building2 className="h-4 w-4 text-indigo-500" />
                    Company
                  </span>
                  <span className="font-semibold">{expense.companyName}</span>
                </div>

                {expense.poNumber && (
                  <div className="flex items-center justify-between py-1 border-b border-border/50">
                    <span className="text-muted-foreground flex items-center gap-1.5">
                      <ClipboardList className="h-4 w-4 text-indigo-500" />
                      Purchase Order
                    </span>
                    <Badge variant="outline" className="font-mono font-bold text-indigo-700 dark:text-indigo-300">
                      {expense.poNumber}
                    </Badge>
                  </div>
                )}

                {expense.supplierName && (
                  <div className="flex items-center justify-between py-1 border-b border-border/50">
                    <span className="text-muted-foreground flex items-center gap-1.5">
                      <ShoppingBag className="h-4 w-4 text-indigo-500" />
                      Supplier
                    </span>
                    <span className="font-semibold text-right">{expense.supplierName}</span>
                  </div>
                )}

                <div className="flex items-center justify-between py-1 border-b border-border/50">
                  <span className="text-muted-foreground flex items-center gap-1.5">
                    <Calendar className="h-4 w-4 text-indigo-500" />
                    Spent Date
                  </span>
                  <span className="font-semibold">
                    {format(new Date(expense.spentDate), 'dd/MM/yyyy')}
                  </span>
                </div>

                <div className="flex items-center justify-between py-1 border-b border-border/50">
                  <span className="text-muted-foreground flex items-center gap-1.5">
                    <FileText className="h-4 w-4 text-indigo-500" />
                    Reference
                  </span>
                  <span className="font-semibold text-right">{expense.reference}</span>
                </div>

                <div className="flex items-center justify-between py-1 border-b border-border/50">
                  <span className="text-muted-foreground">VAT Mode</span>
                  <Badge variant="outline" className="font-semibold">
                    {formatVatModeLabel(expense.vatMode)}
                  </Badge>
                </div>

                <div className="flex items-center justify-between py-1 border-b border-border/50">
                  <span className="text-muted-foreground">Net Amount</span>
                  <span className="font-semibold">£{Number(expense.netAmount || 0).toFixed(2)}</span>
                </div>

                <div className="flex items-center justify-between py-1 border-b border-border/50">
                  <span className="text-muted-foreground">VAT Amount</span>
                  <span className="font-semibold">£{Number(expense.vatAmount || 0).toFixed(2)}</span>
                </div>

                <div className="flex items-center justify-between py-1">
                  <span className="text-muted-foreground flex items-center gap-1.5">
                    <User className="h-4 w-4 text-indigo-500" />
                    Operator
                  </span>
                  <span className="font-semibold">{expense.operator || 'System'}</span>
                </div>
              </div>
            </div>

            {expense.notes && (
              <div className="rounded-xl border p-4 bg-amber-50/50 dark:bg-amber-950/20 space-y-1">
                <h4 className="text-xs font-bold uppercase tracking-wider text-amber-900 dark:text-amber-300">
                  Notes
                </h4>
                <p className="text-sm whitespace-pre-wrap text-foreground/90">{expense.notes}</p>
              </div>
            )}

            <div className="mt-auto pt-4 border-t flex items-center gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  onClose();
                  onEdit(expense);
                }}
                className="flex-1 rounded-xl h-10 font-semibold"
              >
                <Edit className="mr-2 h-4 w-4 text-amber-600" />
                Edit Expense
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  onClose();
                  onDelete(expense);
                }}
                className="flex-1 rounded-xl h-10 font-semibold"
              >
                <Trash2 className="mr-2 h-4 w-4" />
                Delete
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

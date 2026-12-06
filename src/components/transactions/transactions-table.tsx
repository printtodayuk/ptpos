
'use client';

import { useState, useEffect, useTransition, useMemo } from 'react';
import { format } from 'date-fns';
import { MoreHorizontal, Printer, CheckCircle, Trash2, Loader2, Ban, Edit } from 'lucide-react';

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { Checkbox } from '@/components/ui/checkbox';
import type { Transaction } from '@/lib/types';
import { Badge } from '../ui/badge';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { markTransactionAsChecked } from '@/lib/server-actions';
import { ReceiptDialog } from './receipt-dialog';
import { SimplePagination } from '../ui/pagination';


type TransactionsTableProps = {
  transactions: Transaction[];
  onDelete?: (transaction: Transaction) => void;
  onEdit?: (transaction: Transaction) => void;
  onTransactionChecked?: (transactionId?: string) => void;
  showAdminControls?: boolean;
  selectable?: boolean;
  onSelectionChange?: (selectedIds: string[]) => void;
};

export function TransactionsTable({ 
  transactions, 
  onDelete,
  onEdit,
  onTransactionChecked, 
  showAdminControls = false,
  selectable = false,
  onSelectionChange 
}: TransactionsTableProps) {
  const [transactionToView, setTransactionToView] = useState<Transaction | null>(null);
  const [isPending, startTransition] = useTransition();
  const [selectedRows, setSelectedRows] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(15);
  const { toast } = useToast();
  
  const totalPages = Math.ceil(transactions.length / rowsPerPage);

  const paginatedTransactions = useMemo(() => {
    const startIndex = (currentPage - 1) * rowsPerPage;
    return transactions.slice(startIndex, startIndex + rowsPerPage);
  }, [transactions, currentPage]);


  useEffect(() => {
    onSelectionChange?.(selectedRows);
  }, [selectedRows, onSelectionChange]);
  
  useEffect(() => {
    setSelectedRows((prev) => prev.filter(id => transactions.some(t => t.id === id)));
  }, [transactions]);

  useEffect(() => {
    if (totalPages > 0 && currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [totalPages, currentPage]);


  const handleCheck = (id: string) => {
    startTransition(async () => {
      const result = await markTransactionAsChecked(id);
      if (result.success) {
        toast({ title: 'Success', description: result.message });
        onTransactionChecked?.(id);
      } else {
        toast({
          variant: 'destructive',
          title: 'Error',
          description: result.message,
        });
      }
    });
  };

  const handleSelectRow = (id: string) => {
    setSelectedRows(prev => 
      prev.includes(id) ? prev.filter(rowId => rowId !== id) : [...prev, id]
    );
  };
  
  const handleSelectAll = () => {
    if (selectedRows.length === transactions.length) {
      setSelectedRows([]);
    } else {
      setSelectedRows(transactions.map(t => t.id!));
    }
  };
  
  const handlePageChange = (page: number) => {
    if (page >= 1 && page <= totalPages) {
        setCurrentPage(page);
    }
  };

  if (transactions.length === 0) {
    return (
      <div className="text-center text-muted-foreground p-10">
        No transactions found.
      </div>
    );
  }

  const isAllSelected = selectedRows.length === transactions.length && transactions.length > 0;

  return (
    <>
      <ReceiptDialog 
        transaction={transactionToView}
        isOpen={!!transactionToView}
        onClose={() => setTransactionToView(null)}
      />
      <SimplePagination 
        currentPage={currentPage} 
        totalPages={totalPages} 
        onPageChange={handlePageChange}
        rowsPerPage={rowsPerPage}
        onRowsPerPageChange={setRowsPerPage}
        className="pb-4 pt-0"
      />

      {/* Mobile Cards View */}
      <div className="md:hidden space-y-3 p-3">
        {paginatedTransactions.map((tx) => (
          <div
            key={tx.id}
            className={cn(
              'rounded-2xl border bg-card p-4 shadow-sm space-y-3 overflow-hidden',
              selectedRows.includes(tx.id!) && 'border-primary ring-1 ring-primary'
            )}
          >
            <div className="flex items-start justify-between gap-2 min-w-0">
              <div className="flex items-start gap-2.5 min-w-0">
                {selectable && (
                  <div className="pt-0.5 shrink-0">
                    <Checkbox
                      checked={selectedRows.includes(tx.id!)}
                      onCheckedChange={() => handleSelectRow(tx.id!)}
                      aria-label="Select row"
                      className="h-5 w-5"
                    />
                  </div>
                )}
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="secondary" className="font-mono font-bold">{tx.transactionId}</Badge>
                    <span className="text-xs text-muted-foreground font-medium">
                      {format(new Date(tx.date), 'dd/MM/yy')}
                    </span>
                  </div>
                  <p className="font-bold text-sm text-foreground truncate">{tx.clientName}</p>
                  {tx.jobDescription && (
                    <p className="text-xs text-muted-foreground break-words line-clamp-2">{tx.jobDescription}</p>
                  )}
                </div>
              </div>
              <Badge variant="outline" className="shrink-0 text-[11px] font-semibold">
                {tx.paymentMethod}
              </Badge>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/40 p-2.5 text-xs">
              <div className="min-w-0">
                <span className="text-muted-foreground block">JID / Inv</span>
                <span className="font-mono font-semibold truncate block">{tx.jid || tx.invoiceNumber || '—'}</span>
              </div>
              <div className="min-w-0">
                <span className="text-muted-foreground block">Checked</span>
                <span className={cn('font-semibold', tx.adminChecked ? 'text-emerald-600' : 'text-rose-600')}>
                  {tx.adminChecked ? 'Yes' : 'Pending'}
                </span>
              </div>
              <div className="text-right">
                <span className="text-muted-foreground block">Paid</span>
                <span className="font-black text-sm">£{tx.paidAmount.toFixed(2)}</span>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setTransactionToView(tx)}
                className="flex-1 min-h-[44px] rounded-xl text-xs font-semibold"
              >
                <Printer className="mr-1.5 h-4 w-4 text-indigo-500" />
                View Receipt
              </Button>
              {showAdminControls && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button aria-haspopup="true" size="icon" variant="outline" className="min-h-[44px] min-w-[44px] rounded-xl shrink-0">
                      <MoreHorizontal className="h-4 w-4" />
                      <span className="sr-only">Toggle menu</span>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => onEdit?.(tx)} className="min-h-[40px]">
                      <Edit className="mr-2 h-4 w-4" /> Edit
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => handleCheck(tx.id!)} disabled={isPending || tx.adminChecked} className="min-h-[40px]">
                      <CheckCircle className="mr-2 h-4 w-4" /> Mark as Checked
                    </DropdownMenuItem>
                    {onDelete && (
                      <DropdownMenuItem onSelect={() => onDelete(tx)} className="min-h-[40px] text-destructive focus:text-destructive">
                        <Trash2 className="mr-2 h-4 w-4" /> Delete
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Transactions Table */}
      <div className="hidden md:block rounded-lg border-t">
        <Table>
          <TableHeader>
            <TableRow>
              {selectable && (
                 <TableHead padding="checkbox">
                    <Checkbox
                        checked={isAllSelected}
                        onCheckedChange={handleSelectAll}
                        aria-label="Select all"
                    />
                </TableHead>
              )}
              <TableHead>TID</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Client</TableHead>
              <TableHead className="hidden md:table-cell">Invoice #</TableHead>
              <TableHead className="hidden md:table-cell">JID</TableHead>
              <TableHead className="hidden xl:table-cell">Job Description</TableHead>
              <TableHead className="hidden lg:table-cell">Reference</TableHead>
              <TableHead className="hidden md:table-cell">Payment</TableHead>
              <TableHead className="text-right">Paid Amount</TableHead>
              <TableHead className="hidden lg:table-cell">Operator</TableHead>
              <TableHead className="hidden lg:table-cell text-center">Admin Checked</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {paginatedTransactions.map((tx) => (
              <TableRow key={tx.id} data-state={selectedRows.includes(tx.id!) ? "selected" : ""}>
                 {selectable && (
                    <TableCell padding="checkbox">
                        <Checkbox
                            checked={selectedRows.includes(tx.id!)}
                            onCheckedChange={() => handleSelectRow(tx.id!)}
                            aria-label="Select row"
                        />
                    </TableCell>
                )}
                <TableCell>
                  <Badge variant="secondary">{tx.transactionId}</Badge>
                </TableCell>
                <TableCell className="font-medium">
                  {format(new Date(tx.date), 'dd/MM/yy')}
                </TableCell>
                <TableCell>{tx.clientName}</TableCell>
                <TableCell className="hidden md:table-cell">{tx.invoiceNumber}</TableCell>
                <TableCell className="hidden md:table-cell">{tx.jid}</TableCell>
                <TableCell className="hidden xl:table-cell truncate max-w-xs">{tx.jobDescription}</TableCell>
                <TableCell className="hidden lg:table-cell">{tx.reference}</TableCell>
                <TableCell className="hidden md:table-cell">
                  <Badge variant="outline">{tx.paymentMethod}</Badge>
                </TableCell>
                <TableCell className="text-right font-semibold">
                  £{tx.paidAmount.toFixed(2)}
                </TableCell>
                <TableCell className="hidden lg:table-cell">{tx.operator}</TableCell>
                 <TableCell className="hidden lg:table-cell text-center">
                      <Badge variant={tx.adminChecked ? 'default' : 'destructive'} className={cn(tx.adminChecked && 'bg-green-600 hover:bg-green-600/80')}>
                          {tx.adminChecked ? <CheckCircle className="mr-1 h-3 w-3"/> : <Ban className="mr-1 h-3 w-3"/>}
                          {tx.adminChecked ? 'Yes' : 'No'}
                      </Badge>
                  </TableCell>
                <TableCell className="text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button aria-haspopup="true" size="icon" variant="ghost">
                        <MoreHorizontal className="h-4 w-4" />
                        <span className="sr-only">Toggle menu</span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => setTransactionToView(tx)}>
                        <Printer className="mr-2 h-4 w-4" /> View Receipt
                      </DropdownMenuItem>
                      {showAdminControls && (
                        <>
                          <DropdownMenuItem onSelect={() => onEdit?.(tx)}>
                            <Edit className="mr-2 h-4 w-4" /> Edit
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onSelect={() => handleCheck(tx.id!)} disabled={isPending || tx.adminChecked}>
                            {isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : tx.adminChecked ? <Ban className="mr-2 h-4 w-4" /> : <CheckCircle className="mr-2 h-4 w-4" />}
                            Mark as Checked
                          </DropdownMenuItem>
                          {onDelete && (
                            <DropdownMenuItem onSelect={() => onDelete(tx)} className="text-destructive focus:text-destructive">
                              <Trash2 className="mr-2 h-4 w-4" /> Delete
                            </DropdownMenuItem>
                          )}
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <SimplePagination 
        currentPage={currentPage} 
        totalPages={totalPages} 
        onPageChange={handlePageChange} 
        rowsPerPage={rowsPerPage}
        onRowsPerPageChange={setRowsPerPage}
      />
    </>
  );
}

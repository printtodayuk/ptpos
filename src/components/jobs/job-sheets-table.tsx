'use client';

import { useState, useMemo } from 'react';
import { format } from 'date-fns';
import { MoreHorizontal, Eye, Edit, Trash2, CreditCard, History, Printer, Truck, FileText, ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react';

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import type { JobSheet, JobSheetStatus, PaymentStatus } from '@/lib/types';
import { Badge } from '../ui/badge';
import { cn } from '@/lib/utils';
import { SimplePagination } from '../ui/pagination';

type JobSheetsTableProps = {
  jobSheets: JobSheet[];
  onView: (jobSheet: JobSheet) => void;
  onEdit: (jobSheet: JobSheet) => void;
  onDelete: (jobSheet: JobSheet) => void;
  onPay: (jobSheet: JobSheet) => void;
  onViewHistory: (jobSheet: JobSheet) => void;
  onPrint: (jobSheet: JobSheet) => void;
  onDeliveryNote: (jobSheet: JobSheet) => void;
  onCreateInvoice?: (jobSheet: JobSheet) => void;
};

export function JobSheetsTable({ 
  jobSheets,
  onView,
  onEdit,
  onDelete,
  onPay,
  onViewHistory,
  onPrint,
  onDeliveryNote,
  onCreateInvoice
}: JobSheetsTableProps) {
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(15);
  const [sortField, setSortField] = useState<'date' | 'jobId' | 'clientName' | 'totalAmount'>('date');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const handleSort = (field: 'date' | 'jobId' | 'clientName' | 'totalAmount') => {
    if (sortField === field) {
      setSortOrder(prev => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortField(field);
      setSortOrder(field === 'clientName' ? 'asc' : 'desc');
    }
    setCurrentPage(1);
  };

  const renderSortIcon = (field: 'date' | 'jobId' | 'clientName' | 'totalAmount') => {
    if (sortField !== field) {
      return <ArrowUpDown className="ml-1 h-3.5 w-3.5 text-muted-foreground/60 inline-block" />;
    }
    return sortOrder === 'desc' ? (
      <ArrowDown className="ml-1 h-3.5 w-3.5 text-primary inline-block" />
    ) : (
      <ArrowUp className="ml-1 h-3.5 w-3.5 text-primary inline-block" />
    );
  };

  const sortedJobSheets = useMemo(() => {
    return [...jobSheets].sort((a, b) => {
      if (sortField === 'date') {
        const timeA = a.date ? new Date(a.date).getTime() : 0;
        const timeB = b.date ? new Date(b.date).getTime() : 0;
        if (timeA !== timeB) {
          return sortOrder === 'desc' ? timeB - timeA : timeA - timeB;
        }
        const numA = parseInt((a.jobId || '').replace(/\D/g, '') || '0', 10);
        const numB = parseInt((b.jobId || '').replace(/\D/g, '') || '0', 10);
        return sortOrder === 'desc' ? numB - numA : numA - numB;
      }

      if (sortField === 'jobId') {
        const numA = parseInt((a.jobId || '').replace(/\D/g, '') || '0', 10);
        const numB = parseInt((b.jobId || '').replace(/\D/g, '') || '0', 10);
        if (numA !== numB) {
          return sortOrder === 'desc' ? numB - numA : numA - numB;
        }
        return sortOrder === 'desc'
          ? (b.jobId || '').localeCompare(a.jobId || '')
          : (a.jobId || '').localeCompare(b.jobId || '');
      }

      if (sortField === 'totalAmount') {
        const valA = a.totalAmount || 0;
        const valB = b.totalAmount || 0;
        return sortOrder === 'desc' ? valB - valA : valA - valB;
      }

      if (sortField === 'clientName') {
        const valA = (a.clientName || '').toLowerCase();
        const valB = (b.clientName || '').toLowerCase();
        return sortOrder === 'desc' ? valB.localeCompare(valA) : valA.localeCompare(valB);
      }

      return 0;
    });
  }, [jobSheets, sortField, sortOrder]);

  const totalPages = Math.ceil(sortedJobSheets.length / rowsPerPage);

  const paginatedJobSheets = useMemo(() => {
    const startIndex = (currentPage - 1) * rowsPerPage;
    return sortedJobSheets.slice(startIndex, startIndex + rowsPerPage);
  }, [sortedJobSheets, currentPage, rowsPerPage]);

  const handlePageChange = (page: number) => {
    if (page >= 1 && page <= totalPages) {
        setCurrentPage(page);
    }
  };

  if (jobSheets.length === 0) {
    return (
      <div className="text-center text-muted-foreground p-10">
        No job sheets found.
      </div>
    );
  }

  const getStatusClass = (status: JobSheetStatus): string => {
    switch (status) {
      case 'Hold':
        return 'bg-red-500 hover:bg-red-500/80 text-white';
      case 'Studio':
        return 'bg-blue-500 hover:bg-blue-500/80 text-white';
      case 'Production':
        return 'bg-orange-500 hover:bg-orange-500/80 text-white';
      case 'Finishing':
        return 'bg-teal-500 hover:bg-teal-500/80 text-white';
      case 'Cancel':
        return 'bg-destructive hover:bg-destructive/80 text-destructive-foreground';
      case 'Ready Pickup':
        return 'bg-purple-500 hover:bg-purple-500/80 text-white';
      case 'Parcel Compare':
         return 'bg-yellow-500 hover:bg-yellow-500/80 text-black';
      case 'Delivered':
        return 'bg-green-600 hover:bg-green-600/80 text-white';
      case 'MGH':
        return 'bg-pink-500 hover:bg-pink-500/80 text-white';
      case 'OS':
        return 'bg-indigo-500 hover:bg-indigo-500/80 text-white';
      default:
        return 'bg-gray-500 hover:bg-gray-500/80 text-white';
    }
  };
  
  const getPaymentStatusClass = (status?: PaymentStatus): string => {
    switch (status) {
      case 'Paid':
        return 'bg-green-700 hover:bg-green-700/80 text-white';
      case 'Partially Paid':
        return 'bg-yellow-500 hover:bg-yellow-500/80 text-black';
      case 'Unpaid':
        return 'bg-red-500 hover:bg-red-500/80 text-white';
      default:
        return 'bg-gray-500 hover:bg-gray-500/80 text-white';
    }
  };


  return (
    <>
    <SimplePagination 
        currentPage={currentPage}
        totalPages={totalPages}
        onPageChange={handlePageChange}
        rowsPerPage={rowsPerPage}
        onRowsPerPageChange={setRowsPerPage}
        className="pb-4 pt-0"
    />

    {/* Mobile Cards View */}
    <div className="md:hidden space-y-3">
      {paginatedJobSheets.map((js) => (
        <div
          key={js.id}
          className="rounded-2xl border bg-card p-4 shadow-sm space-y-3 overflow-hidden"
        >
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant="secondary" className="font-mono font-bold">
                  {js.jobId}
                </Badge>
                <span className="text-xs text-muted-foreground font-medium">
                  {format(new Date(js.date), 'dd/MM/yyyy')}
                </span>
              </div>
              <p className="font-bold text-sm text-foreground truncate">{js.clientName}</p>
              {js.companyName && (
                <p className="text-xs text-muted-foreground truncate">{js.companyName}</p>
              )}
            </div>
            <div className="flex flex-col items-end gap-1 shrink-0">
              <Badge className={cn('border-transparent text-xs', getStatusClass(js.status))}>
                {js.status}
              </Badge>
              <Badge className={cn('border-transparent text-[11px]', getPaymentStatusClass(js.paymentStatus))}>
                {js.paymentStatus || 'Unpaid'}
              </Badge>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/40 p-2.5 text-xs">
            <div className="min-w-0">
              <span className="text-muted-foreground block">Type / Op</span>
              <span className="font-semibold truncate block">{js.type} • {js.operator}</span>
            </div>
            <div className="min-w-0">
              <span className="text-muted-foreground block">Inv / Ref</span>
              <span className="font-mono font-semibold truncate block">
                {js.invoiceNumber || js.irNumber || js.tid || '—'}
              </span>
            </div>
            <div className="text-right">
              <span className="text-muted-foreground block">Total</span>
              <span className="font-black text-sm">£{js.totalAmount.toFixed(2)}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => onView(js)}
              className="flex-1 min-h-[44px] rounded-xl text-xs font-semibold"
            >
              <Eye className="mr-1.5 h-4 w-4 text-indigo-500" />
              View Details
            </Button>
            {js.paymentStatus !== 'Paid' && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => onPay(js)}
                className="min-h-[44px] rounded-xl text-xs font-semibold px-3"
              >
                <CreditCard className="mr-1.5 h-4 w-4 text-emerald-600" />
                Pay
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button aria-haspopup="true" size="icon" variant="outline" className="min-h-[44px] min-w-[44px] rounded-xl shrink-0">
                  <MoreHorizontal className="h-4 w-4" />
                  <span className="sr-only">Toggle menu</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => onView(js)} className="min-h-[40px]">
                  <Eye className="mr-2 h-4 w-4" /> View Details
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onPrint(js)} className="min-h-[40px]">
                  <Printer className="mr-2 h-4 w-4" /> Print Worksheet
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onDeliveryNote(js)} className="min-h-[40px]">
                  <Truck className="mr-2 h-4 w-4" /> Print DN
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onViewHistory(js)} className="min-h-[40px]">
                  <History className="mr-2 h-4 w-4" /> View History
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onPay(js)} disabled={js.paymentStatus === 'Paid'} className="min-h-[40px]">
                  <CreditCard className="mr-2 h-4 w-4" /> Pay Now
                </DropdownMenuItem>
                {onCreateInvoice && (
                  <DropdownMenuItem onSelect={() => onCreateInvoice(js)} className="min-h-[40px]">
                    <FileText className="mr-2 h-4 w-4" /> Make Invoice
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => onEdit(js)} className="min-h-[40px]">
                  <Edit className="mr-2 h-4 w-4" /> Edit
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onDelete(js)} className="min-h-[40px] text-destructive focus:text-destructive">
                  <Trash2 className="mr-2 h-4 w-4" /> Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      ))}
    </div>

    {/* Desktop Table View */}
    <div className="hidden md:block rounded-lg border-t">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>
              <button
                type="button"
                onClick={() => handleSort('jobId')}
                className="inline-flex items-center gap-1 font-semibold hover:text-foreground transition-colors cursor-pointer select-none"
              >
                Job ID
                {renderSortIcon('jobId')}
              </button>
            </TableHead>
            <TableHead>
              <button
                type="button"
                onClick={() => handleSort('date')}
                className="inline-flex items-center gap-1 font-semibold hover:text-foreground transition-colors cursor-pointer select-none"
              >
                Date
                {renderSortIcon('date')}
              </button>
            </TableHead>
            <TableHead>
              <button
                type="button"
                onClick={() => handleSort('clientName')}
                className="inline-flex items-center gap-1 font-semibold hover:text-foreground transition-colors cursor-pointer select-none"
              >
                Client
                {renderSortIcon('clientName')}
              </button>
            </TableHead>
            <TableHead>Company</TableHead>
            <TableHead className="hidden md:table-cell">Type</TableHead>
            <TableHead className="hidden md:table-cell">Operator</TableHead>
            <TableHead className="hidden lg:table-cell">Inv / IR / TID</TableHead>
            <TableHead className="text-right">
              <button
                type="button"
                onClick={() => handleSort('totalAmount')}
                className="inline-flex items-center gap-1 font-semibold hover:text-foreground transition-colors cursor-pointer select-none ml-auto"
              >
                Total
                {renderSortIcon('totalAmount')}
              </button>
            </TableHead>
            <TableHead className="text-center">Job Status</TableHead>
            <TableHead className="text-center">Payment Status</TableHead>
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {paginatedJobSheets.map((js) => (
            <TableRow key={js.id}>
              <TableCell>
                <Badge variant="secondary">{js.jobId}</Badge>
              </TableCell>
              <TableCell className="font-medium">
                {format(new Date(js.date), 'dd/MM/yy')}
              </TableCell>
              <TableCell>{js.clientName}</TableCell>
              <TableCell className="text-muted-foreground">{js.companyName || '-'}</TableCell>
              <TableCell className="hidden md:table-cell">{js.type}</TableCell>
              <TableCell className="hidden md:table-cell">{js.operator}</TableCell>
              <TableCell className="hidden lg:table-cell font-mono text-xs">
                {js.invoiceNumber ? (
                  <span className="font-bold text-indigo-600 dark:text-indigo-400">{js.invoiceNumber}</span>
                ) : (
                  js.irNumber || js.tid || '-'
                )}
              </TableCell>
              <TableCell className="text-right">
                £{js.totalAmount.toFixed(2)}
              </TableCell>
              <TableCell className="text-center">
                 <Badge 
                    className={cn('border-transparent', getStatusClass(js.status))}
                  >
                    {js.status}
                </Badge>
              </TableCell>
               <TableCell className="text-center">
                 <Badge 
                    className={cn('border-transparent', getPaymentStatusClass(js.paymentStatus))}
                  >
                    {js.paymentStatus || 'Unpaid'}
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
                    <DropdownMenuItem onSelect={() => onView(js)}>
                      <Eye className="mr-2 h-4 w-4" /> View Details
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onPrint(js)}>
                      <Printer className="mr-2 h-4 w-4" /> Print Worksheet
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onDeliveryNote(js)}>
                      <Truck className="mr-2 h-4 w-4" /> Print DN
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onViewHistory(js)}>
                        <History className="mr-2 h-4 w-4" /> View History
                    </DropdownMenuItem>
                     <DropdownMenuItem onSelect={() => onPay(js)} disabled={js.paymentStatus === 'Paid'}>
                      <CreditCard className="mr-2 h-4 w-4" /> Pay Now
                    </DropdownMenuItem>
                    {onCreateInvoice && (
                      <DropdownMenuItem onSelect={() => onCreateInvoice(js)}>
                        <FileText className="mr-2 h-4 w-4" /> Make Invoice
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => onEdit(js)}>
                      <Edit className="mr-2 h-4 w-4" /> Edit
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onDelete(js)} className="text-destructive focus:text-destructive">
                      <Trash2 className="mr-2 h-4 w-4" /> Delete
                    </DropdownMenuItem>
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

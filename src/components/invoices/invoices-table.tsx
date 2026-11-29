
'use client';

import { useState, useTransition, useMemo } from 'react';
import { format } from 'date-fns';
import { MoreHorizontal, Eye, Edit, Trash2, CheckCircle, Search, Building2, Filter, X, FileText, Truck } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { Invoice, CompanyProfile, InvoiceStatus } from '@/lib/types';
import { setInvoiceStatus } from '@/lib/server-actions-invoices';
import { useToast } from '@/hooks/use-toast';
import { MobileFilterSheet } from '@/components/mobile/mobile-filter-sheet';

type InvoicesTableProps = {
  invoices: Invoice[];
  companyProfiles: CompanyProfile[];
  onEdit: (invoice: Invoice) => void;
  onDelete: (invoice: Invoice) => void;
  onView: (invoice: Invoice) => void;
  onDeliveryEmail?: (invoice: Invoice) => void;
  onStatusChange: () => void;
};

export function InvoicesTable({ invoices, companyProfiles, onEdit, onDelete, onView, onDeliveryEmail, onStatusChange }: InvoicesTableProps) {
  const { toast } = useToast();
  const [isUpdating, startUpdateTransition] = useTransition();

  // Filter states
  const [companyFilter, setCompanyFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');

  const getProfileName = (profileId: string) => {
    return companyProfiles.find(p => p.id === profileId)?.name || 'Unknown';
  };

  const handleSetStatus = (id: string, status: InvoiceStatus) => {
    startUpdateTransition(async () => {
        const result = await setInvoiceStatus(id, status);
        if (result.success) {
            toast({ title: "Success", description: `Invoice marked as ${status}.` });
            onStatusChange();
        } else {
            toast({ variant: 'destructive', title: 'Error', description: result.message });
        }
    });
  };

  const getStatusClass = (status: InvoiceStatus) => {
      switch(status) {
          case 'Paid': return 'bg-emerald-600 text-white';
          case 'Partially Paid': return 'bg-amber-600 text-white';
          case 'Sent': return 'bg-blue-600 text-white';
          case 'Overdue': return 'bg-rose-600 text-white';
          case 'Refunded': return 'bg-purple-600 text-white';
          case 'Draft':
          default: return 'bg-slate-500 text-white';
      }
  };

  // Filtered invoices
  const filteredInvoices = useMemo(() => {
    return invoices.filter(inv => {
      // Company filter
      if (companyFilter !== 'all' && inv.companyProfileId !== companyFilter) {
        return false;
      }
      // Status filter
      if (statusFilter !== 'all' && inv.status !== statusFilter) {
        return false;
      }
      // Search filter
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase().trim();
        const invoiceIdMatch = (inv.invoiceId || '').toLowerCase().includes(term);
        const clientMatch = (inv.clientName || '').toLowerCase().includes(term);
        const companyMatch = (inv.companyName || '').toLowerCase().includes(term);
        const profileMatch = getProfileName(inv.companyProfileId).toLowerCase().includes(term);
        const notesMatch = (inv.notes || '').toLowerCase().includes(term);
        if (!invoiceIdMatch && !clientMatch && !companyMatch && !profileMatch && !notesMatch) {
          return false;
        }
      }
      return true;
    });
  }, [invoices, companyFilter, statusFilter, searchTerm, companyProfiles]);

  const hasActiveFilters = companyFilter !== 'all' || statusFilter !== 'all' || searchTerm.trim() !== '';
  const mobileFilterCount = (companyFilter !== 'all' ? 1 : 0) + (statusFilter !== 'all' ? 1 : 0);

  const resetFilters = () => {
    setCompanyFilter('all');
    setStatusFilter('all');
    setSearchTerm('');
  };

  if (invoices.length === 0) {
    return <div className="text-center text-muted-foreground p-10">No invoices created yet.</div>;
  }

  return (
    <div className="space-y-4">
      {/* Search & Filter Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between bg-muted/40 p-3.5 rounded-2xl border border-border/70">
        <div className="flex flex-1 flex-col sm:flex-row gap-3 items-stretch sm:items-center min-w-0">
          {/* Search Bar + Mobile Filter Trigger */}
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search Invoice ID, client, company..."
                className="pl-9 min-h-[44px] md:h-10 rounded-xl bg-background border-border/80 w-full"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground min-h-[36px] min-w-[36px] flex items-center justify-center"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <MobileFilterSheet
              title="Filter Invoices"
              activeCount={mobileFilterCount}
              onClear={() => {
                setCompanyFilter('all');
                setStatusFilter('all');
              }}
            >
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Company Profile</label>
                <Select value={companyFilter} onValueChange={setCompanyFilter}>
                  <SelectTrigger className="min-h-[44px] rounded-xl bg-background">
                    <SelectValue placeholder="All Companies" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Companies ({invoices.length})</SelectItem>
                    {companyProfiles.map(p => (
                      <SelectItem key={p.id} value={p.id!}>
                        {p.name} ({invoices.filter(inv => inv.companyProfileId === p.id).length})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Status</label>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="min-h-[44px] rounded-xl bg-background">
                    <SelectValue placeholder="All Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="Draft">Draft</SelectItem>
                    <SelectItem value="Sent">Sent</SelectItem>
                    <SelectItem value="Paid">Paid</SelectItem>
                    <SelectItem value="Partially Paid">Partially Paid</SelectItem>
                    <SelectItem value="Overdue">Overdue</SelectItem>
                    <SelectItem value="Refunded">Refunded</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </MobileFilterSheet>
          </div>

          {/* Desktop Filters */}
          <div className="hidden md:flex items-center gap-3">
            {/* Company Profile Filter */}
            <div className="min-w-[180px]">
              <Select value={companyFilter} onValueChange={setCompanyFilter}>
                <SelectTrigger className="h-10 rounded-xl bg-background border-border/80 font-medium">
                  <div className="flex items-center gap-2 truncate">
                    <Building2 className="h-4 w-4 text-indigo-500 shrink-0" />
                    <SelectValue placeholder="All Companies" />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    All Companies ({invoices.length})
                  </SelectItem>
                  {companyProfiles.map(p => {
                    const count = invoices.filter(inv => inv.companyProfileId === p.id).length;
                    return (
                      <SelectItem key={p.id} value={p.id!}>
                        {p.name} ({count})
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            {/* Status Filter */}
            <div className="min-w-[140px]">
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-10 rounded-xl bg-background border-border/80 font-medium">
                  <div className="flex items-center gap-2">
                    <Filter className="h-4 w-4 text-muted-foreground shrink-0" />
                    <SelectValue placeholder="All Status" />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="Draft">Draft</SelectItem>
                  <SelectItem value="Sent">Sent</SelectItem>
                  <SelectItem value="Paid">Paid</SelectItem>
                  <SelectItem value="Partially Paid">Partially Paid</SelectItem>
                  <SelectItem value="Overdue">Overdue</SelectItem>
                  <SelectItem value="Refunded">Refunded</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Reset Filters */}
            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={resetFilters}
                className="h-10 px-3 text-muted-foreground hover:text-foreground rounded-xl shrink-0"
              >
                <X className="mr-1.5 h-3.5 w-3.5" /> Clear Filters
              </Button>
            )}
          </div>
        </div>

        {/* Counter Badge */}
        <div className="text-xs font-semibold text-muted-foreground shrink-0 self-start sm:self-center">
          Showing {filteredInvoices.length} of {invoices.length}
        </div>
      </div>

      {/* Mobile Cards View */}
      <div className="md:hidden space-y-3">
        {filteredInvoices.length === 0 ? (
          <div className="border rounded-2xl p-8 text-center text-muted-foreground bg-card">
            <FileText className="h-8 w-8 text-muted-foreground/50 mx-auto mb-2" />
            <p className="text-sm font-medium">No invoices match your selected filters.</p>
            {hasActiveFilters && (
              <Button variant="outline" onClick={resetFilters} className="mt-3 min-h-[44px] rounded-xl">
                Reset Filters
              </Button>
            )}
          </div>
        ) : (
          filteredInvoices.map((invoice) => {
            const paid = typeof invoice.paidAmount === 'number' ? invoice.paidAmount : 0;
            const due =
              typeof invoice.dueAmount === 'number'
                ? Math.max(0, invoice.dueAmount)
                : Math.max(0, invoice.totalAmount - paid);

            return (
              <div
                key={invoice.id}
                className="rounded-2xl border bg-card p-4 shadow-sm space-y-3 overflow-hidden"
              >
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200/60">
                        {invoice.invoiceId}
                      </span>
                      <span className="text-xs text-muted-foreground font-medium">
                        {format(new Date(invoice.date), 'dd/MM/yyyy')}
                      </span>
                    </div>
                    <p className="font-bold text-sm text-foreground truncate">{invoice.clientName}</p>
                    {invoice.companyName && (
                      <p className="text-xs text-muted-foreground truncate">{invoice.companyName}</p>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <Badge className={cn('border-transparent font-semibold text-xs', getStatusClass(invoice.status))}>
                      {invoice.status}
                    </Badge>
                    {invoice.deliveryStatus && invoice.deliveryStatus !== 'Pending' && (
                      <Badge variant="outline" className="text-[11px] font-semibold">
                        {invoice.deliveryStatus}
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/40 p-2.5 text-xs">
                  <div className="min-w-0">
                    <span className="text-muted-foreground block">Company</span>
                    <span className="font-semibold truncate block">{getProfileName(invoice.companyProfileId)}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Paid / Due</span>
                    <span className="font-semibold">
                      £{paid.toFixed(2)} / £{due.toFixed(2)}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-muted-foreground block">Total</span>
                    <span className="font-black text-sm">£{invoice.totalAmount.toFixed(2)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => onView(invoice)}
                    className="flex-1 min-h-[44px] rounded-xl font-semibold text-xs"
                  >
                    <Eye className="mr-1.5 h-4 w-4 text-indigo-500" />
                    View &amp; Email
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="icon" className="min-h-[44px] min-w-[44px] rounded-xl shrink-0">
                        <MoreHorizontal className="h-4 w-4" />
                        <span className="sr-only">Invoice Actions</span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="rounded-xl shadow-lg border-border">
                      <DropdownMenuItem onSelect={() => onEdit(invoice)} className="min-h-[40px] cursor-pointer">
                        <Edit className="mr-2 h-4 w-4 text-amber-500" /> Edit
                      </DropdownMenuItem>
                      {onDeliveryEmail && (
                        <DropdownMenuItem onSelect={() => onDeliveryEmail(invoice)} className="min-h-[40px] cursor-pointer text-emerald-600 focus:text-emerald-600">
                          <Truck className="mr-2 h-4 w-4" /> Mark Delivered / Dispatched
                        </DropdownMenuItem>
                      )}
                      {invoice.status !== 'Overdue' && (
                        <DropdownMenuItem onSelect={() => handleSetStatus(invoice.id!, 'Overdue')} disabled={isUpdating} className="min-h-[40px] cursor-pointer text-rose-600 focus:text-rose-600">
                          <CheckCircle className="mr-2 h-4 w-4" /> Mark as Overdue
                        </DropdownMenuItem>
                      )}
                      {invoice.status !== 'Refunded' && (
                        <DropdownMenuItem onSelect={() => handleSetStatus(invoice.id!, 'Refunded')} disabled={isUpdating} className="min-h-[40px] cursor-pointer text-purple-600 focus:text-purple-600">
                          <CheckCircle className="mr-2 h-4 w-4" /> Mark as Refunded
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem onSelect={() => onDelete(invoice)} className="min-h-[40px] cursor-pointer text-destructive focus:text-destructive">
                        <Trash2 className="mr-2 h-4 w-4" /> Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Invoices Table */}
      <div className="hidden md:block border rounded-2xl overflow-hidden shadow-sm bg-card">
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead className="font-bold">Invoice ID</TableHead>
              <TableHead className="font-bold">Client</TableHead>
              <TableHead className="font-bold">Company Profile</TableHead>
              <TableHead className="font-bold">Date</TableHead>
              <TableHead className="font-bold">Status</TableHead>
              <TableHead className="font-bold text-right">Total</TableHead>
              <TableHead><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredInvoices.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <FileText className="h-8 w-8 text-muted-foreground/50" />
                    <p className="text-sm font-medium">No invoices match your selected filters.</p>
                    {hasActiveFilters && (
                      <Button variant="outline" size="sm" onClick={resetFilters} className="mt-1 rounded-xl">
                        Reset Filters
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredInvoices.map((invoice) => (
                <TableRow key={invoice.id} className="hover:bg-muted/40 transition-colors">
                  <TableCell className="font-bold text-foreground">
                    <span className="font-mono text-sm px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800/40">
                      {invoice.invoiceId}
                    </span>
                  </TableCell>
                  <TableCell>
                    <div className="font-semibold text-foreground">{invoice.clientName}</div>
                    {invoice.companyName && (
                      <div className="text-xs text-muted-foreground">{invoice.companyName}</div>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="font-medium bg-background text-foreground/80 border-border">
                      {getProfileName(invoice.companyProfileId)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm font-medium">
                    {format(new Date(invoice.date), 'dd/MM/yyyy')}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge className={cn('border-transparent font-semibold shadow-none text-xs px-2.5 py-0.5', getStatusClass(invoice.status))}>
                        {invoice.status}
                      </Badge>
                      {invoice.deliveryStatus === 'Delivered' && (
                        <Badge variant="outline" className="text-[11px] font-semibold border-emerald-300 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                          Delivered
                        </Badge>
                      )}
                      {invoice.deliveryStatus === 'Dispatched' && (
                        <Badge variant="outline" className="text-[11px] font-semibold border-blue-300 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                          Dispatched
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right font-black text-sm">
                    <div>£{invoice.totalAmount.toFixed(2)}</div>
                    {(typeof invoice.paidAmount === 'number' && invoice.paidAmount > 0) && (
                      <div className="text-[11px] font-medium text-muted-foreground">
                        Paid: £{invoice.paidAmount.toFixed(2)} &bull; Due: £
                        {(typeof invoice.dueAmount === 'number'
                          ? Math.max(0, invoice.dueAmount)
                          : Math.max(0, invoice.totalAmount - invoice.paidAmount)
                        ).toFixed(2)}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg hover:bg-muted">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="rounded-xl shadow-lg border-border">
                        <DropdownMenuItem onSelect={() => onView(invoice)} className="cursor-pointer">
                          <Eye className="mr-2 h-4 w-4 text-indigo-500" /> View
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => onEdit(invoice)} className="cursor-pointer">
                          <Edit className="mr-2 h-4 w-4 text-amber-500" /> Edit
                        </DropdownMenuItem>
                        {onDeliveryEmail && (
                          <DropdownMenuItem onSelect={() => onDeliveryEmail(invoice)} className="cursor-pointer text-emerald-600 focus:text-emerald-600">
                            <Truck className="mr-2 h-4 w-4" /> Mark Delivered / Dispatched
                          </DropdownMenuItem>
                        )}
                        {invoice.status !== 'Overdue' && (
                          <DropdownMenuItem onSelect={() => handleSetStatus(invoice.id!, 'Overdue')} disabled={isUpdating} className="cursor-pointer text-rose-600 focus:text-rose-600">
                            <CheckCircle className="mr-2 h-4 w-4" /> Mark as Overdue
                          </DropdownMenuItem>
                        )}
                        {invoice.status !== 'Refunded' && (
                          <DropdownMenuItem onSelect={() => handleSetStatus(invoice.id!, 'Refunded')} disabled={isUpdating} className="cursor-pointer text-purple-600 focus:text-purple-600">
                            <CheckCircle className="mr-2 h-4 w-4" /> Mark as Refunded
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onSelect={() => onDelete(invoice)} className="cursor-pointer text-destructive focus:text-destructive">
                          <Trash2 className="mr-2 h-4 w-4" /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

    
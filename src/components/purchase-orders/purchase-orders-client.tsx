'use client';

import { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { endOfDay, format, startOfDay } from 'date-fns';
import { DateRange } from 'react-day-picker';
import * as XLSX from 'xlsx';
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  ClipboardList,
  Edit,
  Eye,
  FileSpreadsheet,
  Loader2,
  MoreHorizontal,
  PackageCheck,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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
import { SimplePagination } from '@/components/ui/pagination';
import { MobileFilterSheet } from '@/components/mobile/mobile-filter-sheet';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { useSession } from '@/components/auth/session-provider';
import { getCompanyProfiles } from '@/lib/server-actions-invoices';
import { getSuppliers } from '@/lib/server-actions-suppliers';
import {
  deletePurchaseOrder,
  getPurchaseOrders,
  updatePurchaseOrderStatus,
} from '@/lib/server-actions-purchase-orders';
import { PurchaseOrderFormDialog } from './purchase-order-form-dialog';
import {
  getPoStatusBadgeClass,
  PurchaseOrderViewDialog,
} from './purchase-order-view-dialog';
import type { CompanyProfile, PurchaseOrder, PurchaseOrderStatus, Supplier } from '@/lib/types';

export function PurchaseOrdersClient() {
  const { toast } = useToast();
  const { operator } = useSession();
  const router = useRouter();

  const [companyProfiles, setCompanyProfiles] = useState<CompanyProfile[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [isLoading, startLoading] = useTransition();

  // Filters
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PurchaseOrderStatus>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [dateRange, setDateRange] = useState<DateRange | undefined>();

  // Pagination (20 records per page)
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(20);

  // Dialog states
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [poToEdit, setPoToEdit] = useState<PurchaseOrder | null>(null);
  const [poToView, setPoToView] = useState<PurchaseOrder | null>(null);
  const [poToDelete, setPoToDelete] = useState<PurchaseOrder | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);

  const loadData = useCallback(() => {
    startLoading(async () => {
      const [profilesData, poData, suppliersData] = await Promise.all([
        getCompanyProfiles(),
        getPurchaseOrders(),
        getSuppliers(),
      ]);
      setCompanyProfiles(profilesData);
      setPurchaseOrders(poData);
      setSuppliers(suppliersData);
    });
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const baseFiltered = useMemo(() => {
    return purchaseOrders.filter((po) => {
      if (selectedCompanyId !== 'all' && po.companyProfileId !== selectedCompanyId) {
        return false;
      }

      if (dateRange?.from) {
        const poTime = new Date(po.poDate).getTime();
        const fromTime = startOfDay(dateRange.from).getTime();
        const toTime = dateRange.to
          ? endOfDay(dateRange.to).getTime()
          : endOfDay(dateRange.from).getTime();
        if (poTime < fromTime || poTime > toTime) {
          return false;
        }
      }

      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase().trim();
        const itemsText = (po.items || [])
          .map((i) => `${i.item} ${i.description || ''}`)
          .join(' ')
          .toLowerCase();
        const match =
          (po.poNumber || '').toLowerCase().includes(term) ||
          (po.supplierName || '').toLowerCase().includes(term) ||
          (po.companyName || '').toLowerCase().includes(term) ||
          (po.purpose || '').toLowerCase().includes(term) ||
          (po.description || '').toLowerCase().includes(term) ||
          (po.linkedExId || '').toLowerCase().includes(term) ||
          itemsText.includes(term);
        if (!match) return false;
      }

      return true;
    });
  }, [purchaseOrders, selectedCompanyId, dateRange, searchTerm]);

  const visibleOrders = useMemo(() => {
    if (statusFilter === 'all') return baseFiltered;
    return baseFiltered.filter((po) => po.status === statusFilter);
  }, [baseFiltered, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(visibleOrders.length / rowsPerPage));
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(1);
    }
  }, [currentPage, totalPages]);

  const paginatedOrders = useMemo(() => {
    const start = (currentPage - 1) * rowsPerPage;
    return visibleOrders.slice(start, start + rowsPerPage);
  }, [visibleOrders, currentPage, rowsPerPage]);

  const statusCounts = useMemo(() => {
    return {
      all: baseFiltered.length,
      Issued: baseFiltered.filter((p) => p.status === 'Issued').length,
      Approved: baseFiltered.filter((p) => p.status === 'Approved').length,
      Purchased: baseFiltered.filter((p) => p.status === 'Purchased').length,
      Cancelled: baseFiltered.filter((p) => p.status === 'Cancelled').length,
    };
  }, [baseFiltered]);

  const handleStatusChange = async (po: PurchaseOrder, nextStatus: PurchaseOrderStatus) => {
    if (!po.id) return;
    setUpdatingStatusId(po.id);
    const res = await updatePurchaseOrderStatus(po.id, nextStatus, operator || 'System');
    setUpdatingStatusId(null);

    if (res.success) {
      toast({
        title: `PO ${nextStatus}`,
        description: res.message,
      });
      if (poToView?.id === po.id && res.purchaseOrder) {
        setPoToView(res.purchaseOrder);
      }
      loadData();
    } else {
      toast({
        variant: 'destructive',
        title: 'Status Update Failed',
        description: res.message,
      });
    }
  };

  const handleRecordExpense = (po: PurchaseOrder) => {
    if (!po.id) return;
    router.push(`/expensed?poId=${encodeURIComponent(po.id)}`);
  };

  const confirmDelete = async () => {
    if (!poToDelete?.id) return;
    setIsDeleting(true);
    const res = await deletePurchaseOrder(poToDelete.id);
    setIsDeleting(false);

    if (res.success) {
      toast({ title: 'Purchase Order Deleted', description: res.message });
      setPoToDelete(null);
      loadData();
    } else {
      toast({ variant: 'destructive', title: 'Delete Failed', description: res.message });
    }
  };

  const handleExportExcel = () => {
    if (visibleOrders.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Nothing to Export',
        description: 'No purchase orders match the current filter.',
      });
      return;
    }

    const rows = visibleOrders.map((po) => ({
      'PO Number': po.poNumber || '',
      Date: format(new Date(po.poDate), 'dd/MM/yyyy'),
      Company: po.companyName,
      Supplier: po.supplierName,
      Purpose: po.purpose,
      Description: po.description || '',
      Items: (po.items || []).map((i) => `${i.item} (x${i.quantity})`).join(', '),
      'Total Qty': (po.items || []).reduce((s, i) => s + (Number(i.quantity) || 0), 0),
      Status: po.status,
      'Linked Expense': po.linkedExId || '',
      'Issued By': po.issuedBy || 'System',
      'Approved By': po.approvedBy || '',
      'Purchased By': po.purchasedBy || '',
    }));

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Purchase Orders');
    XLSX.writeFile(workbook, `purchase_orders_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
    toast({
      title: 'Excel Exported',
      description: `Exported ${rows.length} purchase order(s).`,
    });
  };

  const hasFilters = Boolean(
    searchTerm.trim() || dateRange?.from || selectedCompanyId !== 'all' || statusFilter !== 'all'
  );
  const mobileFilterCount =
    (selectedCompanyId !== 'all' ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0) +
    (dateRange?.from ? 1 : 0);

  return (
    <div className="flex flex-col gap-6">
      {/* Top Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-2xl bg-gradient-to-tr from-indigo-600 to-sky-600 text-white shadow-md shrink-0">
              <ShoppingCart className="h-6 w-6" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight truncate">
              Purchase Orders
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Issue purchase orders, approve requests, mark purchased, and link supplier invoices into Expensed.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            asChild
            variant="outline"
            className="rounded-xl min-h-[44px] font-semibold"
          >
            <Link href="/contact-list?tab=suppliers">
              <Truck className="mr-2 h-4 w-4 text-indigo-600" />
              Suppliers
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            className="rounded-xl min-h-[44px] font-semibold"
          >
            <Link href="/expensed">
              <Receipt className="mr-2 h-4 w-4 text-indigo-600" />
              Expensed
            </Link>
          </Button>
          <Button
            onClick={() => {
              setPoToEdit(null);
              setIsFormOpen(true);
            }}
            disabled={companyProfiles.length === 0}
            className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-md min-h-[44px] px-4"
          >
            <Plus className="mr-2 h-4 w-4" />
            Issue PO
          </Button>
        </div>
      </div>

      {/* Pipeline Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[
          {
            key: 'all' as const,
            label: 'All Purchase Orders',
            count: statusCounts.all,
            accent: 'border-indigo-200/80',
          },
          {
            key: 'Issued' as const,
            label: 'Issued (Pending Approval)',
            count: statusCounts.Issued,
            accent: 'border-amber-300/80',
          },
          {
            key: 'Approved' as const,
            label: 'Approved',
            count: statusCounts.Approved,
            accent: 'border-sky-300/80',
          },
          {
            key: 'Purchased' as const,
            label: 'Purchased',
            count: statusCounts.Purchased,
            accent: 'border-emerald-300/80',
          },
        ].map((card) => {
          const active = statusFilter === card.key;
          return (
            <Card
              key={card.key}
              onClick={() => {
                setStatusFilter(card.key);
                setCurrentPage(1);
              }}
              className={cn(
                'cursor-pointer transition-all shadow-sm hover:border-indigo-400',
                active ? 'border-2 border-indigo-600 ring-2 ring-indigo-600/20' : card.accent
              )}
            >
              <CardContent className="p-4 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-muted-foreground truncate">
                    {card.label}
                  </p>
                  <p className="text-2xl font-black mt-1">{card.count}</p>
                </div>
                <Badge variant={active ? 'default' : 'secondary'} className="shrink-0">
                  {card.key === 'all' ? 'All' : card.key}
                </Badge>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Filters Toolbar */}
      <Card>
        <CardContent className="p-3.5 sm:p-4 space-y-3">
          {/* Mobile Search + Filter Sheet */}
          <div className="flex md:hidden items-center gap-2 min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search PO#, supplier, item..."
                className="pl-9 rounded-xl min-h-[44px] w-full"
              />
            </div>

            <MobileFilterSheet
              title="Filter Purchase Orders"
              activeCount={mobileFilterCount}
              onClear={() => {
                setSelectedCompanyId('all');
                setStatusFilter('all');
                setDateRange(undefined);
                setCurrentPage(1);
              }}
            >
              {companyProfiles.length > 0 && (
                <div className="space-y-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Company
                  </span>
                  <div className="grid grid-cols-1 gap-2">
                    <Button
                      type="button"
                      variant={selectedCompanyId === 'all' ? 'default' : 'outline'}
                      onClick={() => {
                        setSelectedCompanyId('all');
                        setCurrentPage(1);
                      }}
                      className="min-h-[44px] rounded-xl justify-start"
                    >
                      All Companies
                    </Button>
                    {companyProfiles.map((profile) => (
                      <Button
                        key={profile.id}
                        type="button"
                        variant={selectedCompanyId === profile.id ? 'default' : 'outline'}
                        onClick={() => {
                          setSelectedCompanyId(profile.id!);
                          setCurrentPage(1);
                        }}
                        className="min-h-[44px] rounded-xl justify-start"
                      >
                        <span className="truncate">{profile.name}</span>
                      </Button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Status
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(['all', 'Issued', 'Approved', 'Purchased', 'Cancelled'] as const).map((st) => (
                    <Button
                      key={st}
                      type="button"
                      variant={statusFilter === st ? 'default' : 'outline'}
                      onClick={() => {
                        setStatusFilter(st);
                        setCurrentPage(1);
                      }}
                      className="min-h-[44px] rounded-xl text-xs"
                    >
                      {st === 'all' ? 'All Statuses' : st}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Date Range
                </span>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      className={cn(
                        'w-full justify-start text-left font-normal rounded-xl min-h-[44px]',
                        !dateRange && 'text-muted-foreground'
                      )}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4 text-indigo-600" />
                      {dateRange?.from ? (
                        dateRange.to
                          ? `${format(dateRange.from, 'dd/MM/yyyy')} - ${format(dateRange.to, 'dd/MM/yyyy')}`
                          : format(dateRange.from, 'dd/MM/yyyy')
                      ) : (
                        <span>Pick Date Range</span>
                      )}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="center">
                    <Calendar
                      initialFocus
                      mode="range"
                      defaultMonth={dateRange?.from}
                      selected={dateRange}
                      onSelect={(range) => {
                        setDateRange(range);
                        setCurrentPage(1);
                      }}
                      numberOfMonths={1}
                    />
                  </PopoverContent>
                </Popover>
              </div>

              <Button
                type="button"
                variant="outline"
                onClick={handleExportExcel}
                disabled={visibleOrders.length === 0}
                className="w-full min-h-[44px] rounded-xl font-semibold border-emerald-300 text-emerald-700"
              >
                <FileSpreadsheet className="mr-2 h-4 w-4" />
                Export Excel (.xlsx)
              </Button>
            </MobileFilterSheet>

            <Button
              variant="outline"
              size="icon"
              onClick={loadData}
              disabled={isLoading}
              className="rounded-xl min-h-[44px] min-w-[44px] shrink-0"
              title="Refresh Purchase Orders"
            >
              <RefreshCw className={cn('h-4 w-4', isLoading && 'animate-spin')} />
            </Button>
          </div>

          {/* Desktop Company Filter Pills */}
          {companyProfiles.length > 0 && (
            <div className="hidden md:flex flex-wrap items-center gap-2 pb-1">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground mr-1">
                Company:
              </span>
              <Button
                type="button"
                variant={selectedCompanyId === 'all' ? 'default' : 'outline'}
                size="sm"
                onClick={() => {
                  setSelectedCompanyId('all');
                  setCurrentPage(1);
                }}
                className="rounded-xl h-8 text-xs font-semibold"
              >
                All Companies
              </Button>
              {companyProfiles.map((profile) => (
                <Button
                  key={profile.id}
                  type="button"
                  variant={selectedCompanyId === profile.id ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => {
                    setSelectedCompanyId(profile.id!);
                    setCurrentPage(1);
                  }}
                  className="rounded-xl h-8 text-xs font-semibold"
                >
                  {profile.name}
                </Button>
              ))}
            </div>
          )}

          {/* Desktop Search, Date Range & Actions */}
          <div className="hidden md:flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search by PO number, supplier, company, purpose, item..."
                className="pl-9 rounded-xl h-10"
              />
            </div>

            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    'justify-start text-left font-normal rounded-xl h-10 min-w-[240px]',
                    !dateRange && 'text-muted-foreground'
                  )}
                >
                  <CalendarIcon className="mr-2 h-4 w-4 text-indigo-600" />
                  {dateRange?.from ? (
                    dateRange.to
                      ? `${format(dateRange.from, 'dd/MM/yyyy')} - ${format(dateRange.to, 'dd/MM/yyyy')}`
                      : format(dateRange.from, 'dd/MM/yyyy')
                  ) : (
                    <span>Filter by Date Range</span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="end">
                <Calendar
                  initialFocus
                  mode="range"
                  defaultMonth={dateRange?.from}
                  selected={dateRange}
                  onSelect={(range) => {
                    setDateRange(range);
                    setCurrentPage(1);
                  }}
                  numberOfMonths={2}
                />
              </PopoverContent>
            </Popover>

            {hasFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearchTerm('');
                  setDateRange(undefined);
                  setSelectedCompanyId('all');
                  setStatusFilter('all');
                  setCurrentPage(1);
                }}
                className="rounded-xl h-10"
              >
                <X className="mr-1.5 h-4 w-4" />
                Clear
              </Button>
            )}

            <Button
              variant="outline"
              onClick={handleExportExcel}
              disabled={visibleOrders.length === 0}
              className="rounded-xl h-10 font-semibold border-emerald-300 text-emerald-700 hover:bg-emerald-50"
            >
              <FileSpreadsheet className="mr-2 h-4 w-4" />
              Export Excel (.xlsx)
            </Button>

            <Button
              variant="outline"
              size="icon"
              onClick={loadData}
              disabled={isLoading}
              className="rounded-xl h-10 w-10 shrink-0"
              title="Refresh Purchase Orders"
            >
              <RefreshCw className={cn('h-4 w-4', isLoading && 'animate-spin')} />
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Main Purchase Orders List */}
      {isLoading && purchaseOrders.length === 0 ? (
        <div className="flex justify-center p-12">
          <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
        </div>
      ) : companyProfiles.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center text-muted-foreground">
            No Company Profiles found. Create your company profiles under Admin &rarr; Company Profiles first.
          </CardContent>
        </Card>
      ) : (
        <Card className="overflow-hidden shadow-sm border-border/80">
          <CardHeader className="bg-muted/40 border-b px-4 sm:px-6 py-4">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-indigo-600" />
              <span>Purchase Orders ({visibleOrders.length})</span>
            </CardTitle>
            <CardDescription className="text-xs">
              Issue &rarr; Approve &rarr; Purchased &rarr; Link Supplier Invoice in Expensed
            </CardDescription>
          </CardHeader>

          <CardContent className="p-0">
            {visibleOrders.length === 0 ? (
              <div className="p-10 text-center text-sm text-muted-foreground">
                No purchase orders match your selected filters.
              </div>
            ) : (
              <>
                {/* Mobile Stacked Cards */}
                <div className="md:hidden p-3 space-y-3">
                  {paginatedOrders.map((po) => {
                    const totalQty = (po.items || []).reduce(
                      (s, it) => s + (Number(it.quantity) || 0),
                      0
                    );
                    const isUpdating = updatingStatusId === po.id;
                    return (
                      <div
                        key={po.id}
                        className="rounded-2xl border bg-background p-4 shadow-sm space-y-3 overflow-hidden"
                      >
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70">
                                {po.poNumber || '—'}
                              </span>
                              <Badge
                                variant="outline"
                                className={cn('text-[11px] font-semibold', getPoStatusBadgeClass(po.status))}
                              >
                                {po.status}
                              </Badge>
                              <span className="text-xs text-muted-foreground">
                                {format(new Date(po.poDate), 'dd/MM/yyyy')}
                              </span>
                            </div>
                            <p className="font-bold text-sm text-foreground break-words">
                              {po.supplierName}
                            </p>
                            <p className="text-xs text-muted-foreground break-words">
                              Purpose: {po.purpose}
                            </p>
                          </div>

                          <Badge variant="secondary" className="text-xs shrink-0 max-w-[125px] truncate">
                            {po.companyName}
                          </Badge>
                        </div>

                        <div className="rounded-xl bg-muted/40 p-2.5 text-xs space-y-1">
                          <div className="flex items-center justify-between text-muted-foreground">
                            <span>Items ({po.items?.length || 0})</span>
                            <span className="font-bold text-foreground">Total Qty: {totalQty}</span>
                          </div>
                          <p className="font-medium text-foreground break-words">
                            {(po.items || []).map((i) => `${i.item} × ${i.quantity}`).join(', ')}
                          </p>
                          {po.linkedExId && (
                            <div className="pt-1 flex items-center justify-between border-t border-border/60">
                              <span className="text-muted-foreground">Linked Expense:</span>
                              <Badge className="font-mono bg-emerald-600 text-white text-[10px]">
                                {po.linkedExId}
                              </Badge>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {po.status === 'Issued' && (
                            <Button
                              type="button"
                              disabled={isUpdating}
                              onClick={() => handleStatusChange(po, 'Approved')}
                              className="flex-1 min-h-[44px] rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold"
                            >
                              <CheckCircle2 className="mr-1.5 h-4 w-4" />
                              Approve
                            </Button>
                          )}

                          {po.status === 'Approved' && (
                            <Button
                              type="button"
                              disabled={isUpdating}
                              onClick={() => handleRecordExpense(po)}
                              className="flex-1 min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                            >
                              <Receipt className="mr-1.5 h-4 w-4" />
                              Record Expense
                            </Button>
                          )}

                          {po.status === 'Purchased' && (
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => handleRecordExpense(po)}
                              className="flex-1 min-h-[44px] rounded-xl text-xs font-semibold"
                            >
                              <Receipt className="mr-1.5 h-4 w-4 text-indigo-600" />
                              {po.linkedExId ? `Expense (${po.linkedExId})` : 'Link Expense'}
                            </Button>
                          )}

                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setPoToView(po)}
                            className="min-h-[44px] rounded-xl text-xs font-semibold px-3.5"
                          >
                            <Eye className="mr-1.5 h-4 w-4 text-indigo-600" />
                            View
                          </Button>

                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="outline"
                                size="icon"
                                className="min-h-[44px] min-w-[44px] rounded-xl shrink-0"
                              >
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="rounded-xl">
                              <DropdownMenuItem onSelect={() => setPoToView(po)} className="min-h-[40px]">
                                <Eye className="mr-2 h-4 w-4 text-indigo-500" /> View PO
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onSelect={() => {
                                  setPoToEdit(po);
                                  setIsFormOpen(true);
                                }}
                                className="min-h-[40px]"
                              >
                                <Edit className="mr-2 h-4 w-4 text-amber-500" /> Edit PO
                              </DropdownMenuItem>
                              {po.status === 'Issued' && (
                                <DropdownMenuItem
                                  onSelect={() => handleStatusChange(po, 'Approved')}
                                  className="min-h-[40px] text-sky-600"
                                >
                                  <CheckCircle2 className="mr-2 h-4 w-4" /> Approve PO
                                </DropdownMenuItem>
                              )}
                              {po.status === 'Approved' && (
                                <DropdownMenuItem
                                  onSelect={() => handleStatusChange(po, 'Purchased')}
                                  className="min-h-[40px] text-emerald-600"
                                >
                                  <PackageCheck className="mr-2 h-4 w-4" /> Mark Purchased
                                </DropdownMenuItem>
                              )}
                              {(po.status === 'Approved' || po.status === 'Purchased') && (
                                <DropdownMenuItem
                                  onSelect={() => handleRecordExpense(po)}
                                  className="min-h-[40px] text-indigo-600"
                                >
                                  <Receipt className="mr-2 h-4 w-4" /> Record Expense
                                </DropdownMenuItem>
                              )}
                              {po.status === 'Issued' && (
                                <DropdownMenuItem
                                  onSelect={() => handleStatusChange(po, 'Cancelled')}
                                  className="min-h-[40px] text-rose-600"
                                >
                                  <XCircle className="mr-2 h-4 w-4" /> Cancel PO
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onSelect={() => setPoToDelete(po)}
                                className="min-h-[40px] text-destructive focus:text-destructive"
                              >
                                <Trash2 className="mr-2 h-4 w-4" /> Delete
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-muted/20">
                      <TableRow>
                        <TableHead className="font-bold">PO #</TableHead>
                        <TableHead className="font-bold">Date</TableHead>
                        <TableHead className="font-bold">Company</TableHead>
                        <TableHead className="font-bold">Supplier</TableHead>
                        <TableHead className="font-bold">Purpose &amp; Description</TableHead>
                        <TableHead className="font-bold">Items / Qty</TableHead>
                        <TableHead className="font-bold">Status</TableHead>
                        <TableHead className="font-bold">Expense</TableHead>
                        <TableHead className="text-right font-bold">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedOrders.map((po) => {
                        const totalQty = (po.items || []).reduce(
                          (s, it) => s + (Number(it.quantity) || 0),
                          0
                        );
                        const isUpdating = updatingStatusId === po.id;
                        return (
                          <TableRow key={po.id} className="hover:bg-muted/30">
                            <TableCell className="whitespace-nowrap">
                              <span className="font-mono text-xs font-bold px-2 py-1 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70">
                                {po.poNumber || '—'}
                              </span>
                            </TableCell>
                            <TableCell className="whitespace-nowrap font-medium">
                              {format(new Date(po.poDate), 'dd/MM/yyyy')}
                            </TableCell>
                            <TableCell>
                              <Badge variant="secondary" className="font-medium whitespace-nowrap">
                                {po.companyName}
                              </Badge>
                            </TableCell>
                            <TableCell className="font-semibold">{po.supplierName}</TableCell>
                            <TableCell className="max-w-[240px]">
                              <div className="font-medium truncate">{po.purpose}</div>
                              {po.description && (
                                <div className="text-xs text-muted-foreground truncate">
                                  {po.description}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="max-w-[240px]">
                              <div className="text-xs font-semibold">
                                {(po.items || []).map((i) => `${i.item} (x${i.quantity})`).join(', ')}
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                Total Qty: {totalQty}
                              </div>
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant="outline"
                                className={cn('font-semibold whitespace-nowrap', getPoStatusBadgeClass(po.status))}
                              >
                                {po.status}
                              </Badge>
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {po.linkedExId ? (
                                <Badge className="font-mono bg-emerald-600 text-white">
                                  {po.linkedExId}
                                </Badge>
                              ) : (
                                <span className="text-xs text-muted-foreground">—</span>
                              )}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1.5">
                                {po.status === 'Issued' && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    disabled={isUpdating}
                                    onClick={() => handleStatusChange(po, 'Approved')}
                                    className="h-8 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold"
                                  >
                                    {isUpdating ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <>
                                        <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                                        Approve
                                      </>
                                    )}
                                  </Button>
                                )}

                                {po.status === 'Approved' && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => handleRecordExpense(po)}
                                    className="h-8 rounded-lg border-indigo-300 text-indigo-700 hover:bg-indigo-50 text-xs font-semibold"
                                  >
                                    <Receipt className="mr-1 h-3.5 w-3.5" />
                                    Record Expense
                                  </Button>
                                )}

                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg">
                                      <MoreHorizontal className="h-4 w-4" />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end" className="rounded-xl">
                                    <DropdownMenuItem onSelect={() => setPoToView(po)}>
                                      <Eye className="mr-2 h-4 w-4 text-indigo-500" /> View Details
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      onSelect={() => {
                                        setPoToEdit(po);
                                        setIsFormOpen(true);
                                      }}
                                    >
                                      <Edit className="mr-2 h-4 w-4 text-amber-500" /> Edit
                                    </DropdownMenuItem>
                                    {po.status === 'Issued' && (
                                      <DropdownMenuItem
                                        onSelect={() => handleStatusChange(po, 'Approved')}
                                        className="text-sky-600"
                                      >
                                        <CheckCircle2 className="mr-2 h-4 w-4" /> Approve PO
                                      </DropdownMenuItem>
                                    )}
                                    {po.status === 'Approved' && (
                                      <DropdownMenuItem
                                        onSelect={() => handleStatusChange(po, 'Purchased')}
                                        className="text-emerald-600"
                                      >
                                        <PackageCheck className="mr-2 h-4 w-4" /> Mark as Purchased
                                      </DropdownMenuItem>
                                    )}
                                    {(po.status === 'Approved' || po.status === 'Purchased') && (
                                      <DropdownMenuItem
                                        onSelect={() => handleRecordExpense(po)}
                                        className="text-indigo-600"
                                      >
                                        <Receipt className="mr-2 h-4 w-4" /> Record Expense
                                      </DropdownMenuItem>
                                    )}
                                    {po.status === 'Issued' && (
                                      <DropdownMenuItem
                                        onSelect={() => handleStatusChange(po, 'Cancelled')}
                                        className="text-rose-600"
                                      >
                                        <XCircle className="mr-2 h-4 w-4" /> Cancel PO
                                      </DropdownMenuItem>
                                    )}
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      onSelect={() => setPoToDelete(po)}
                                      className="text-destructive focus:text-destructive"
                                    >
                                      <Trash2 className="mr-2 h-4 w-4" /> Delete
                                    </DropdownMenuItem>
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                <SimplePagination
                  currentPage={currentPage}
                  totalPages={totalPages}
                  onPageChange={setCurrentPage}
                  rowsPerPage={rowsPerPage}
                  onRowsPerPageChange={setRowsPerPage}
                  rowsPerPageOptions={[20, 40, 60, 100]}
                  className="px-4 py-3 border-t bg-muted/10"
                />
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* Form Dialog */}
      <PurchaseOrderFormDialog
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setPoToEdit(null);
        }}
        companyProfiles={companyProfiles}
        suppliers={suppliers}
        defaultCompanyId={selectedCompanyId !== 'all' ? selectedCompanyId : companyProfiles[0]?.id}
        poToEdit={poToEdit}
        onSaved={loadData}
        onSuppliersUpdated={loadData}
      />

      {/* Detail View Dialog */}
      <PurchaseOrderViewDialog
        purchaseOrder={poToView}
        isOpen={!!poToView}
        onClose={() => setPoToView(null)}
        onEdit={(po) => {
          setPoToEdit(po);
          setIsFormOpen(true);
        }}
        onDelete={setPoToDelete}
        onStatusChange={handleStatusChange}
        onRecordExpense={handleRecordExpense}
      />

      {/* Delete Confirmation */}
      <AlertDialog open={!!poToDelete} onOpenChange={() => setPoToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Purchase Order?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete{' '}
              <strong>
                {poToDelete?.poNumber} ({poToDelete?.supplierName})
              </strong>
              .
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={isDeleting}
              className="bg-destructive hover:bg-destructive/90 text-white"
            >
              {isDeleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

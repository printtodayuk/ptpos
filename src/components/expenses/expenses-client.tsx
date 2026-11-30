'use client';

import { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { endOfDay, format, startOfDay } from 'date-fns';
import { DateRange } from 'react-day-picker';
import * as XLSX from 'xlsx';
import {
  Building2,
  Calendar as CalendarIcon,
  ClipboardList,
  Edit,
  Eye,
  FileSpreadsheet,
  Loader2,
  MoreHorizontal,
  Paperclip,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
  X,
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
import { getCompanyProfiles } from '@/lib/server-actions-invoices';
import { deleteExpense, getExpenses } from '@/lib/server-actions-expenses';
import { getPurchaseOrders } from '@/lib/server-actions-purchase-orders';
import { ExpenseFormDialog } from './expense-form-dialog';
import { ExpenseViewDialog, formatVatModeLabel } from './expense-view-dialog';
import type { CompanyProfile, Expense, PurchaseOrder } from '@/lib/types';

export function ExpensesClient() {
  const { toast } = useToast();
  const [companyProfiles, setCompanyProfiles] = useState<CompanyProfile[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [isLoading, startLoading] = useTransition();

  // Filters
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [dateRange, setDateRange] = useState<DateRange | undefined>();

  // Pagination (20 records per page)
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(20);

  // Dialog states
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formDefaultCompanyId, setFormDefaultCompanyId] = useState<string | undefined>();
  const [formDefaultPoId, setFormDefaultPoId] = useState<string | null>(null);
  const [expenseToEdit, setExpenseToEdit] = useState<Expense | null>(null);
  const [expenseToView, setExpenseToView] = useState<Expense | null>(null);
  const [expenseToDelete, setExpenseToDelete] = useState<Expense | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadData = useCallback(() => {
    startLoading(async () => {
      const [profilesData, expensesData, posData] = await Promise.all([
        getCompanyProfiles(),
        getExpenses(),
        getPurchaseOrders(),
      ]);
      setCompanyProfiles(profilesData);
      setExpenses(expensesData);
      setPurchaseOrders(posData);
    });
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // If navigated with ?poId=..., open Add Expense pre-linked to that PO once data is loaded
  useEffect(() => {
    if (typeof window === 'undefined' || purchaseOrders.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const poId = params.get('poId');
    if (poId) {
      const targetPo = purchaseOrders.find((p) => p.id === poId);
      if (targetPo) {
        setExpenseToEdit(null);
        setFormDefaultPoId(targetPo.id || null);
        setFormDefaultCompanyId(targetPo.companyProfileId);
        setIsFormOpen(true);
        window.history.replaceState({}, '', '/expensed');
      }
    }
  }, [purchaseOrders]);

  // Expenses matching date range & search (before company filter, used for summary cards)
  const dateAndSearchFiltered = useMemo(() => {
    return expenses.filter((exp) => {
      if (dateRange?.from) {
        const expTime = new Date(exp.spentDate).getTime();
        const fromTime = startOfDay(dateRange.from).getTime();
        const toTime = dateRange.to
          ? endOfDay(dateRange.to).getTime()
          : endOfDay(dateRange.from).getTime();
        if (expTime < fromTime || expTime > toTime) {
          return false;
        }
      }

      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase().trim();
        const exIdMatch = (exp.exId || '').toLowerCase().includes(term);
        const poMatch = (exp.poNumber || '').toLowerCase().includes(term);
        const supplierMatch = (exp.supplierName || '').toLowerCase().includes(term);
        const refMatch = (exp.reference || '').toLowerCase().includes(term);
        const compMatch = (exp.companyName || '').toLowerCase().includes(term);
        const noteMatch = (exp.notes || '').toLowerCase().includes(term);
        const opMatch = (exp.operator || '').toLowerCase().includes(term);
        if (!exIdMatch && !poMatch && !supplierMatch && !refMatch && !compMatch && !noteMatch && !opMatch) {
          return false;
        }
      }

      return true;
    });
  }, [expenses, dateRange, searchTerm]);

  // Final filtered list including selected company filter
  const visibleExpenses = useMemo(() => {
    if (selectedCompanyId === 'all') return dateAndSearchFiltered;
    return dateAndSearchFiltered.filter((e) => e.companyProfileId === selectedCompanyId);
  }, [dateAndSearchFiltered, selectedCompanyId]);

  // Reset pagination cleanly when filters shrink results
  const totalPages = Math.max(1, Math.ceil(visibleExpenses.length / rowsPerPage));
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(1);
    }
  }, [currentPage, totalPages]);

  const paginatedExpenses = useMemo(() => {
    const start = (currentPage - 1) * rowsPerPage;
    return visibleExpenses.slice(start, start + rowsPerPage);
  }, [visibleExpenses, currentPage, rowsPerPage]);

  // Summary stats for each of the 3 companies
  const companySummaries = useMemo(() => {
    return companyProfiles.map((profile) => {
      const items = dateAndSearchFiltered.filter((e) => e.companyProfileId === profile.id);
      const totalNet = items.reduce((s, e) => s + (Number(e.netAmount) || 0), 0);
      const totalVat = items.reduce((s, e) => s + (Number(e.vatAmount) || 0), 0);
      const totalGross = items.reduce((s, e) => s + (Number(e.totalAmount) || 0), 0);
      return {
        profile,
        count: items.length,
        totalNet,
        totalVat,
        totalGross,
      };
    });
  }, [companyProfiles, dateAndSearchFiltered]);

  const visibleTotals = useMemo(() => {
    return {
      net: visibleExpenses.reduce((s, e) => s + (Number(e.netAmount) || 0), 0),
      vat: visibleExpenses.reduce((s, e) => s + (Number(e.vatAmount) || 0), 0),
      gross: visibleExpenses.reduce((s, e) => s + (Number(e.totalAmount) || 0), 0),
    };
  }, [visibleExpenses]);

  const handleSelectCompany = (id: string) => {
    setSelectedCompanyId((prev) => (prev === id ? 'all' : id));
    setCurrentPage(1);
  };

  const handleOpenAdd = (companyId?: string) => {
    setExpenseToEdit(null);
    setFormDefaultPoId(null);
    const activeDefault =
      companyId ||
      (selectedCompanyId !== 'all' ? selectedCompanyId : companyProfiles[0]?.id);
    setFormDefaultCompanyId(activeDefault);
    setIsFormOpen(true);
  };

  const handleOpenEdit = (expense: Expense) => {
    setExpenseToEdit(expense);
    setFormDefaultPoId(expense.purchaseOrderId || null);
    setFormDefaultCompanyId(expense.companyProfileId);
    setIsFormOpen(true);
  };

  const confirmDelete = async () => {
    if (!expenseToDelete?.id) return;
    setIsDeleting(true);
    const res = await deleteExpense(expenseToDelete.id);
    setIsDeleting(false);

    if (res.success) {
      toast({ title: 'Expense Deleted', description: 'Expense record has been removed.' });
      setExpenseToDelete(null);
      loadData();
    } else {
      toast({ variant: 'destructive', title: 'Delete Failed', description: res.message });
    }
  };

  const handleExportExcel = () => {
    if (visibleExpenses.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Nothing to Export',
        description: 'No expenses match the current filter.',
      });
      return;
    }

    // Include all expense fields EXCEPT attached docs
    const dataRows = visibleExpenses.map((e) => ({
      ExID: e.exId || '',
      'Spent Date': format(new Date(e.spentDate), 'dd/MM/yyyy'),
      Company: e.companyName,
      'PO Number': e.poNumber || '',
      Supplier: e.supplierName || '',
      Reference: e.reference,
      'VAT Option': formatVatModeLabel(e.vatMode),
      'Net Amount (£)': Number(e.netAmount || 0).toFixed(2),
      'VAT Amount (£)': Number(e.vatAmount || 0).toFixed(2),
      'Total Amount (£)': Number(e.totalAmount || 0).toFixed(2),
      Notes: e.notes || '',
      Operator: e.operator || 'System',
    }));

    dataRows.push({
      ExID: 'TOTAL',
      'Spent Date': '',
      Company: '',
      'PO Number': '',
      Supplier: '',
      Reference: `${visibleExpenses.length} item(s)`,
      'VAT Option': '',
      'Net Amount (£)': visibleTotals.net.toFixed(2),
      'VAT Amount (£)': visibleTotals.vat.toFixed(2),
      'Total Amount (£)': visibleTotals.gross.toFixed(2),
      Notes: '',
      Operator: '',
    });

    const activeCompany = companyProfiles.find((p) => p.id === selectedCompanyId);
    const sheetLabel = activeCompany ? activeCompany.name : 'All Expenses';
    const filePrefix = activeCompany
      ? `expenses_${activeCompany.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`
      : 'expenses_report';

    const worksheet = XLSX.utils.json_to_sheet(dataRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetLabel.slice(0, 31));

    const dateSuffix = dateRange?.from
      ? `_${format(dateRange.from, 'yyyy-MM-dd')}${dateRange.to ? `_to_${format(dateRange.to, 'yyyy-MM-dd')}` : ''}`
      : `_${format(new Date(), 'yyyy-MM-dd')}`;

    XLSX.writeFile(workbook, `${filePrefix}${dateSuffix}.xlsx`);
    toast({
      title: 'Excel Exported',
      description: `Exported ${visibleExpenses.length} expense(s) to Excel.`,
    });
  };

  const hasFilters = Boolean(searchTerm.trim() || dateRange?.from || selectedCompanyId !== 'all');
  const mobileFilterCount = (selectedCompanyId !== 'all' ? 1 : 0) + (dateRange?.from ? 1 : 0);

  return (
    <div className="flex flex-col gap-6">
      {/* Top Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-2xl bg-gradient-to-tr from-indigo-600 to-purple-600 text-white shadow-md">
              <Receipt className="h-6 w-6" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">Expensed</h1>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Track company expenses with VAT calculation, AWS S3 receipt storage, A4 document preview, and Excel export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" className="rounded-xl min-h-[44px] font-semibold">
            <Link href="/purchase-orders">
              <ShoppingCart className="mr-2 h-4 w-4 text-indigo-600" />
              Purchase Orders
            </Link>
          </Button>
          <Button
            onClick={() => handleOpenAdd()}
            disabled={companyProfiles.length === 0}
            className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-md min-h-[44px] px-4"
          >
            <Plus className="mr-2 h-4 w-4" />
            Add Expense
          </Button>
        </div>
      </div>

      {/* 3 Clickable Company Summary Cards */}
      {companySummaries.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {companySummaries.map(({ profile, count, totalNet, totalVat, totalGross }) => {
            const isSelected = selectedCompanyId === profile.id;
            return (
              <Card
                key={profile.id}
                onClick={() => handleSelectCompany(profile.id!)}
                className={cn(
                  'cursor-pointer transition-all shadow-sm overflow-hidden hover:border-indigo-400',
                  isSelected
                    ? 'border-2 border-indigo-600 ring-2 ring-indigo-600/20'
                    : 'border-indigo-200/70 dark:border-indigo-900/50'
                )}
              >
                <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0 bg-muted/30">
                  <div className="flex items-center gap-2 min-w-0">
                    <Building2 className="h-4 w-4 text-indigo-600 shrink-0" />
                    <CardTitle className="text-sm font-bold truncate">{profile.name}</CardTitle>
                  </div>
                  <Badge variant={isSelected ? 'default' : 'secondary'} className="text-xs shrink-0">
                    {count} entries
                  </Badge>
                </CardHeader>
                <CardContent className="pt-4 space-y-2">
                  <div className="text-2xl font-black text-foreground">
                    £{totalGross.toFixed(2)}
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Net: £{totalNet.toFixed(2)}</span>
                    <span>VAT: £{totalVat.toFixed(2)}</span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Filter & Export Toolbar */}
      <Card>
        <CardContent className="p-3.5 sm:p-4 space-y-3">
          {/* Mobile Search + Filter Drawer + Add/Refresh */}
          <div className="flex md:hidden items-center gap-2 min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search ExID, ref, notes..."
                className="pl-9 rounded-xl min-h-[44px] w-full"
              />
            </div>

            <MobileFilterSheet
              title="Filter Expenses"
              activeCount={mobileFilterCount}
              onClear={() => {
                setSelectedCompanyId('all');
                setDateRange(undefined);
                setCurrentPage(1);
              }}
            >
              {companyProfiles.length > 0 && (
                <div className="space-y-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Company</span>
                  <div className="grid grid-cols-1 gap-2">
                    <Button
                      type="button"
                      variant={selectedCompanyId === 'all' ? 'default' : 'outline'}
                      onClick={() => {
                        setSelectedCompanyId('all');
                        setCurrentPage(1);
                      }}
                      className="min-h-[44px] rounded-xl justify-between"
                    >
                      <span>All Companies</span>
                      <Badge variant="secondary">{dateAndSearchFiltered.length}</Badge>
                    </Button>
                    {companySummaries.map(({ profile, count }) => (
                      <Button
                        key={profile.id}
                        type="button"
                        variant={selectedCompanyId === profile.id ? 'default' : 'outline'}
                        onClick={() => {
                          setSelectedCompanyId(profile.id!);
                          setCurrentPage(1);
                        }}
                        className="min-h-[44px] rounded-xl justify-between"
                      >
                        <span className="truncate">{profile.name}</span>
                        <Badge variant="secondary">{count}</Badge>
                      </Button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Date Range</span>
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
                disabled={visibleExpenses.length === 0}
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
              title="Refresh expenses"
            >
              <RefreshCw className={cn('h-4 w-4', isLoading && 'animate-spin')} />
            </Button>
          </div>

          {/* Desktop Quick Company Filter Pills */}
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
                All Companies ({dateAndSearchFiltered.length})
              </Button>
              {companySummaries.map(({ profile, count }) => (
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
                  {profile.name} ({count})
                </Button>
              ))}
            </div>
          )}

          {/* Desktop Search, Date & Export Row */}
          <div className="hidden md:flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search by ExID, reference, company, notes..."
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
                    dateRange.to ? (
                      <>
                        {format(dateRange.from, 'dd/MM/yyyy')} - {format(dateRange.to, 'dd/MM/yyyy')}
                      </>
                    ) : (
                      format(dateRange.from, 'dd/MM/yyyy')
                    )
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
                {dateRange && (
                  <div className="p-2 border-t flex justify-end">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setDateRange(undefined);
                        setCurrentPage(1);
                      }}
                      className="text-xs"
                    >
                      Clear Date Range
                    </Button>
                  </div>
                )}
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
              disabled={visibleExpenses.length === 0}
              className="rounded-xl h-10 font-semibold border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300"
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
              title="Refresh expenses"
            >
              <RefreshCw className={cn('h-4 w-4', isLoading && 'animate-spin')} />
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Unified Expenses Table (20 records per page) */}
      {isLoading && expenses.length === 0 ? (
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
          <CardHeader className="bg-muted/40 border-b px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-bold">
                {selectedCompanyId === 'all'
                  ? 'All Company Expenses'
                  : `${companyProfiles.find((p) => p.id === selectedCompanyId)?.name || 'Company'} Expenses`}
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">
                {visibleExpenses.length} expense(s) &bull; Net: £{visibleTotals.net.toFixed(2)} &bull; VAT: £
                {visibleTotals.vat.toFixed(2)} &bull; Total: <strong>£{visibleTotals.gross.toFixed(2)}</strong>
              </CardDescription>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            {visibleExpenses.length === 0 ? (
              <div className="p-10 text-center text-sm text-muted-foreground">
                No expenses match your selected filters.
              </div>
            ) : (
              <>
                {/* Mobile Cards View */}
                <div className="md:hidden p-3 space-y-3">
                  {paginatedExpenses.map((exp) => (
                    <div
                      key={exp.id}
                      className="rounded-2xl border bg-background p-4 shadow-sm space-y-3 overflow-hidden"
                    >
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70">
                              {exp.exId || '—'}
                            </span>
                            {exp.poNumber && (
                              <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200/70 inline-flex items-center gap-1">
                                <ClipboardList className="h-3 w-3" />
                                {exp.poNumber}
                              </span>
                            )}
                            <span className="text-xs text-muted-foreground font-medium">
                              {format(new Date(exp.spentDate), 'dd/MM/yyyy')}
                            </span>
                          </div>
                          <p className="font-bold text-sm text-foreground break-words">{exp.reference}</p>
                          {exp.supplierName && (
                            <p className="text-xs font-medium text-muted-foreground break-words">
                              Supplier: {exp.supplierName}
                            </p>
                          )}
                          {exp.notes && (
                            <p className="text-xs text-muted-foreground break-words">{exp.notes}</p>
                          )}
                        </div>
                        <Badge variant="secondary" className="text-xs font-medium shrink-0 max-w-[130px] truncate">
                          {exp.companyName}
                        </Badge>
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/40 p-2.5 text-xs">
                        <div>
                          <span className="text-muted-foreground block">Net</span>
                          <span className="font-semibold">£{Number(exp.netAmount || 0).toFixed(2)}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground block">VAT</span>
                          <span className="font-semibold">£{Number(exp.vatAmount || 0).toFixed(2)}</span>
                        </div>
                        <div className="text-right">
                          <span className="text-muted-foreground block">Total</span>
                          <span className="font-black text-sm">£{Number(exp.totalAmount || 0).toFixed(2)}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setExpenseToView(exp)}
                          className="flex-1 min-h-[44px] rounded-xl text-xs font-semibold"
                        >
                          {exp.attachmentUrl ? (
                            <>
                              <Paperclip className="mr-1.5 h-4 w-4 text-indigo-600" />
                              View &amp; Preview Doc
                            </>
                          ) : (
                            <>
                              <Eye className="mr-1.5 h-4 w-4 text-indigo-600" />
                              View Details
                            </>
                          )}
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="outline" size="icon" className="min-h-[44px] min-w-[44px] rounded-xl shrink-0">
                              <MoreHorizontal className="h-4 w-4" />
                              <span className="sr-only">Actions</span>
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="rounded-xl shadow-lg border-border">
                            <DropdownMenuItem onSelect={() => setExpenseToView(exp)} className="min-h-[40px] cursor-pointer">
                              <Eye className="mr-2 h-4 w-4 text-indigo-500" /> View
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => handleOpenEdit(exp)} className="min-h-[40px] cursor-pointer">
                              <Edit className="mr-2 h-4 w-4 text-amber-500" /> Edit
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onSelect={() => setExpenseToDelete(exp)}
                              className="min-h-[40px] cursor-pointer text-destructive focus:text-destructive"
                            >
                              <Trash2 className="mr-2 h-4 w-4" /> Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table View */}
                <div className="hidden md:block overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-muted/20">
                      <TableRow>
                        <TableHead className="font-bold">ExID</TableHead>
                        <TableHead className="font-bold">Spent Date</TableHead>
                        <TableHead className="font-bold">Company</TableHead>
                        <TableHead className="font-bold">PO / Supplier</TableHead>
                        <TableHead className="font-bold">Reference</TableHead>
                        <TableHead className="font-bold hidden lg:table-cell">VAT Mode</TableHead>
                        <TableHead className="font-bold text-right">Net (£)</TableHead>
                        <TableHead className="font-bold text-right">VAT (£)</TableHead>
                        <TableHead className="font-bold text-right">Total (£)</TableHead>
                        <TableHead className="font-bold text-center">Doc</TableHead>
                        <TableHead className="text-right">
                          <span className="sr-only">Actions</span>
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedExpenses.map((exp) => (
                        <TableRow key={exp.id} className="hover:bg-muted/30">
                          <TableCell className="whitespace-nowrap">
                            <span className="font-mono text-xs font-bold px-2 py-1 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/50">
                              {exp.exId || '—'}
                            </span>
                          </TableCell>
                          <TableCell className="font-medium whitespace-nowrap">
                            {format(new Date(exp.spentDate), 'dd/MM/yyyy')}
                          </TableCell>
                          <TableCell>
                            <Badge variant="secondary" className="font-medium whitespace-nowrap">
                              {exp.companyName}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {exp.poNumber ? (
                              <div className="space-y-0.5">
                                <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200/70 inline-block">
                                  {exp.poNumber}
                                </span>
                                {exp.supplierName && (
                                  <div className="text-xs text-muted-foreground truncate max-w-[160px]">
                                    {exp.supplierName}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell className="font-semibold">
                            <div>{exp.reference}</div>
                            {exp.notes && (
                              <div className="text-xs text-muted-foreground font-normal truncate max-w-[220px]">
                                {exp.notes}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="hidden lg:table-cell">
                            <Badge variant="outline" className="text-xs font-medium">
                              {formatVatModeLabel(exp.vatMode)}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">£{Number(exp.netAmount || 0).toFixed(2)}</TableCell>
                          <TableCell className="text-right">£{Number(exp.vatAmount || 0).toFixed(2)}</TableCell>
                          <TableCell className="text-right font-bold">
                            £{Number(exp.totalAmount || 0).toFixed(2)}
                          </TableCell>
                          <TableCell className="text-center">
                            {exp.attachmentUrl ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setExpenseToView(exp)}
                                className="h-7 px-2 text-xs text-indigo-600 hover:text-indigo-700"
                              >
                                <Paperclip className="h-3.5 w-3.5 mr-1" />
                                Preview
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg hover:bg-muted">
                                  <MoreHorizontal className="h-4 w-4" />
                                  <span className="sr-only">Actions</span>
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="rounded-xl shadow-lg border-border">
                                <DropdownMenuItem onSelect={() => setExpenseToView(exp)} className="cursor-pointer">
                                  <Eye className="mr-2 h-4 w-4 text-indigo-500" /> View
                                </DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => handleOpenEdit(exp)} className="cursor-pointer">
                                  <Edit className="mr-2 h-4 w-4 text-amber-500" /> Edit
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  onSelect={() => setExpenseToDelete(exp)}
                                  className="cursor-pointer text-destructive focus:text-destructive"
                                >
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

      {/* Create / Edit Expense Dialog (Split-Screen with Full A4 Preview on Left) */}
      <ExpenseFormDialog
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setExpenseToEdit(null);
          setFormDefaultPoId(null);
        }}
        companyProfiles={companyProfiles}
        purchaseOrders={purchaseOrders}
        defaultCompanyId={formDefaultCompanyId}
        defaultPurchaseOrderId={formDefaultPoId}
        expenseToEdit={expenseToEdit}
        onSaved={loadData}
      />

      {/* View Expense Dialog (Split-Screen with Full A4 Preview on Left) */}
      <ExpenseViewDialog
        expense={expenseToView}
        isOpen={!!expenseToView}
        onClose={() => setExpenseToView(null)}
        onEdit={handleOpenEdit}
        onDelete={setExpenseToDelete}
      />

      {/* Delete Confirmation */}
      <AlertDialog open={!!expenseToDelete} onOpenChange={() => setExpenseToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Expense?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete expense{' '}
              <strong>
                {expenseToDelete?.exId ? `${expenseToDelete.exId} — ` : ''}
                {expenseToDelete?.reference}
              </strong>{' '}
              (£{Number(expenseToDelete?.totalAmount || 0).toFixed(2)}) and its attached S3 file if present.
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

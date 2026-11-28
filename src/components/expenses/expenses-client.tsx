'use client';

import { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import { endOfDay, format, startOfDay } from 'date-fns';
import { DateRange } from 'react-day-picker';
import * as XLSX from 'xlsx';
import {
  Building2,
  Calendar as CalendarIcon,
  Edit,
  Eye,
  FileSpreadsheet,
  Loader2,
  Paperclip,
  Plus,
  Receipt,
  RefreshCw,
  Search,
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { getCompanyProfiles } from '@/lib/server-actions-invoices';
import { deleteExpense, getExpenses } from '@/lib/server-actions-expenses';
import { ExpenseFormDialog } from './expense-form-dialog';
import { ExpenseViewDialog, formatVatModeLabel } from './expense-view-dialog';
import type { CompanyProfile, Expense } from '@/lib/types';

export function ExpensesClient() {
  const { toast } = useToast();
  const [companyProfiles, setCompanyProfiles] = useState<CompanyProfile[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [isLoading, startLoading] = useTransition();

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [dateRange, setDateRange] = useState<DateRange | undefined>();

  // Dialog states
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formDefaultCompanyId, setFormDefaultCompanyId] = useState<string | undefined>();
  const [expenseToEdit, setExpenseToEdit] = useState<Expense | null>(null);
  const [expenseToView, setExpenseToView] = useState<Expense | null>(null);
  const [expenseToDelete, setExpenseToDelete] = useState<Expense | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadData = useCallback(() => {
    startLoading(async () => {
      const [profilesData, expensesData] = await Promise.all([
        getCompanyProfiles(),
        getExpenses(),
      ]);
      setCompanyProfiles(profilesData);
      setExpenses(expensesData);
    });
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Filtered expenses across date range & search
  const filteredExpenses = useMemo(() => {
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
        const refMatch = (exp.reference || '').toLowerCase().includes(term);
        const compMatch = (exp.companyName || '').toLowerCase().includes(term);
        const noteMatch = (exp.notes || '').toLowerCase().includes(term);
        const opMatch = (exp.operator || '').toLowerCase().includes(term);
        if (!refMatch && !compMatch && !noteMatch && !opMatch) {
          return false;
        }
      }

      return true;
    });
  }, [expenses, dateRange, searchTerm]);

  // Group into sections per company profile
  const companySections = useMemo(() => {
    return companyProfiles.map((profile) => {
      const items = filteredExpenses.filter((e) => e.companyProfileId === profile.id);
      const totalNet = items.reduce((s, e) => s + (Number(e.netAmount) || 0), 0);
      const totalVat = items.reduce((s, e) => s + (Number(e.vatAmount) || 0), 0);
      const totalGross = items.reduce((s, e) => s + (Number(e.totalAmount) || 0), 0);
      return {
        profile,
        items,
        totalNet,
        totalVat,
        totalGross,
      };
    });
  }, [companyProfiles, filteredExpenses]);

  const handleOpenAdd = (companyId?: string) => {
    setExpenseToEdit(null);
    setFormDefaultCompanyId(companyId || companyProfiles[0]?.id);
    setIsFormOpen(true);
  };

  const handleOpenEdit = (expense: Expense) => {
    setExpenseToEdit(expense);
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

  const handleExportExcel = (rowsToExport: Expense[], sheetLabel: string, filePrefix: string) => {
    if (rowsToExport.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Nothing to Export',
        description: 'No expenses match the current filter.',
      });
      return;
    }

    // Include all expense fields EXCEPT attached docs
    const dataRows = rowsToExport.map((e) => ({
      'Spent Date': format(new Date(e.spentDate), 'dd/MM/yyyy'),
      Company: e.companyName,
      Reference: e.reference,
      'VAT Option': formatVatModeLabel(e.vatMode),
      'Net Amount (£)': Number(e.netAmount || 0).toFixed(2),
      'VAT Amount (£)': Number(e.vatAmount || 0).toFixed(2),
      'Total Amount (£)': Number(e.totalAmount || 0).toFixed(2),
      Notes: e.notes || '',
      Operator: e.operator || 'System',
    }));

    const sumNet = rowsToExport.reduce((s, e) => s + (Number(e.netAmount) || 0), 0);
    const sumVat = rowsToExport.reduce((s, e) => s + (Number(e.vatAmount) || 0), 0);
    const sumTotal = rowsToExport.reduce((s, e) => s + (Number(e.totalAmount) || 0), 0);

    dataRows.push({
      'Spent Date': 'TOTAL',
      Company: '',
      Reference: `${rowsToExport.length} item(s)`,
      'VAT Option': '',
      'Net Amount (£)': sumNet.toFixed(2),
      'VAT Amount (£)': sumVat.toFixed(2),
      'Total Amount (£)': sumTotal.toFixed(2),
      Notes: '',
      Operator: '',
    });

    const worksheet = XLSX.utils.json_to_sheet(dataRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetLabel.slice(0, 31));

    const dateSuffix = dateRange?.from
      ? `_${format(dateRange.from, 'yyyy-MM-dd')}${dateRange.to ? `_to_${format(dateRange.to, 'yyyy-MM-dd')}` : ''}`
      : `_${format(new Date(), 'yyyy-MM-dd')}`;

    XLSX.writeFile(workbook, `${filePrefix}${dateSuffix}.xlsx`);
    toast({ title: 'Excel Exported', description: `Exported ${rowsToExport.length} expense(s) to Excel.` });
  };

  const hasFilters = Boolean(searchTerm.trim() || dateRange?.from);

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

        <Button
          onClick={() => handleOpenAdd()}
          disabled={companyProfiles.length === 0}
          className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-md h-10 px-4"
        >
          <Plus className="mr-2 h-4 w-4" />
          Add Expense
        </Button>
      </div>

      {/* 3 Company Summary Cards */}
      {companySections.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {companySections.map(({ profile, items, totalNet, totalVat, totalGross }) => (
            <Card key={profile.id} className="border-indigo-200/70 dark:border-indigo-900/50 shadow-sm overflow-hidden">
              <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0 bg-muted/30">
                <div className="flex items-center gap-2 min-w-0">
                  <Building2 className="h-4 w-4 text-indigo-600 shrink-0" />
                  <CardTitle className="text-sm font-bold truncate">{profile.name}</CardTitle>
                </div>
                <Badge variant="secondary" className="text-xs shrink-0">
                  {items.length} entries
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
          ))}
        </div>
      )}

      {/* Filter & Export Toolbar */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search by reference, company, notes..."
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
                  onSelect={setDateRange}
                  numberOfMonths={2}
                />
                {dateRange && (
                  <div className="p-2 border-t flex justify-end">
                    <Button variant="ghost" size="sm" onClick={() => setDateRange(undefined)} className="text-xs">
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
                }}
                className="rounded-xl h-10"
              >
                <X className="mr-1.5 h-4 w-4" />
                Clear
              </Button>
            )}

            <Button
              variant="outline"
              onClick={() => handleExportExcel(filteredExpenses, 'All Expenses', 'expenses_report')}
              disabled={filteredExpenses.length === 0}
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

      {/* Loading / Empty Profiles State */}
      {isLoading && expenses.length === 0 ? (
        <div className="flex justify-center p-12">
          <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
        </div>
      ) : companySections.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center text-muted-foreground">
            No Company Profiles found. Create your 3 company profiles in Invoice Generator first.
          </CardContent>
        </Card>
      ) : (
        /* 3 Separate Company Expense Sections */
        <div className="space-y-6">
          {companySections.map(({ profile, items, totalNet, totalVat, totalGross }) => (
            <Card key={profile.id} className="overflow-hidden shadow-sm border-border/80">
              <CardHeader className="bg-muted/40 border-b px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-lg font-bold flex items-center gap-2">
                    <Building2 className="h-5 w-5 text-indigo-600" />
                    <span>{profile.name}</span>
                  </CardTitle>
                  <CardDescription className="text-xs mt-0.5">
                    {items.length} expense(s) &bull; Net: £{totalNet.toFixed(2)} &bull; VAT: £{totalVat.toFixed(2)} &bull; Total: <strong>£{totalGross.toFixed(2)}</strong>
                  </CardDescription>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      handleExportExcel(
                        items,
                        profile.name,
                        `expenses_${profile.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`
                      )
                    }
                    disabled={items.length === 0}
                    className="rounded-xl text-xs font-semibold"
                  >
                    <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5 text-emerald-600" />
                    Excel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleOpenAdd(profile.id)}
                    className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                  >
                    <Plus className="mr-1.5 h-3.5 w-3.5" />
                    Add to {profile.name}
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="p-0">
                {items.length === 0 ? (
                  <div className="p-8 text-center text-sm text-muted-foreground">
                    No expenses recorded for {profile.name} in the selected filter.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader className="bg-muted/20">
                        <TableRow>
                          <TableHead className="font-bold">Spent Date</TableHead>
                          <TableHead className="font-bold">Reference</TableHead>
                          <TableHead className="font-bold hidden md:table-cell">VAT Mode</TableHead>
                          <TableHead className="font-bold text-right">Net (£)</TableHead>
                          <TableHead className="font-bold text-right">VAT (£)</TableHead>
                          <TableHead className="font-bold text-right">Total (£)</TableHead>
                          <TableHead className="font-bold text-center">Doc</TableHead>
                          <TableHead className="font-bold text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {items.map((exp) => (
                          <TableRow key={exp.id} className="hover:bg-muted/30">
                            <TableCell className="font-medium whitespace-nowrap">
                              {format(new Date(exp.spentDate), 'dd/MM/yyyy')}
                            </TableCell>
                            <TableCell className="font-semibold">
                              <div>{exp.reference}</div>
                              {exp.notes && (
                                <div className="text-xs text-muted-foreground font-normal truncate max-w-[240px]">
                                  {exp.notes}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="hidden md:table-cell">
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
                            <TableCell className="text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => setExpenseToView(exp)}
                                  title="View expense & attachment"
                                  className="h-8 w-8 text-indigo-600"
                                >
                                  <Eye className="h-4 w-4" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => handleOpenEdit(exp)}
                                  title="Edit expense"
                                  className="h-8 w-8 text-amber-600"
                                >
                                  <Edit className="h-4 w-4" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => setExpenseToDelete(exp)}
                                  title="Delete expense"
                                  className="h-8 w-8 text-destructive"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Create / Edit Expense Dialog (Split-Screen with Full A4 Preview on Left) */}
      <ExpenseFormDialog
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setExpenseToEdit(null);
        }}
        companyProfiles={companyProfiles}
        defaultCompanyId={formDefaultCompanyId}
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
              This will permanently delete expense <strong>{expenseToDelete?.reference}</strong> (£
              {Number(expenseToDelete?.totalAmount || 0).toFixed(2)}) and its attached S3 file if present.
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


'use client';

import { useEffect, useState, useCallback, useTransition, useMemo } from 'react';
import { format, startOfDay, endOfDay } from 'date-fns';
import { DateRange } from 'react-day-picker';
import { syncTransactionsDelta, deleteTransaction, bulkDeleteTransactions, bulkMarkAsChecked } from '@/lib/server-actions';
import { getCurrentNotice, saveNotice } from '@/lib/server-actions-notices';
import { saveOperator, deleteOperator, setOperatorAdminAccess, renameOperator } from '@/lib/server-actions-operators';
import { CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2, Search, Trash2, CheckCircle, Edit, Filter, Megaphone, Send, Users, Key, UserPlus, X, ShieldCheck, RefreshCw, Download, Calendar as CalendarIcon, Building2, Clock, Mail, Receipt } from 'lucide-react';
import type { Transaction, PaymentMethod } from '@/lib/types';
import { paymentMethods } from '@/lib/types';
import { useDebounce } from '@/hooks/use-debounce';
import {
  getPersistentCache,
  setPersistentCache,
  mergeDeltaItems,
  patchPersistentList,
} from '@/lib/client-cache';
import { cn, exportToCsv } from '@/lib/utils';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { TransactionsTable } from '@/components/transactions/transactions-table';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { useToast } from '@/hooks/use-toast';
import { PinLock } from '@/components/admin/pin-lock';
import { EditTransactionDialog } from '@/components/transactions/edit-transaction-dialog';
import { useSession } from '@/components/auth/session-provider';
import { Switch } from '@/components/ui/switch';
import { useFeatures } from '@/components/features/feature-provider';
import { updateAppFeatures } from '@/lib/server-actions-features';
import { AppFeatures } from '@/lib/types';
import { Settings } from 'lucide-react';
import { SmtpSettingsCard } from '@/components/admin/smtp-settings-card';
import { CompanyProfilesCard } from '@/components/admin/company-profiles-card';
import { AdminTimeTab } from '@/components/admin/admin-time-tab';
import { MobileFilterSheet } from '@/components/mobile/mobile-filter-sheet';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const filterablePaymentMethods: ('All' | PaymentMethod)[] = ['All', ...paymentMethods];

export default function AdminPage() {
  const { operator, operators, refreshOperators, login } = useSession();
  const [newOpId, setNewOpId] = useState('');
  const [newOpPin, setNewOpPin] = useState('');
  const [newOpIsAdmin, setNewOpIsAdmin] = useState(false);
  const [editingOpId, setEditingOpId] = useState<string | null>(null);
  const [editingOpPin, setEditingOpPin] = useState('');
  const [renamingOpId, setRenamingOpId] = useState<string | null>(null);
  const [renamingNewId, setRenamingNewId] = useState('');
  const [isRenamingOp, setIsRenamingOp] = useState(false);
  const [isAddingOperator, setIsAddingOperator] = useState(false);
  const [isUpdatingPin, setIsUpdatingPin] = useState(false);
  const [operatorToDelete, setOperatorToDelete] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<'All' | PaymentMethod>('All');
  const [dateRange, setDateRange] = useState<DateRange | undefined>();
  const [allTransactions, setAllTransactions] = useState<Transaction[]>([]);
  const [isSearching, startSearchTransition] = useTransition();
  const [isExporting, startExportTransition] = useTransition();
  const [transactionToDelete, setTransactionToDelete] = useState<Transaction | null>(null);
  const [transactionToEdit, setTransactionToEdit] = useState<Transaction | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [selectedTransactions, setSelectedTransactions] = useState<string[]>([]);
  const [isBulkActionPending, startBulkActionTransition] = useTransition();
  const [bulkAction, setBulkAction] = useState<'delete' | 'check' | null>(null);

  // Notice state
  const [noticeContent, setNoticeContent] = useState('');
  const [isSavingNotice, setIsSavingNotice] = useState(false);

  // Admin Tabs state
  const [activeTab, setActiveTab] = useState('transactions');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get('tab');
      if (
        tab &&
        ['transactions', 'admin-time', 'operators', 'companies', 'smtp', 'notice', 'features'].includes(tab)
      ) {
        setActiveTab(tab);
      }
    }
  }, []);

  // Features state
  const { features, refreshFeatures, isLoading: featuresLoading } = useFeatures();
  const [isUpdatingFeature, setIsUpdatingFeature] = useState(false);

  const { toast } = useToast();
  const debouncedSearchTerm = useDebounce(searchTerm, 300);

  const sortTransactionsNewestFirst = useCallback((list: Transaction[]) => {
    return [...list].sort((a, b) => {
      const ca = a.createdAt ? new Date(a.createdAt).getTime() : new Date(a.date).getTime();
      const cb = b.createdAt ? new Date(b.createdAt).getTime() : new Date(b.date).getTime();
      return cb - ca;
    });
  }, []);

  const fetchTransactions = useCallback((mode: 'auto' | 'delta' | 'full' = 'auto') => {
    startSearchTransition(async () => {
      const cached = mode === 'full' ? null : await getPersistentCache<Transaction[]>('transactions_all');
      if (cached && mode !== 'full') {
        setAllTransactions(cached.data);
      }

      // Skip delta check on 'auto' if synced within the last 30 seconds
      if (cached && mode === 'auto' && Date.now() - cached.timestamp < 30 * 1000) {
        return;
      }

      const res = await syncTransactionsDelta(cached ? cached.lastSyncMs : undefined);
      const nextList =
        res.mode === 'full' || !cached
          ? sortTransactionsNewestFirst(res.items)
          : sortTransactionsNewestFirst(mergeDeltaItems(cached.data, res.items, res.deletedIds));

      await setPersistentCache('transactions_all', nextList, res.serverTimeMs);
      setAllTransactions(nextList);
    });
  }, [sortTransactionsNewestFirst]);

  useEffect(() => {
    fetchTransactions('auto');
  }, [fetchTransactions]);

  const results = useMemo(() => {
    let list = allTransactions;

    if (paymentFilter !== 'All') {
      list = list.filter(t => t.paymentMethod === paymentFilter);
    }

    if (dateRange?.from) {
      const fromTime = startOfDay(dateRange.from).getTime();
      const toTime = dateRange.to ? endOfDay(dateRange.to).getTime() : endOfDay(dateRange.from).getTime();
      list = list.filter(t => {
        const tDate = new Date(t.date).getTime();
        return tDate >= fromTime && tDate <= toTime;
      });
    }

    if (debouncedSearchTerm) {
      const lower = debouncedSearchTerm.toLowerCase().trim();
      list = list.filter(t => {
        const tidMatch = t.transactionId?.toLowerCase().includes(lower);
        const clientMatch = t.clientName?.toLowerCase().includes(lower);
        const jobMatch = t.jobDescription?.toLowerCase().includes(lower);
        const jidMatch = t.jid?.toLowerCase().includes(lower);
        const invoiceMatch = t.invoiceNumber?.toLowerCase().includes(lower);
        const amountMatch = t.totalAmount?.toString().includes(lower);
        return tidMatch || clientMatch || jobMatch || jidMatch || invoiceMatch || amountMatch;
      });
    }

    return list;
  }, [allTransactions, paymentFilter, dateRange, debouncedSearchTerm]);

  const handleExport = () => {
    startExportTransition(() => {
      if (results.length === 0) {
        toast({ variant: 'destructive', title: 'Nothing to Export', description: 'No transactions match the current filters.' });
        return;
      }

      const filename = `transactions_export_${format(new Date(), 'yyyy-MM-dd')}.csv`;
      const dataToExport = results.map(t => ({
        transactionId: t.transactionId,
        date: format(new Date(t.date), 'yyyy-MM-dd HH:mm'),
        clientName: t.clientName || '',
        type: t.type || '',
        invoiceNumber: t.invoiceNumber || '',
        jid: t.jid || '',
        jobDescription: t.jobDescription || '',
        amount: typeof t.amount === 'number' ? t.amount.toFixed(2) : t.amount || '0.00',
        vatApplied: t.vatApplied ? 'Yes' : 'No',
        totalAmount: typeof t.totalAmount === 'number' ? t.totalAmount.toFixed(2) : t.totalAmount || '0.00',
        paidAmount: typeof t.paidAmount === 'number' ? t.paidAmount.toFixed(2) : t.paidAmount || '0.00',
        dueAmount: typeof t.dueAmount === 'number' ? t.dueAmount.toFixed(2) : t.dueAmount || '0.00',
        paymentMethod: t.paymentMethod || '',
        operator: t.operator || '',
        adminChecked: t.adminChecked ? 'Yes' : 'No',
        checkedBy: t.checkedBy || '',
      }));

      exportToCsv(filename, dataToExport);
      toast({ title: 'Success', description: `Exported ${dataToExport.length} transaction(s) to CSV.` });
    });
  };

  // Fetch current notice
  useEffect(() => {
    getCurrentNotice().then(n => {
      if (n) setNoticeContent(n.content);
    });
  }, []);

  const handleSaveNotice = async () => {
    if (!operator) return;
    setIsSavingNotice(true);
    const result = await saveNotice(noticeContent, operator);
    setIsSavingNotice(false);
    if (result.success) {
      toast({ title: 'Notice Updated', description: 'The dashboard announcement has been saved.' });
    } else {
      toast({ variant: 'destructive', title: 'Error', description: result.message });
    }
  };

  const handleAddOperator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOpId.trim() || !newOpPin.trim()) {
      toast({ variant: 'destructive', title: 'Error', description: 'Please fill in all fields.' });
      return;
    }
    if (newOpPin.trim().length < 4) {
      toast({ variant: 'destructive', title: 'Error', description: 'PIN must be at least 4 digits.' });
      return;
    }
    setIsAddingOperator(true);
    const result = await saveOperator(newOpId, newOpPin, newOpIsAdmin);
    setIsAddingOperator(false);
    if (result.success) {
      toast({ title: 'Success', description: result.message });
      setNewOpId('');
      setNewOpPin('');
      setNewOpIsAdmin(false);
      await refreshOperators();
    } else {
      toast({ variant: 'destructive', title: 'Error', description: result.message });
    }
  };

  const handleToggleAdmin = async (opId: string, nextVal: boolean) => {
    const res = await setOperatorAdminAccess(opId, nextVal);
    if (res.success) {
      toast({ title: 'Permissions Updated', description: res.message });
      await refreshOperators();
    } else {
      toast({ variant: 'destructive', title: 'Error', description: res.message });
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingOpId || !renamingNewId.trim()) return;
    setIsRenamingOp(true);
    const res = await renameOperator(renamingOpId, renamingNewId);
    setIsRenamingOp(false);
    if (res.success) {
      toast({ title: 'Operator Renamed', description: res.message });
      if (operator === renamingOpId && res.newId) {
        login(res.newId as any);
      }
      setRenamingOpId(null);
      setRenamingNewId('');
      await refreshOperators();
    } else {
      toast({ variant: 'destructive', title: 'Rename Failed', description: res.message });
    }
  };

  const handleUpdatePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOpId || !editingOpPin.trim()) return;
    if (editingOpPin.trim().length < 4) {
      toast({ variant: 'destructive', title: 'Error', description: 'PIN must be at least 4 digits.' });
      return;
    }
    setIsUpdatingPin(true);
    const result = await saveOperator(editingOpId, editingOpPin);
    setIsUpdatingPin(false);
    if (result.success) {
      toast({ title: 'Success', description: `PIN updated for ${editingOpId}.` });
      setEditingOpId(null);
      setEditingOpPin('');
      await refreshOperators();
    } else {
      toast({ variant: 'destructive', title: 'Error', description: result.message });
    }
  };

  const handleDeleteOperator = async (id: string) => {
    const result = await deleteOperator(id);
    if (result.success) {
      toast({ title: 'Success', description: result.message });
      await refreshOperators();
    } else {
      toast({ variant: 'destructive', title: 'Error', description: result.message });
    }
    setOperatorToDelete(null);
  };

  const handleFeatureToggle = async (featureKey: keyof AppFeatures, newValue: boolean) => {
    setIsUpdatingFeature(true);
    const result = await updateAppFeatures({ [featureKey]: newValue });
    setIsUpdatingFeature(false);
    if (result.success) {
      toast({ title: 'Success', description: `Feature ${featureKey} updated successfully.` });
      await refreshFeatures();
    } else {
      toast({ variant: 'destructive', title: 'Error', description: result.message });
    }
  };

  const handleDeleteRequest = (transaction: Transaction) => {
    setTransactionToDelete(transaction);
  };
  
  const handleEditRequest = (transaction: Transaction) => {
    setTransactionToEdit(transaction);
  };

  const confirmDelete = async () => {
    if (!transactionToDelete?.id) return;
    const deletedId = transactionToDelete.id;

    setIsDeleting(true);
    const result = await deleteTransaction(deletedId);
    setIsDeleting(false);

    if (result.success) {
      toast({ title: 'Success', description: 'Transaction deleted successfully.' });
      setAllTransactions((prev) => prev.filter((t) => t.id !== deletedId));
      await patchPersistentList<Transaction>('transactions_all', (items) =>
        items.filter((t) => t.id !== deletedId)
      );
    } else {
      toast({ variant: 'destructive', title: 'Error', description: result.message });
    }
    setTransactionToDelete(null);
  };

  const onTransactionChecked = async (checkedId?: string) => {
    if (checkedId) {
      setAllTransactions((prev) =>
        prev.map((t) =>
          t.id === checkedId ? { ...t, adminChecked: true, checkedBy: 'admin' } : t
        )
      );
      await patchPersistentList<Transaction>('transactions_all', (items) =>
        items.map((t) =>
          t.id === checkedId ? { ...t, adminChecked: true, checkedBy: 'admin' } : t
        )
      );
    } else {
      fetchTransactions('delta');
    }
  };
  
  const handleUpdateSuccess = () => {
    setTransactionToEdit(null);
    fetchTransactions('delta');
  };

  const handleSelectionChange = (ids: string[]) => {
    setSelectedTransactions(ids);
  };
  
  const handleBulkDelete = () => {
    if (selectedTransactions.length === 0) return;
    setBulkAction('delete');
  };

  const handleBulkCheck = () => {
    if (selectedTransactions.length === 0) return;
    setBulkAction('check');
  };

  const confirmBulkAction = () => {
    if (!bulkAction) return;

    startBulkActionTransition(async () => {
        let result;
        if (bulkAction === 'delete') {
            result = await bulkDeleteTransactions(selectedTransactions);
        } else if (bulkAction === 'check') {
            result = await bulkMarkAsChecked(selectedTransactions);
        }

        if (result?.success) {
            const targetIds = new Set(selectedTransactions);
            toast({ title: 'Success', description: result.message });
            if (bulkAction === 'delete') {
              setAllTransactions((prev) => prev.filter((t) => !t.id || !targetIds.has(t.id)));
              await patchPersistentList<Transaction>('transactions_all', (items) =>
                items.filter((t) => !t.id || !targetIds.has(t.id))
              );
            } else if (bulkAction === 'check') {
              setAllTransactions((prev) =>
                prev.map((t) =>
                  t.id && targetIds.has(t.id)
                    ? { ...t, adminChecked: true, checkedBy: 'admin (bulk)' }
                    : t
                )
              );
              await patchPersistentList<Transaction>('transactions_all', (items) =>
                items.map((t) =>
                  t.id && targetIds.has(t.id)
                    ? { ...t, adminChecked: true, checkedBy: 'admin (bulk)' }
                    : t
                )
              );
            }
        } else {
            toast({ variant: 'destructive', title: 'Error', description: result?.message || 'An error occurred.' });
        }
        setBulkAction(null);
        setSelectedTransactions([]);
    });
  };

  return (
    <PinLock>
      <AlertDialog open={!!transactionToDelete} onOpenChange={() => setTransactionToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete the transaction
              with ID <span className="font-bold">{transactionToDelete?.transactionId}</span>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} disabled={isDeleting}>
              {isDeleting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Continue
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <EditTransactionDialog
        transaction={transactionToEdit}
        isOpen={!!transactionToEdit}
        onClose={() => setTransactionToEdit(null)}
        onSuccess={handleUpdateSuccess}
      />

      <AlertDialog open={!!operatorToDelete} onOpenChange={() => setOperatorToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the operator account <span className="font-bold">{operatorToDelete}</span>. 
              They will no longer be able to log in to the system.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction 
              onClick={() => operatorToDelete && handleDeleteOperator(operatorToDelete)}
              className="bg-destructive hover:bg-destructive/90 text-white"
            >
              Continue & Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      
      <AlertDialog open={!!bulkAction} onOpenChange={() => setBulkAction(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Bulk Action</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to {bulkAction} {selectedTransactions.length} selected transaction(s)? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmBulkAction} disabled={isBulkActionPending}>
              {isBulkActionPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Confirm
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="flex flex-col gap-5">
        <CardHeader className="p-0">
          <CardTitle className="text-2xl sm:text-3xl font-black tracking-tight">Admin Control Panel</CardTitle>
          <CardDescription>Manage transactions, operator time, staff PINs, company profiles, email, notices, and features.</CardDescription>
        </CardHeader>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-5">
          <div className="w-full overflow-x-auto no-scrollbar pb-1">
            <TabsList className="inline-flex h-auto p-1.5 rounded-2xl bg-muted/70 gap-1 min-w-full md:flex-wrap md:w-auto justify-start">
              <TabsTrigger
                value="transactions"
                className="min-h-[44px] rounded-xl px-3.5 text-xs sm:text-sm font-semibold gap-1.5 whitespace-nowrap shrink-0 data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm"
              >
                <Receipt className="h-4 w-4 shrink-0" />
                <span>Transactions</span>
              </TabsTrigger>
              <TabsTrigger
                value="admin-time"
                className="min-h-[44px] rounded-xl px-3.5 text-xs sm:text-sm font-semibold gap-1.5 whitespace-nowrap shrink-0 data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm"
              >
                <Clock className="h-4 w-4 shrink-0" />
                <span>Admin Time</span>
              </TabsTrigger>
              <TabsTrigger
                value="operators"
                className="min-h-[44px] rounded-xl px-3.5 text-xs sm:text-sm font-semibold gap-1.5 whitespace-nowrap shrink-0 data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm"
              >
                <Users className="h-4 w-4 shrink-0" />
                <span>Operators</span>
              </TabsTrigger>
              <TabsTrigger
                value="companies"
                className="min-h-[44px] rounded-xl px-3.5 text-xs sm:text-sm font-semibold gap-1.5 whitespace-nowrap shrink-0 data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm"
              >
                <Building2 className="h-4 w-4 shrink-0" />
                <span>Companies</span>
              </TabsTrigger>
              <TabsTrigger
                value="smtp"
                className="min-h-[44px] rounded-xl px-3.5 text-xs sm:text-sm font-semibold gap-1.5 whitespace-nowrap shrink-0 data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm"
              >
                <Mail className="h-4 w-4 shrink-0" />
                <span>Email SMTP</span>
              </TabsTrigger>
              <TabsTrigger
                value="notice"
                className="min-h-[44px] rounded-xl px-3.5 text-xs sm:text-sm font-semibold gap-1.5 whitespace-nowrap shrink-0 data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm"
              >
                <Megaphone className="h-4 w-4 shrink-0" />
                <span>Notice Board</span>
              </TabsTrigger>
              <TabsTrigger
                value="features"
                className="min-h-[44px] rounded-xl px-3.5 text-xs sm:text-sm font-semibold gap-1.5 whitespace-nowrap shrink-0 data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm"
              >
                <Settings className="h-4 w-4 shrink-0" />
                <span>Features</span>
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="features" className="mt-0">
        {/* Feature Management Section */}
        <Card className="border-primary/20 overflow-hidden">
          <CardHeader className="bg-gradient-to-r from-primary/10 to-accent/10 flex flex-row items-center gap-2">
            <Settings className="h-5 w-5 text-primary" />
            <div>
              <CardTitle>Application Features</CardTitle>
              <CardDescription>Enable or disable specific features across the application.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="pt-6">
            {featuresLoading ? (
              <div className="flex justify-center p-4"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {[
                  { key: 'createJobSheet' as keyof AppFeatures, label: 'Create Job Sheet', description: 'Allow operators to create new Job Sheets.' },
                  { key: 'transactions' as keyof AppFeatures, label: 'Transactions', description: 'Allow processing of non-invoicing and other transactions.' },
                  { key: 'createQuotation' as keyof AppFeatures, label: 'Create Quotation', description: 'Allow creation of new quotations.' },
                  { key: 'createInvoice' as keyof AppFeatures, label: 'Create Invoice', description: 'Allow generation of new invoices.' },
                  { key: 'purchaseOrders' as keyof AppFeatures, label: 'Purchase Orders', description: 'Allow issuing, approving, and tracking Purchase Orders.' },
                  { key: 'expenses' as keyof AppFeatures, label: 'Expensed', description: 'Allow managing company expenses and receipt uploads.' },
                  { key: 'employees' as keyof AppFeatures, label: 'Employees & HR', description: 'Allow staff to access Employees, Leave, and HR Time records.' },
                  { key: 'manageContacts' as keyof AppFeatures, label: 'Manage Contacts', description: 'Allow adding and editing contacts.' },
                  { key: 'attendance' as keyof AppFeatures, label: 'Attendance', description: 'Allow staff to clock in and out.' },
                  { key: 'reports' as keyof AppFeatures, label: 'Reports', description: 'Allow viewing of application reports.' },
                ].map((feature) => (
                  <div key={feature.key} className="flex flex-row items-center justify-between rounded-lg border p-4 shadow-sm">
                    <div className="space-y-0.5">
                      <Label className="text-base">{feature.label}</Label>
                      <p className="text-sm text-muted-foreground">{feature.description}</p>
                    </div>
                    <Switch
                      checked={features[feature.key]}
                      onCheckedChange={(checked) => handleFeatureToggle(feature.key, checked)}
                      disabled={isUpdatingFeature}
                    />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
          </TabsContent>

          <TabsContent value="smtp" className="mt-0">
        {/* SMTP Email Settings Section */}
        <SmtpSettingsCard operatorId={operator || undefined} />
          </TabsContent>

          <TabsContent value="companies" className="mt-0">
        {/* Company Profiles Section */}
        <CompanyProfilesCard />
          </TabsContent>

          <TabsContent value="notice" className="mt-0">
        {/* Notice Board Management Section */}
        <Card className="border-primary/20 overflow-hidden">
          <CardHeader className="bg-gradient-to-r from-primary/10 to-accent/10 flex flex-row items-center gap-2">
            <Megaphone className="h-5 w-5 text-primary" />
            <div>
              <CardTitle>Dashboard Notice Board</CardTitle>
              <CardDescription>Post an announcement that will appear at the top of everyone's dashboard.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="pt-6 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="notice-content">Notice Content</Label>
              <Textarea 
                id="notice-content"
                placeholder="Type your announcement here... (e.g. Next staff meeting at 2PM today)"
                value={noticeContent}
                onChange={(e) => setNoticeContent(e.target.value)}
                className="min-h-[100px] bg-white border-primary/20"
              />
            </div>
            <div className="flex justify-end">
              <Button onClick={handleSaveNotice} disabled={isSavingNotice} className="bg-primary hover:bg-primary/90 text-white font-semibold">
                {isSavingNotice ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                Post Notice
              </Button>
            </div>
          </CardContent>
        </Card>
          </TabsContent>

          <TabsContent value="operators" className="mt-0">
        {/* Staff Access Control & User Creation Section */}
        <Card className="border-primary/20 overflow-hidden shadow-md">
          <CardHeader className="bg-gradient-to-r from-primary/10 to-accent/10 flex flex-row items-center gap-2">
            <Users className="h-5 w-5 text-primary" />
            <div>
              <CardTitle>Staff Access Control & User Creation</CardTitle>
              <CardDescription>Manage active operators, modify their login PINs, or register new operator accounts.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="pt-6 space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              
              {/* Operator Accounts List (Takes 2 columns on lg) */}
              <div className="lg:col-span-2 space-y-4">
                <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-green-600" /> Active Operator Accounts
                </h3>

                {/* Mobile Operator Cards */}
                <div className="md:hidden space-y-2.5">
                  {operators && operators.length > 0 ? (
                    operators.map((op) => (
                      <div key={op.id} className="rounded-xl border bg-card p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-semibold text-sm flex items-center gap-2 min-w-0 flex-wrap">
                            <span className="truncate">{op.id}</span>
                            {op.id === 'PTITAdmin' ? (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-red-100 text-red-800 shrink-0">
                                Master Admin
                              </span>
                            ) : op.isAdmin ? (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-indigo-100 text-indigo-800 shrink-0">
                                Admin
                              </span>
                            ) : null}
                          </div>
                          <span className="font-mono text-xs text-muted-foreground shrink-0">•••• ({op.pin})</span>
                        </div>

                        {op.id !== 'PTITAdmin' && (
                          <div className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-xs">
                            <span className="font-semibold text-muted-foreground">Admin Access</span>
                            <Switch
                              checked={Boolean(op.isAdmin)}
                              onCheckedChange={(checked) => handleToggleAdmin(op.id, checked)}
                            />
                          </div>
                        )}

                        {renamingOpId === op.id ? (
                          <form onSubmit={handleRenameSubmit} className="flex items-center gap-2">
                            <Input
                              type="text"
                              placeholder="New Operator Name"
                              value={renamingNewId}
                              onChange={(e) => setRenamingNewId(e.target.value.toUpperCase())}
                              className="min-h-[44px] flex-1"
                              autoFocus
                            />
                            <Button type="submit" size="icon" className="min-h-[44px] min-w-[44px] bg-green-600 hover:bg-green-700 text-white" disabled={isRenamingOp}>
                              {isRenamingOp ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
                            </Button>
                            <Button type="button" size="icon" variant="outline" className="min-h-[44px] min-w-[44px]" onClick={() => setRenamingOpId(null)}>
                              <X className="h-4 w-4" />
                            </Button>
                          </form>
                        ) : editingOpId === op.id ? (
                          <form onSubmit={handleUpdatePin} className="flex items-center gap-2">
                            <Input
                              type="password"
                              placeholder="New PIN"
                              maxLength={4}
                              value={editingOpPin}
                              onChange={(e) => setEditingOpPin(e.target.value.replace(/\D/g, ''))}
                              className="min-h-[44px] text-center flex-1"
                              autoFocus
                            />
                            <Button type="submit" size="icon" className="min-h-[44px] min-w-[44px] bg-green-600 hover:bg-green-700 text-white" disabled={isUpdatingPin}>
                              {isUpdatingPin ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
                            </Button>
                            <Button type="button" size="icon" variant="outline" className="min-h-[44px] min-w-[44px]" onClick={() => setEditingOpId(null)}>
                              <X className="h-4 w-4" />
                            </Button>
                          </form>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              variant="outline"
                              disabled={op.id === 'PTITAdmin'}
                              onClick={() => {
                                setRenamingOpId(op.id);
                                setRenamingNewId(op.id);
                                setEditingOpId(null);
                              }}
                              className="flex-1 min-h-[44px] rounded-xl text-xs font-semibold"
                            >
                              <Edit className="mr-1.5 h-4 w-4 text-indigo-600" /> Rename
                            </Button>
                            <Button
                              variant="outline"
                              onClick={() => {
                                setEditingOpId(op.id);
                                setEditingOpPin(op.pin);
                                setRenamingOpId(null);
                              }}
                              className="flex-1 min-h-[44px] rounded-xl text-xs font-semibold"
                            >
                              <Key className="mr-1.5 h-4 w-4 text-primary" /> PIN
                            </Button>
                            <Button
                              size="icon"
                              variant="outline"
                              disabled={op.id === 'PTITAdmin'}
                              onClick={() => setOperatorToDelete(op.id)}
                              className="min-h-[44px] min-w-[44px] rounded-xl text-destructive disabled:opacity-30 shrink-0"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        )}
                      </div>
                    ))
                  ) : (
                    <div className="p-4 text-center text-muted-foreground italic text-sm">Loading operator list...</div>
                  )}
                </div>

                {/* Desktop Operator Table */}
                <div className="hidden md:block rounded-md border overflow-hidden bg-white">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left border-collapse">
                      <thead>
                        <tr className="bg-muted/50 border-b">
                          <th className="p-3 font-semibold text-muted-foreground">Operator ID</th>
                          <th className="p-3 font-semibold text-muted-foreground">App Access PIN</th>
                          <th className="p-3 font-semibold text-muted-foreground">Admin Access</th>
                          <th className="p-3 font-semibold text-muted-foreground text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {operators && operators.length > 0 ? (
                          operators.map((op) => (
                            <tr key={op.id} className="border-b hover:bg-muted/30 transition-colors">
                              <td className="p-3 font-medium text-foreground">
                                {renamingOpId === op.id ? (
                                  <form onSubmit={handleRenameSubmit} className="flex items-center gap-1.5">
                                    <Input
                                      type="text"
                                      value={renamingNewId}
                                      onChange={(e) => setRenamingNewId(e.target.value.toUpperCase())}
                                      className="h-8 w-36 text-sm"
                                      autoFocus
                                    />
                                    <Button type="submit" size="icon" className="h-8 w-8 bg-green-600 hover:bg-green-700 text-white" disabled={isRenamingOp}>
                                      {isRenamingOp ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
                                    </Button>
                                    <Button type="button" size="icon" variant="ghost" className="h-8 w-8" onClick={() => setRenamingOpId(null)}>
                                      <X className="h-4 w-4" />
                                    </Button>
                                  </form>
                                ) : (
                                  <div className="flex items-center gap-2">
                                    <span>{op.id}</span>
                                    {op.id === 'PTITAdmin' ? (
                                      <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
                                        Master Admin
                                      </span>
                                    ) : op.isAdmin ? (
                                      <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-xs font-medium bg-indigo-100 text-indigo-800">
                                        Admin
                                      </span>
                                    ) : null}
                                  </div>
                                )}
                              </td>
                              <td className="p-3 font-mono">
                                {editingOpId === op.id ? (
                                  <form onSubmit={handleUpdatePin} className="flex items-center gap-2">
                                    <Input
                                      type="password"
                                      placeholder="New PIN (4 digits)"
                                      maxLength={4}
                                      value={editingOpPin}
                                      onChange={(e) => setEditingOpPin(e.target.value.replace(/\D/g, ''))}
                                      className="h-8 w-32 text-sm text-center"
                                      autoFocus
                                    />
                                    <Button type="submit" size="icon" className="h-8 w-8 bg-green-600 hover:bg-green-700 text-white" disabled={isUpdatingPin}>
                                      {isUpdatingPin ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
                                    </Button>
                                    <Button type="button" size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground" onClick={() => setEditingOpId(null)}>
                                      <X className="h-4 w-4" />
                                    </Button>
                                  </form>
                                ) : (
                                  <span className="flex items-center gap-1.5 text-muted-foreground">
                                    •••• <span className="text-xs">({op.pin})</span>
                                  </span>
                                )}
                              </td>
                              <td className="p-3">
                                <Switch
                                  checked={op.id === 'PTITAdmin' ? true : Boolean(op.isAdmin)}
                                  disabled={op.id === 'PTITAdmin'}
                                  onCheckedChange={(checked) => handleToggleAdmin(op.id, checked)}
                                />
                              </td>
                              <td className="p-3 text-right">
                                <div className="flex justify-end gap-1.5">
                                  {op.id !== 'PTITAdmin' && renamingOpId !== op.id && (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => {
                                        setRenamingOpId(op.id);
                                        setRenamingNewId(op.id);
                                        setEditingOpId(null);
                                      }}
                                      title="Rename Operator ID"
                                      className="h-8 px-2 text-xs text-indigo-600"
                                    >
                                      Rename
                                    </Button>
                                  )}
                                  {editingOpId !== op.id && (
                                    <Button
                                      size="icon"
                                      variant="ghost"
                                      title="Edit PIN"
                                      onClick={() => {
                                        setEditingOpId(op.id);
                                        setEditingOpPin(op.pin);
                                        setRenamingOpId(null);
                                      }}
                                      className="h-8 w-8 text-primary hover:text-primary/80"
                                    >
                                      <Edit className="h-4 w-4" />
                                    </Button>
                                  )}
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    disabled={op.id === 'PTITAdmin'}
                                    onClick={() => setOperatorToDelete(op.id)}
                                    className="h-8 w-8 text-destructive hover:text-destructive/80 disabled:opacity-30"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={4} className="p-4 text-center text-muted-foreground italic">
                              Loading operator list...
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Create Operator Account Form (Takes 1 column on lg) */}
              <div className="space-y-4 rounded-xl border p-4 bg-muted/30">
                <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
                  <UserPlus className="h-4 w-4 text-primary" /> Create Operator Account
                </h3>
                <form onSubmit={handleAddOperator} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="new-op-id">Operator ID / Name</Label>
                    <Input
                      id="new-op-id"
                      placeholder="e.g. PTNEW"
                      value={newOpId}
                      onChange={(e) => setNewOpId(e.target.value.trim().toUpperCase())}
                      className="bg-white border-primary/20"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="new-op-pin">App Access PIN</Label>
                    <Input
                      id="new-op-pin"
                      type="password"
                      maxLength={4}
                      placeholder="e.g. 1234"
                      value={newOpPin}
                      onChange={(e) => setNewOpPin(e.target.value.replace(/\D/g, ''))}
                      className="bg-white border-primary/20 text-center tracking-[0.2em] font-mono font-bold"
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-xl border bg-white p-3">
                    <div>
                      <Label htmlFor="new-op-admin" className="text-sm font-semibold">Admin Access</Label>
                      <p className="text-[11px] text-muted-foreground">Allow managing HR, time & admin tools</p>
                    </div>
                    <Switch
                      id="new-op-admin"
                      checked={newOpIsAdmin}
                      onCheckedChange={setNewOpIsAdmin}
                    />
                  </div>
                  <Button type="submit" disabled={isAddingOperator} className="w-full min-h-[44px] bg-primary hover:bg-primary/90 text-white font-semibold">
                    {isAddingOperator ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UserPlus className="mr-2 h-4 w-4" />}
                    Register Operator
                  </Button>
                </form>
              </div>

            </div>
          </CardContent>
        </Card>
          </TabsContent>

          <TabsContent value="admin-time" className="mt-0">
            <AdminTimeTab />
          </TabsContent>

          <TabsContent value="transactions" className="mt-0">
        <Card>
          <CardHeader>
             <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                <div>
                    <CardTitle>Search Transactions</CardTitle>
                    <CardDescription className="mt-1">
                        Search by ID, client, or description. Leave blank to see all.
                    </CardDescription>
                </div>
                 {selectedTransactions.length > 0 && (
                    <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button variant="outline">
                        Bulk Actions ({selectedTransactions.length})
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={handleBulkCheck} className="text-green-600 focus:text-green-700">
                            <CheckCircle className="mr-2 h-4 w-4" /> Mark as Checked
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={handleBulkDelete} className="text-destructive focus:text-destructive">
                            <Trash2 className="mr-2 h-4 w-4" /> Delete Selected
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                    </DropdownMenu>
                )}
            </div>
          </CardHeader>
          <CardContent className="p-3.5 sm:p-6">
            <div className="flex items-center gap-2 min-w-0">
              <div className="relative flex-1 min-w-0">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  type="text"
                  placeholder="Search TID, client, description..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-9 min-h-[44px] md:h-10 rounded-xl"
                />
              </div>

              <MobileFilterSheet
                title="Filter Admin Transactions"
                activeCount={(paymentFilter !== 'All' ? 1 : 0) + (dateRange?.from ? 1 : 0)}
                onClear={() => {
                  setPaymentFilter('All');
                  setDateRange(undefined);
                }}
              >
                <div className="space-y-2">
                  <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Payment Method</Label>
                  <Select value={paymentFilter} onValueChange={(v) => setPaymentFilter(v as 'All' | PaymentMethod)}>
                    <SelectTrigger className="min-h-[44px] rounded-xl">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {filterablePaymentMethods.map((method) => (
                        <SelectItem key={method} value={method}>{method}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Date Range</Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className={cn(
                          'w-full justify-start text-left font-normal min-h-[44px] rounded-xl',
                          !dateRange && 'text-muted-foreground'
                        )}
                      >
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {dateRange?.from ? (
                          dateRange.to ? `${format(dateRange.from, 'dd/MM/yyyy')} - ${format(dateRange.to, 'dd/MM/yyyy')}` : format(dateRange.from, 'dd/MM/yyyy')
                        ) : (
                          <span>Pick a date range</span>
                        )}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="center">
                      <Calendar initialFocus mode="range" defaultMonth={dateRange?.from} selected={dateRange} onSelect={setDateRange} numberOfMonths={1} />
                    </PopoverContent>
                  </Popover>
                </div>

                <Button
                  onClick={handleExport}
                  disabled={isExporting || results.length === 0}
                  variant="outline"
                  className="w-full min-h-[44px] rounded-xl"
                >
                  {isExporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                  Export CSV
                </Button>
              </MobileFilterSheet>

              <div className="hidden md:flex items-center gap-2 shrink-0">
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    id="date-range-admin"
                    variant="outline"
                    className={cn(
                      "w-auto justify-start text-left font-normal flex-shrink-0",
                      !dateRange && "text-muted-foreground"
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {dateRange?.from ? (
                      dateRange.to ? (
                        <>
                          {format(dateRange.from, "LLL dd, y")} - {format(dateRange.to, "LLL dd, y")}
                        </>
                      ) : (
                        format(dateRange.from, "LLL dd, y")
                      )
                    ) : (
                      <span>Date Range</span>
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
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDateRange(undefined)}
                        className="text-xs text-muted-foreground"
                      >
                        Clear Date Filter
                      </Button>
                    </div>
                  )}
                </PopoverContent>
              </Popover>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="w-auto flex-shrink-0">
                    <Filter className="mr-2 h-4 w-4" />
                    <span>Filter by: {paymentFilter}</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>Payment Method</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuRadioGroup value={paymentFilter} onValueChange={(value) => setPaymentFilter(value as 'All' | PaymentMethod)}>
                    {filterablePaymentMethods.map((method) => (
                      <DropdownMenuRadioItem key={method} value={method}>
                        {method}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                onClick={handleExport}
                disabled={isExporting || results.length === 0}
                variant="outline"
                className="w-auto flex-shrink-0"
              >
                {isExporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                Export CSV
              </Button>
              </div>

              <Button
                onClick={(e) => {
                  const full = e.shiftKey;
                  fetchTransactions(full ? 'full' : 'delta');
                  toast({
                    title: full ? 'Full Sync Started' : 'Synced',
                    description: full
                      ? 'Reloading all transactions from database.'
                      : 'Synced latest transaction changes (Shift+Click for full reload).',
                  });
                }}
                disabled={isSearching}
                variant="outline"
                size="icon"
                title="Sync latest changes (Shift+Click for full reload)"
                className="min-h-[44px] min-w-[44px] md:h-10 md:w-10 rounded-xl flex-shrink-0"
              >
                <RefreshCw className={`h-4 w-4 ${isSearching ? 'animate-spin' : ''}`} />
              </Button>
            </div>

            <div className="mt-4">
              {isSearching && results.length === 0 ? (
                <div className="flex justify-center items-center p-10">
                  <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
              ) : (
                <div className={isSearching ? "opacity-50 pointer-events-none transition-opacity" : ""}>
                  <TransactionsTable
                    transactions={results}
                    onDelete={handleDeleteRequest}
                    onEdit={handleEditRequest}
                    onTransactionChecked={onTransactionChecked}
                    showAdminControls={true}
                    selectable={true}
                    onSelectionChange={handleSelectionChange}
                  />
                </div>
              )}
            </div>
          </CardContent>
        </Card>
          </TabsContent>
        </Tabs>
      </div>
    </PinLock>
  );
}

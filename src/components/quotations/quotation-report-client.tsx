

'use client';

import { useState, useTransition, useEffect, useCallback, useMemo } from 'react';
import { getAllQuotations, searchQuotations, exportAllQuotations, deleteQuotation, createJobSheetFromQuotation } from '@/lib/server-actions-quotations';
import { getCompanyProfiles } from '@/lib/server-actions-invoices';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Loader2, Search, Download, RefreshCw } from 'lucide-react';
import { getCachedData, setCachedData, invalidateCache } from '@/lib/client-cache';
import type { CompanyProfile, Quotation, QuotationStatus, Operator } from '@/lib/types';
import { quotationStatus, operators } from '@/lib/types';
import { useDebounce } from '@/hooks/use-debounce';
import { QuotationsTable } from './quotations-table';
import { QuotationForm } from './quotation-form';
import { QuotationViewDialog } from './quotation-view-dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { exportToCsv } from '@/lib/utils';
import { Label } from '../ui/label';
import { QuotationHistoryDialog } from './quotation-history-dialog';
import { JobSheetForm } from '../jobs/job-sheet-form';

import { useSession } from '@/components/auth/session-provider';
import { MobileFilterSheet } from '@/components/mobile/mobile-filter-sheet';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export function QuotationReportClient() {
  const [searchTerm, setSearchTerm] = useState('');
  const [quotationStatusFilter, setQuotationStatusFilter] = useState<QuotationStatus | 'all'>('all');
  const [operatorFilter, setOperatorFilter] = useState<Operator | 'all'>('all');
  const [companyFilter, setCompanyFilter] = useState<string>('all');
  const [companyProfiles, setCompanyProfiles] = useState<CompanyProfile[]>([]);
  const [allQuotations, setAllQuotations] = useState<Quotation[]>([]);
  const [isSearching, startSearchTransition] = useTransition();
  const [isExporting, startExportTransition] = useTransition();
  const [quotationToEdit, setQuotationToEdit] = useState<Quotation | null>(null);
  const [quotationToView, setQuotationToView] = useState<Quotation | null>(null);
  const [quotationToDelete, setQuotationToDelete] = useState<Quotation | null>(null);
  const [quotationToViewHistory, setQuotationToViewHistory] = useState<Quotation | null>(null);
  const [quotationToConvert, setQuotationToConvert] = useState<Quotation | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isPinDialogOpen, setIsPinDialogOpen] = useState(false);
  const [pin, setPin] = useState('');

  const { toast } = useToast();
  const debouncedSearchTerm = useDebounce(searchTerm, 300);

  const fetchQuotations = useCallback((forceRefresh: boolean = false) => {
    if (!forceRefresh) {
      const cached = getCachedData<Quotation[]>('quotations_all');
      if (cached) {
        setAllQuotations(cached);
        return;
      }
    }
    startSearchTransition(async () => {
      const data = await getAllQuotations();
      setCachedData('quotations_all', data);
      setAllQuotations(data);
    });
  }, []);

  useEffect(() => {
    fetchQuotations();
    getCompanyProfiles().then(setCompanyProfiles).catch(() => {});
  }, [fetchQuotations]);

  const results = useMemo(() => {
    let list = allQuotations;

    if (companyFilter !== 'all') {
      list = list.filter(q => q.companyProfileId === companyFilter);
    }
    if (quotationStatusFilter !== 'all') {
      list = list.filter(q => q.status === quotationStatusFilter);
    }
    if (operatorFilter !== 'all') {
      list = list.filter(q => q.operator === operatorFilter);
    }

    if (debouncedSearchTerm) {
      const lowerTerm = debouncedSearchTerm.toLowerCase().trim();
      const tokens = lowerTerm.split(/[\s,.-]+/).filter(Boolean);
      list = list.filter((q) => {
        const qidLower = (q.quotationId || '').toLowerCase();
        const clientLower = (q.clientName || '').toLowerCase();
        const companyLower = (q.companyName || '').toLowerCase();
        const detailsLower = (q.clientDetails || '').toLowerCase();
        const noteLower = (q.specialNote || '').toLowerCase();
        const tidLower = (q.tid || '').toLowerCase();
        const itemsText = (q.jobItems || [])
          .map(item => item.description || '')
          .join(' ')
          .toLowerCase();

        const combinedText = `${qidLower} ${clientLower} ${companyLower} ${detailsLower} ${noteLower} ${tidLower} ${itemsText}`;
        return tokens.every(token => combinedText.includes(token));
      });
    }

    return list;
  }, [allQuotations, companyFilter, quotationStatusFilter, operatorFilter, debouncedSearchTerm]);

  const handleExport = () => {
    startExportTransition(async () => {
      if (results.length === 0) {
        toast({ variant: 'destructive', title: 'Nothing to Export', description: 'No quotations match the current filters.' });
        return;
      }
      
      const dataToExport = await exportAllQuotations(
          debouncedSearchTerm,
          quotationStatusFilter === 'all' ? undefined : quotationStatusFilter,
          operatorFilter === 'all' ? undefined : operatorFilter
      );

      if (dataToExport.length > 0) {
        exportToCsv(`quotations-report_${new Date().toISOString().split('T')[0]}.csv`, dataToExport);
        toast({ title: 'Success', description: 'Quotations exported successfully.' });
      } else {
        toast({ variant: 'destructive', title: 'Nothing to Export', description: 'No quotations found to export.' });
      }
    });
  };

  const handleEdit = (quotation: Quotation) => {
    setQuotationToEdit(quotation);
    setIsEditDialogOpen(true);
  };
  
  const handleView = (quotation: Quotation) => {
    setQuotationToView(quotation);
  };

  const handleViewHistory = (quotation: Quotation) => {
    setQuotationToViewHistory(quotation);
  };

  const handleDeleteRequest = (quotation: Quotation) => {
    setQuotationToDelete(quotation);
    setIsPinDialogOpen(true);
  };
  
  const handleCreateJob = (quotation: Quotation) => {
    setQuotationToConvert(quotation);
  };

  const confirmDelete = async () => {
    if (!quotationToDelete) return;
    setIsDeleting(true);
    const result = await deleteQuotation(quotationToDelete.id!);
    setIsDeleting(false);
    if (result.success) {
      toast({ title: 'Success', description: 'Quotation deleted.' });
      invalidateCache('quotations_all');
      fetchQuotations(true);
    } else {
      toast({ variant: 'destructive', title: 'Error', description: result.message });
    }
    setQuotationToDelete(null);
  };
  
  const { operators: dynamicOperators } = useSession();

  const handlePinSubmit = () => {
    const adminOp = dynamicOperators.find(op => op.id === 'PTITAdmin');
    const deletePin = adminOp ? adminOp.pin : '5206';
    if (pin !== deletePin) {
        toast({ variant: 'destructive', title: 'Incorrect PIN', description: 'The PIN you entered is incorrect.' });
        setPin('');
        return;
    }
    setIsPinDialogOpen(false);
    setPin('');
    confirmDelete();
  };

  const handleUpdate = () => {
    setIsEditDialogOpen(false);
    setQuotationToEdit(null);
    invalidateCache('quotations_all');
    fetchQuotations(true);
  };
  
  const handleConversionSuccess = () => {
    setQuotationToConvert(null);
    invalidateCache('quotations_all');
    fetchQuotations(true);
  };

  const quotationStatusFilters: (QuotationStatus | 'all')[] = ['all', ...quotationStatus];
  const operatorFilters: (string | 'all')[] = ['all', ...dynamicOperators.map(op => op.id)];

  return (
    <>
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="sm:max-w-4xl p-0 flex flex-col h-full max-h-[90vh]">
          <DialogHeader className="p-6 pb-4">
            <DialogTitle>Edit Quotation {quotationToEdit?.quotationId}</DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto px-6 pb-6">
             <QuotationForm
                onQuotationAdded={handleUpdate}
                quotationToEdit={quotationToEdit}
              />
          </div>
        </DialogContent>
      </Dialog>
      
      <Dialog open={!!quotationToConvert} onOpenChange={() => setQuotationToConvert(null)}>
        <DialogContent className="sm:max-w-4xl p-0 flex flex-col h-full max-h-[90vh]">
          <DialogHeader className="p-6 pb-4">
            <DialogTitle>Create Job Sheet from Quotation {quotationToConvert?.quotationId}</DialogTitle>
            <DialogDescription>Review and confirm the details below to create a new job sheet.</DialogDescription>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto px-6 pb-6">
            <JobSheetForm
                onJobSheetAdded={handleConversionSuccess}
                jobSheetToCreateFromQuotation={quotationToConvert}
            />
          </div>
        </DialogContent>
      </Dialog>

      <QuotationViewDialog
        quotation={quotationToView}
        companyProfiles={companyProfiles}
        isOpen={!!quotationToView}
        onClose={() => setQuotationToView(null)}
        onEmailSent={() => {
          invalidateCache('quotations_all');
          fetchQuotations(true);
        }}
      />

       <QuotationHistoryDialog
        quotation={quotationToViewHistory}
        isOpen={!!quotationToViewHistory}
        onClose={() => setQuotationToViewHistory(null)}
      />

       <Dialog open={isPinDialogOpen} onOpenChange={(open) => { if(!open) { setQuotationToDelete(null); setPin(''); } setIsPinDialogOpen(open);}}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Enter PIN to Delete Quotation</DialogTitle>
            <DialogDescription>
              To delete quotation <span className="font-bold">{quotationToDelete?.quotationId}</span>, please enter the admin PIN.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-4">
            <Label htmlFor="pin">Admin PIN</Label>
            <Input 
              id="pin" 
              type="password" 
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setIsPinDialogOpen(false)}>Cancel</Button>
            <Button onClick={handlePinSubmit} disabled={isDeleting}>
              {isDeleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Confirm & Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      
      <Card>
        <CardContent className="p-3.5 sm:p-4 space-y-4">
          <div className="flex items-center gap-2 min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Search Quotation ID, client, item..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 min-h-[44px] md:h-10 rounded-xl"
              />
            </div>

            <MobileFilterSheet
              title="Filter Quotations"
              activeCount={
                (companyFilter !== 'all' ? 1 : 0) +
                (operatorFilter !== 'all' ? 1 : 0) +
                (quotationStatusFilter !== 'all' ? 1 : 0)
              }
              onClear={() => {
                setCompanyFilter('all');
                setOperatorFilter('all');
                setQuotationStatusFilter('all');
              }}
            >
              {companyProfiles.length > 0 && (
                <div className="space-y-2">
                  <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Company Profile</Label>
                  <Select value={companyFilter} onValueChange={setCompanyFilter}>
                    <SelectTrigger className="min-h-[44px] rounded-xl">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Companies</SelectItem>
                      {companyProfiles.map((p) => (
                        <SelectItem key={p.id} value={p.id!}>{p.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="space-y-2">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Operator</Label>
                <Select value={operatorFilter} onValueChange={(v) => setOperatorFilter(v as Operator | 'all')}>
                  <SelectTrigger className="min-h-[44px] rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {operatorFilters.map((op) => (
                      <SelectItem key={op} value={op}>{op}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Status</Label>
                <Select value={quotationStatusFilter} onValueChange={(v) => setQuotationStatusFilter(v as QuotationStatus | 'all')}>
                  <SelectTrigger className="min-h-[44px] rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {quotationStatusFilters.map((s) => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button onClick={handleExport} disabled={isExporting} variant="outline" className="w-full min-h-[44px] rounded-xl">
                {isExporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                Export as CSV
              </Button>
            </MobileFilterSheet>

            <Button onClick={handleExport} disabled={isExporting} variant="outline" className="hidden md:inline-flex shrink-0">
              {isExporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
              Export as CSV
            </Button>
            <Button
              onClick={() => {
                invalidateCache('quotations_all');
                fetchQuotations(true);
                toast({ title: 'Refreshed', description: 'Quotations reloaded from database.' });
              }}
              disabled={isSearching}
              variant="outline"
              size="icon"
              title="Refresh quotations"
              className="min-h-[44px] min-w-[44px] md:h-10 md:w-10 shrink-0 rounded-xl"
            >
              <RefreshCw className={`h-4 w-4 ${isSearching ? 'animate-spin' : ''}`} />
            </Button>
          </div>
          
          <div className="hidden md:flex flex-col gap-4">
             {companyProfiles.length > 0 && (
               <div>
                  <span className="text-sm font-medium text-muted-foreground mr-2">Company Profile:</span>
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                      <Button
                          variant={companyFilter === 'all' ? 'default' : 'outline'}
                          size="sm"
                          onClick={() => setCompanyFilter('all')}
                      >
                          All
                      </Button>
                      {companyProfiles.map(p => (
                      <Button
                          key={p.id}
                          variant={companyFilter === p.id ? 'default' : 'outline'}
                          size="sm"
                          onClick={() => setCompanyFilter(p.id!)}
                      >
                          {p.name}
                      </Button>
                      ))}
                  </div>
              </div>
             )}
             <div>
                <span className="text-sm font-medium text-muted-foreground mr-2">Operator:</span>
                <div className="flex flex-wrap items-center gap-2">
                    {operatorFilters.map(op => (
                    <Button
                        key={op}
                        variant={operatorFilter === op ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => setOperatorFilter(op)}
                        className="capitalize"
                    >
                        {op}
                    </Button>
                    ))}
                </div>
            </div>
             <div>
                <span className="text-sm font-medium text-muted-foreground mr-2">Status:</span>
                <div className="flex flex-wrap items-center gap-2">
                    {quotationStatusFilters.map(status => (
                    <Button
                        key={status}
                        variant={quotationStatusFilter === status ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => setQuotationStatusFilter(status)}
                        className="capitalize"
                    >
                        {status}
                    </Button>
                    ))}
                </div>
            </div>
          </div>

          {isSearching ? (
            <div className="flex justify-center items-center p-10">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : (
            <QuotationsTable
              quotations={results}
              companyProfiles={companyProfiles}
              onEdit={handleEdit}
              onView={handleView}
              onDelete={handleDeleteRequest}
              onViewHistory={handleViewHistory}
              onCreateJob={handleCreateJob}
            />
          )}
        </CardContent>
      </Card>
    </>
  );
}

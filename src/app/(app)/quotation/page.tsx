'use client';

import { useEffect, useState } from 'react';
import { FileText, MessageSquareQuote } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { QuotationForm } from '@/components/quotations/quotation-form';
import { SearchQuotations } from '@/components/quotations/search-quotations';
import { QuotationReportClient } from '@/components/quotations/quotation-report-client';
import { FeatureGuard } from '@/components/features/feature-guard';
import { useFeatures } from '@/components/features/feature-provider';

export default function QuotationPage() {
  const { features } = useFeatures();
  const [key, setKey] = useState(Date.now());
  const [activeTab, setActiveTab] = useState<'desk' | 'report'>('desk');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('tab') === 'report') {
        setActiveTab('report');
      }
    }
  }, []);

  useEffect(() => {
    if (!features.createQuotation && features.reports) {
      setActiveTab('report');
    }
  }, [features.createQuotation, features.reports]);

  const handleQuotationUpdate = () => {
    setKey(Date.now());
  };

  return (
    <div className="flex flex-col gap-5">
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as 'desk' | 'report')}
        className="w-full space-y-4"
      >
        <div className="w-full overflow-x-auto no-scrollbar">
          <TabsList className="grid grid-cols-2 w-full sm:w-auto sm:inline-grid h-auto p-1 rounded-2xl bg-muted/70">
            <TabsTrigger
              value="desk"
              className="min-h-[44px] rounded-xl px-4 text-xs sm:text-sm font-bold gap-2 data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm"
            >
              <MessageSquareQuote className="h-4 w-4 shrink-0" />
              <span className="truncate">Quotation</span>
            </TabsTrigger>
            <TabsTrigger
              value="report"
              className="min-h-[44px] rounded-xl px-4 text-xs sm:text-sm font-bold gap-2 data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm"
            >
              <FileText className="h-4 w-4 shrink-0" />
              <span className="truncate">Quotation Report</span>
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="desk" className="mt-0 space-y-6">
          <FeatureGuard featureKey="createQuotation">
            <div className="flex flex-col gap-6">
              <QuotationForm onQuotationAdded={handleQuotationUpdate} />
              <SearchQuotations key={`search-${key}`} onQuotationUpdated={handleQuotationUpdate} />
            </div>
          </FeatureGuard>
        </TabsContent>

        <TabsContent value="report" className="mt-0">
          <FeatureGuard featureKey="reports">
            <div className="flex flex-col gap-4">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight">Quotation Reporting</h2>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  Filter by company profile, operator, or status and export quotations.
                </p>
              </div>
              <QuotationReportClient key={`report-${key}`} />
            </div>
          </FeatureGuard>
        </TabsContent>
      </Tabs>
    </div>
  );
}

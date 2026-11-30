'use client';

import { useEffect, useState } from 'react';
import { ClipboardList, FileSpreadsheet } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { JobSheetForm } from '@/components/jobs/job-sheet-form';
import { SearchJobSheets } from '@/components/jobs/search-job-sheets';
import { JsReportClient } from '@/components/jobs/js-report-client';
import { FeatureGuard } from '@/components/features/feature-guard';
import { useFeatures } from '@/components/features/feature-provider';

export default function JobSheetPage() {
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
    if (!features.createJobSheet && features.reports) {
      setActiveTab('report');
    }
  }, [features.createJobSheet, features.reports]);

  const handleJobSheetUpdate = () => {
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
              <ClipboardList className="h-4 w-4 shrink-0" />
              <span className="truncate">Job Sheet</span>
            </TabsTrigger>
            <TabsTrigger
              value="report"
              className="min-h-[44px] rounded-xl px-4 text-xs sm:text-sm font-bold gap-2 data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm"
            >
              <FileSpreadsheet className="h-4 w-4 shrink-0" />
              <span className="truncate">JS Report</span>
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="desk" className="mt-0 space-y-6">
          <FeatureGuard featureKey="createJobSheet">
            <div className="flex flex-col gap-6">
              <JobSheetForm onJobSheetAdded={handleJobSheetUpdate} />
              <SearchJobSheets key={key} onJobSheetUpdated={handleJobSheetUpdate} />
            </div>
          </FeatureGuard>
        </TabsContent>

        <TabsContent value="report" className="mt-0">
          <FeatureGuard featureKey="reports">
            <div className="flex flex-col gap-4">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight">Job Sheet Reporting</h2>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  Search, filter, and export all job sheet records.
                </p>
              </div>
              <JsReportClient key={`report-${key}`} />
            </div>
          </FeatureGuard>
        </TabsContent>
      </Tabs>
    </div>
  );
}

'use client';

import { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Banknote, CalendarDays, CreditCard, Globe, Landmark, RefreshCw } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { StatCard } from '@/components/dashboard/stat-card';
import { getTodaySalesSummary, type TodaySalesSummary } from '@/lib/server-actions';
import { getLondonDateString } from '@/lib/london-time';

export function TodaySalesCard() {
  const [summary, setSummary] = useState<TodaySalesSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeLondonDate, setActiveLondonDate] = useState<string>(() =>
    getLondonDateString(new Date())
  );

  const loadSummary = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await getTodaySalesSummary();
      setSummary(data);
      if (data.londonDateStr) {
        setActiveLondonDate(data.londonDateStr);
      }
    } catch (err) {
      console.error('Failed to load today sales summary:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  // Automatically reset & re-fetch when London date crosses midnight (00:00 UK)
  useEffect(() => {
    const interval = setInterval(() => {
      const currentLondonDay = getLondonDateString(new Date());
      if (currentLondonDay !== activeLondonDate) {
        setActiveLondonDate(currentLondonDay);
        loadSummary();
      }
    }, 60 * 1000);
    return () => clearInterval(interval);
  }, [activeLondonDate, loadSummary]);

  const formattedDate = (() => {
    try {
      const [y, m, d] = activeLondonDate.split('-').map(Number);
      return format(new Date(y, (m || 1) - 1, d || 1), 'dd MMM yyyy');
    } catch {
      return activeLondonDate;
    }
  })();

  const pluralize = (n: number) => `${n} ${n === 1 ? 'payment' : 'payments'}`;

  return (
    <Card className="rounded-3xl border border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md shadow-sm">
      <CardHeader className="border-b border-slate-100 dark:border-slate-800/60 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle className="text-xl font-extrabold tracking-tight">
            Today&apos;s Sales Summary
          </CardTitle>
          <CardDescription>
            Daily sales totals for {formattedDate} (UK time) &bull; Resets automatically at midnight.
          </CardDescription>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={loadSummary}
          disabled={isLoading}
          className="self-start sm:self-auto min-h-[40px] rounded-xl text-xs font-bold"
        >
          <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </CardHeader>
      <CardContent className="pt-6">
        <div className="grid gap-3.5 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
          <StatCard
            title="Today's Sales"
            value={summary?.totalSales ?? 0}
            icon={CalendarDays}
            loading={isLoading}
            description={pluralize(summary?.totalCount ?? 0)}
            className="col-span-2 sm:col-span-1 border-indigo-200/70 dark:border-indigo-900/50 bg-gradient-to-br from-indigo-50/50 to-white dark:from-indigo-950/25 dark:to-slate-900"
          />
          <StatCard
            title="Card"
            value={summary?.cardTotal ?? 0}
            icon={CreditCard}
            loading={isLoading}
            description={`${pluralize(summary?.cardCount ?? 0)} (Card / AI)`}
            className="border-blue-200/70 dark:border-blue-900/50 bg-gradient-to-br from-blue-50/40 to-white dark:from-blue-950/20 dark:to-slate-900"
          />
          <StatCard
            title="Bank"
            value={summary?.bankTotal ?? 0}
            icon={Landmark}
            loading={isLoading}
            description={`${pluralize(summary?.bankCount ?? 0)} (PT / ST / AIR)`}
            className="border-purple-200/70 dark:border-purple-900/50 bg-gradient-to-br from-purple-50/40 to-white dark:from-purple-950/20 dark:to-slate-900"
          />
          <StatCard
            title="Online Pay (Stripe)"
            value={summary?.onlinePayTotal ?? 0}
            icon={Globe}
            loading={isLoading}
            description={`${pluralize(summary?.onlinePayCount ?? 0)} (All Stripe)`}
            className="border-sky-200/70 dark:border-sky-900/50 bg-gradient-to-br from-sky-50/40 to-white dark:from-sky-950/20 dark:to-slate-900"
          />
          <StatCard
            title="Cash"
            value={summary?.cashTotal ?? 0}
            icon={Banknote}
            loading={isLoading}
            description={pluralize(summary?.cashCount ?? 0)}
            className="border-emerald-200/70 dark:border-emerald-900/50 bg-gradient-to-br from-emerald-50/40 to-white dark:from-emerald-950/20 dark:to-slate-900"
          />
        </div>
      </CardContent>
    </Card>
  );
}

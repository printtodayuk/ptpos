'use client';

import { useState, useEffect, useTransition, useCallback } from 'react';
import { format, differenceInSeconds } from 'date-fns';
import { Clock, Coffee, Loader2, LogIn, LogOut } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { useSession } from '@/components/auth/session-provider';
import { useFeatures } from '@/components/features/feature-provider';
import {
  getOperatorStatus,
  handleClockIn,
  handleClockOut,
  handleStartBreak,
  handleEndBreak,
} from '@/lib/server-actions-attendance';
import type { TimeRecord } from '@/lib/types';

function formatDurationWithSeconds(seconds: number) {
  if (isNaN(seconds) || seconds < 0) return '00:00:00';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.round(seconds % 60);
  const pad = (num: number) => num.toString().padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(secs)}`;
}

export function DashboardClockInCard() {
  const { operator } = useSession();
  const { features } = useFeatures();
  const { toast } = useToast();

  const [timeRecord, setTimeRecord] = useState<TimeRecord | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, startTransition] = useTransition();
  const [currentTime, setCurrentTime] = useState<Date | null>(null);

  const refreshStatus = useCallback(async (op: string) => {
    const status = await getOperatorStatus(op);
    setTimeRecord(status);
  }, []);

  useEffect(() => {
    setCurrentTime(new Date());
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!features.attendance) {
      setIsLoading(false);
      return;
    }
    if (operator) {
      setIsLoading(true);
      refreshStatus(operator).finally(() => setIsLoading(false));
    } else {
      setTimeRecord(null);
      setIsLoading(false);
    }
  }, [operator, features.attendance, refreshStatus]);

  if (!features.attendance) {
    return null;
  }

  const runAction = (
    action: (arg: any) => Promise<{ success: boolean; message: string }>,
    arg: any
  ) => {
    startTransition(async () => {
      const result = await action(arg);
      if (result.success) {
        toast({ title: 'Success', description: result.message });
        if (operator) {
          await refreshStatus(operator);
        }
      } else {
        toast({ variant: 'destructive', title: 'Error', description: result.message });
      }
    });
  };

  let totalSeconds = 0;
  let workSeconds = 0;
  let totalBreakSeconds = 0;

  if (timeRecord && currentTime) {
    const clockInTime = new Date(timeRecord.clockInTime);
    let currentBreakDuration = 0;
    const currentBreak = timeRecord.breaks.find((b) => !b.endTime);
    if (currentBreak) {
      const breakStartTime =
        typeof currentBreak.startTime === 'string'
          ? new Date(currentBreak.startTime)
          : currentBreak.startTime;
      currentBreakDuration = differenceInSeconds(currentTime, breakStartTime);
    }

    const totalCompletedBreakDuration = timeRecord.breaks
      .filter((b) => b.endTime)
      .reduce((acc, b) => {
        const endTime = b.endTime ? new Date(b.endTime) : new Date();
        const startTime = new Date(b.startTime);
        return acc + differenceInSeconds(endTime, startTime);
      }, 0);

    totalBreakSeconds = totalCompletedBreakDuration + currentBreakDuration;
    totalSeconds = differenceInSeconds(currentTime, clockInTime);
    workSeconds = Math.max(0, totalSeconds - totalBreakSeconds);
  }

  return (
    <Card className="rounded-3xl border border-emerald-200/70 dark:border-emerald-900/50 bg-white/90 dark:bg-slate-900/85 shadow-sm overflow-hidden">
      <CardContent className="p-4 sm:p-5">
        {isLoading ? (
          <div className="flex items-center justify-center py-4 gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
            <span>Checking attendance status...</span>
          </div>
        ) : !operator ? (
          <div className="text-sm text-muted-foreground text-center py-2">
            Sign in with your operator PIN to clock in.
          </div>
        ) : !timeRecord ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2.5 rounded-2xl bg-amber-500/10 text-amber-600 shrink-0">
                <Clock className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-bold truncate">Quick Clock In</h2>
                  <Badge variant="outline" className="text-xs border-amber-300 text-amber-700 bg-amber-50">
                    Not Clocked In
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Logged in as <strong>{operator}</strong>. Tap Clock In to start your shift.
                </p>
              </div>
            </div>

            <Button
              onClick={() => runAction(handleClockIn, operator)}
              disabled={isProcessing}
              className="w-full sm:w-auto min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 shadow-md"
            >
              {isProcessing ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <LogIn className="mr-2 h-4 w-4" />
              )}
              Clock In
            </Button>
          </div>
        ) : (
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Status + Live Timers */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 min-w-0 flex-1">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={cn(
                    'p-2.5 rounded-2xl shrink-0',
                    timeRecord.status === 'clocked-in'
                      ? 'bg-emerald-500/15 text-emerald-600'
                      : 'bg-amber-500/15 text-amber-600'
                  )}
                >
                  <Clock className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm sm:text-base truncate">{operator}</span>
                    <Badge
                      className={cn(
                        'capitalize text-xs text-white',
                        timeRecord.status === 'clocked-in' ? 'bg-emerald-600' : 'bg-amber-500'
                      )}
                    >
                      {timeRecord.status.replace('-', ' ')}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Since {format(new Date(timeRecord.clockInTime), 'p')}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 sm:gap-3 flex-1 max-w-md">
                <div className="rounded-xl bg-muted/50 px-2.5 py-2 text-center">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground block">
                    Work
                  </span>
                  <span
                    suppressHydrationWarning
                    className="font-mono font-bold text-xs sm:text-sm text-emerald-700 dark:text-emerald-300"
                  >
                    {formatDurationWithSeconds(workSeconds)}
                  </span>
                </div>
                <div className="rounded-xl bg-muted/50 px-2.5 py-2 text-center">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground block">
                    Break
                  </span>
                  <span
                    suppressHydrationWarning
                    className="font-mono font-bold text-xs sm:text-sm text-amber-700 dark:text-amber-300"
                  >
                    {formatDurationWithSeconds(totalBreakSeconds)}
                  </span>
                </div>
                <div className="rounded-xl bg-muted/50 px-2.5 py-2 text-center">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground block">
                    Total
                  </span>
                  <span
                    suppressHydrationWarning
                    className="font-mono font-bold text-xs sm:text-sm text-foreground"
                  >
                    {formatDurationWithSeconds(totalSeconds)}
                  </span>
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
              {timeRecord.status === 'clocked-in' && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => runAction(handleStartBreak, timeRecord.id)}
                  disabled={isProcessing}
                  className="flex-1 sm:flex-none min-h-[44px] rounded-xl font-semibold"
                >
                  <Coffee className="mr-1.5 h-4 w-4 text-amber-600" />
                  Start Break
                </Button>
              )}

              {timeRecord.status === 'on-break' && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => runAction(handleEndBreak, timeRecord.id)}
                  disabled={isProcessing}
                  className="flex-1 sm:flex-none min-h-[44px] rounded-xl border-amber-400 text-amber-700 font-semibold"
                >
                  <Coffee className="mr-1.5 h-4 w-4" />
                  End Break
                </Button>
              )}

              <Button
                type="button"
                variant="destructive"
                onClick={() => runAction(handleClockOut, timeRecord.id)}
                disabled={isProcessing || timeRecord.status === 'on-break'}
                className="flex-1 sm:flex-none min-h-[44px] rounded-xl font-bold"
              >
                <LogOut className="mr-1.5 h-4 w-4" />
                Clock Out
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

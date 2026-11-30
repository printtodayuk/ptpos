'use client';

import React, { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import { format } from 'date-fns';
import { DateRange } from 'react-day-picker';
import * as XLSX from 'xlsx';
import {
  Calendar as CalendarIcon,
  Clock,
  Download,
  Edit,
  FileSpreadsheet,
  Loader2,
  Plus,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { SimplePagination } from '@/components/ui/pagination';
import { MobileFilterSheet } from '@/components/mobile/mobile-filter-sheet';
import { EditTimeRecordDialog } from '@/components/admin/edit-time-record-dialog';
import { ManualTimeRecordDialog } from '@/components/admin/manual-time-record-dialog';
import { cn, exportToCsv } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { getMonthlyStats, getTimeRecordsForReport } from '@/lib/server-actions-attendance';
import type { EmployeeProfile, TimeRecord } from '@/lib/types';

type EmployeeTimeTabProps = {
  profile: EmployeeProfile;
  isAdmin: boolean;
  showAllOperators: boolean;
};

const ROWS_PER_PAGE = 20;

function formatDuration(minutes: number | null | undefined) {
  if (minutes === null || typeof minutes === 'undefined' || isNaN(minutes) || minutes < 0) {
    return '0h 0m';
  }
  const hours = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  return `${hours}h ${mins}m`;
}

export function EmployeeTimeTab({
  profile,
  isAdmin,
  showAllOperators,
}: EmployeeTimeTabProps) {
  const { toast } = useToast();
  const [records, setRecords] = useState<TimeRecord[]>([]);
  const [isLoading, startLoading] = useTransition();
  const [dateRange, setDateRange] = useState<DateRange | undefined>();
  const [monthlyMinutes, setMonthlyMinutes] = useState<number | null>(null);
  const [currentPage, setCurrentPage] = useState(1);

  const [recordToEdit, setRecordToEdit] = useState<TimeRecord | null>(null);
  const [isManualDialogOpen, setIsManualDialogOpen] = useState(false);

  const fetchRecords = useCallback((range?: DateRange) => {
    startLoading(async () => {
      const endOfDayDate = range?.to
        ? new Date(new Date(range.to).setHours(23, 59, 59, 999))
        : undefined;
      const data = await getTimeRecordsForReport({
        startDate: range?.from?.toISOString(),
        endDate: endOfDayDate?.toISOString(),
      });
      setRecords(data);
      setCurrentPage(1);
    });
  }, []);

  useEffect(() => {
    fetchRecords(dateRange);
  }, [dateRange, fetchRecords]);

  useEffect(() => {
    if (!showAllOperators && profile.operatorId) {
      getMonthlyStats(profile.operatorId).then((res) => {
        setMonthlyMinutes(res.totalMinutes);
      });
    } else {
      setMonthlyMinutes(null);
    }
  }, [profile.operatorId, showAllOperators]);

  const filteredRecords = useMemo(() => {
    if (showAllOperators && isAdmin) return records;
    return records.filter((r) => r.operator === profile.operatorId);
  }, [records, profile.operatorId, showAllOperators, isAdmin]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / ROWS_PER_PAGE));

  const paginatedRecords = useMemo(() => {
    const start = (currentPage - 1) * ROWS_PER_PAGE;
    return filteredRecords.slice(start, start + ROWS_PER_PAGE);
  }, [filteredRecords, currentPage]);

  const totalWorkMinutes = useMemo(
    () => filteredRecords.reduce((sum, r) => sum + (Number(r.totalWorkDuration) || 0), 0),
    [filteredRecords]
  );

  const handleExportCsv = () => {
    if (filteredRecords.length === 0) {
      toast({ variant: 'destructive', title: 'Nothing to Export' });
      return;
    }
    const rows = filteredRecords.map((r) => ({
      Date: format(new Date(r.clockInTime), 'yyyy-MM-dd'),
      Operator: r.operator,
      'Clock In': format(new Date(r.clockInTime), 'p'),
      'Clock Out': r.clockOutTime ? format(new Date(r.clockOutTime), 'p') : 'Active / N/A',
      Status: r.status,
      'Work Duration': formatDuration(r.totalWorkDuration),
      'Break Duration': formatDuration(r.totalBreakDuration),
    }));
    const prefix = showAllOperators ? 'all_employees_time' : `time_${profile.operatorId}`;
    exportToCsv(`${prefix}_${format(new Date(), 'yyyy-MM-dd')}.csv`, rows);
    toast({ title: 'CSV Exported', description: `Exported ${rows.length} time record(s).` });
  };

  const handleExportExcel = () => {
    if (filteredRecords.length === 0) {
      toast({ variant: 'destructive', title: 'Nothing to Export' });
      return;
    }
    const rows = filteredRecords.map((r) => ({
      Date: format(new Date(r.clockInTime), 'dd/MM/yyyy'),
      Operator: r.operator,
      'Clock In': format(new Date(r.clockInTime), 'p'),
      'Clock Out': r.clockOutTime ? format(new Date(r.clockOutTime), 'p') : 'Active / N/A',
      Status: r.status,
      'Work Duration': formatDuration(r.totalWorkDuration),
      'Break Duration': formatDuration(r.totalBreakDuration),
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Clock In-Out');
    const prefix = showAllOperators ? 'all_employees_time' : `time_${profile.operatorId}`;
    XLSX.writeFile(wb, `${prefix}_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
    toast({ title: 'Excel Exported', description: `Exported ${rows.length} time record(s).` });
  };

  return (
    <>
      {isAdmin && (
        <>
          <EditTimeRecordDialog
            record={recordToEdit}
            isOpen={!!recordToEdit}
            onClose={() => setRecordToEdit(null)}
            onSuccess={() => {
              setRecordToEdit(null);
              fetchRecords(dateRange);
            }}
          />
          <ManualTimeRecordDialog
            isOpen={isManualDialogOpen}
            onClose={() => setIsManualDialogOpen(false)}
            onSuccess={() => {
              setIsManualDialogOpen(false);
              fetchRecords(dateRange);
            }}
          />
        </>
      )}

      <div className="space-y-5">
        {/* Monthly Summary Card */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          <Card>
            <CardContent className="p-4 flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-muted-foreground">Viewing Scope</p>
                <p className="text-lg font-black mt-1">
                  {showAllOperators && isAdmin
                    ? 'All Operators'
                    : profile.fullName || profile.operatorId}
                </p>
              </div>
              <Clock className="h-6 w-6 text-indigo-600 shrink-0" />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-semibold text-muted-foreground">Filtered Records</p>
              <p className="text-2xl font-black mt-1">{filteredRecords.length}</p>
            </CardContent>
          </Card>

          <Card className="border-indigo-200/80">
            <CardContent className="p-4">
              <p className="text-xs font-semibold text-muted-foreground">
                {showAllOperators ? 'Filtered Total Work Hours' : `Work Hours (${format(new Date(), 'MMMM')})`}
              </p>
              <p className="text-2xl font-black mt-1 text-indigo-700 dark:text-indigo-300">
                {showAllOperators
                  ? formatDuration(totalWorkMinutes)
                  : monthlyMinutes !== null
                    ? formatDuration(monthlyMinutes)
                    : formatDuration(totalWorkMinutes)}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Clock In / Out Table & Export Toolbar */}
        <Card>
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base sm:text-lg">Clock In / Clock Out History</CardTitle>
              <CardDescription className="text-xs">
                Filter attendance shifts by date range and export CSV or Excel timesheets.
              </CardDescription>
            </div>
            {isAdmin && (
              <Button
                type="button"
                onClick={() => setIsManualDialogOpen(true)}
                className="w-full sm:w-auto min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
              >
                <Plus className="mr-2 h-4 w-4" /> Add Manual Time
              </Button>
            )}
          </CardHeader>

          <CardContent className="p-3.5 sm:p-6 pt-0 sm:pt-0 space-y-4">
            {/* Mobile Filter & Export */}
            <div className="flex md:hidden items-center gap-2">
              <MobileFilterSheet
                title="Filter & Export Time"
                activeCount={dateRange?.from ? 1 : 0}
                onClear={() => setDateRange(undefined)}
              >
                <div className="space-y-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Date Range
                  </span>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className={cn(
                          'w-full justify-start text-left font-normal min-h-[44px] rounded-xl',
                          !dateRange && 'text-muted-foreground'
                        )}
                      >
                        <CalendarIcon className="mr-2 h-4 w-4 text-indigo-600" />
                        {dateRange?.from ? (
                          dateRange.to
                            ? `${format(dateRange.from, 'dd/MM/yyyy')} - ${format(dateRange.to, 'dd/MM/yyyy')}`
                            : format(dateRange.from, 'dd/MM/yyyy')
                        ) : (
                          <span>Pick a date range</span>
                        )}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="center">
                      <Calendar
                        initialFocus
                        mode="range"
                        defaultMonth={dateRange?.from}
                        selected={dateRange}
                        onSelect={setDateRange}
                        numberOfMonths={1}
                      />
                    </PopoverContent>
                  </Popover>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleExportCsv}
                  className="w-full min-h-[44px] rounded-xl"
                >
                  <Download className="mr-2 h-4 w-4" /> Export CSV
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleExportExcel}
                  className="w-full min-h-[44px] rounded-xl border-emerald-300 text-emerald-700"
                >
                  <FileSpreadsheet className="mr-2 h-4 w-4" /> Export Excel (.xlsx)
                </Button>
              </MobileFilterSheet>

              <Button
                type="button"
                variant="outline"
                onClick={handleExportExcel}
                disabled={filteredRecords.length === 0}
                className="flex-1 min-h-[44px] rounded-xl border-emerald-300 text-emerald-700 text-xs font-semibold"
              >
                <FileSpreadsheet className="mr-1.5 h-4 w-4" /> Export Excel
              </Button>
            </div>

            {/* Desktop Filter & Export */}
            <div className="hidden md:flex flex-wrap items-center gap-2">
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn(
                      'w-[280px] justify-start text-left font-normal rounded-xl h-10',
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
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    initialFocus
                    mode="range"
                    defaultMonth={dateRange?.from}
                    selected={dateRange}
                    onSelect={setDateRange}
                    numberOfMonths={2}
                  />
                </PopoverContent>
              </Popover>

              {dateRange?.from && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setDateRange(undefined)}
                  className="rounded-xl h-10"
                >
                  Clear Date
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                onClick={handleExportCsv}
                disabled={filteredRecords.length === 0}
                className="rounded-xl h-10"
              >
                <Download className="mr-2 h-4 w-4" /> Export CSV
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={handleExportExcel}
                disabled={filteredRecords.length === 0}
                className="rounded-xl h-10 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
              >
                <FileSpreadsheet className="mr-2 h-4 w-4" /> Export Excel (.xlsx)
              </Button>
            </div>

            {/* Table & Mobile Cards */}
            <div className="border rounded-xl overflow-hidden">
              {isLoading ? (
                <div className="flex justify-center p-10">
                  <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
                </div>
              ) : filteredRecords.length === 0 ? (
                <div className="p-10 text-center text-sm text-muted-foreground">
                  No clock in / out records found for this selection.
                </div>
              ) : (
                <>
                  {/* Mobile Cards */}
                  <div className="md:hidden p-3 space-y-3">
                    {paginatedRecords.map((record) => (
                      <div key={record.id} className="rounded-2xl border bg-background p-4 space-y-2.5 shadow-sm">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="font-bold text-sm">{record.operator}</p>
                            <p className="text-xs text-muted-foreground">
                              {format(new Date(record.clockInTime), 'dd/MM/yyyy')}
                            </p>
                          </div>
                          <Badge
                            variant={record.status === 'clocked-out' ? 'default' : 'secondary'}
                            className={cn(record.status === 'clocked-out' && 'bg-emerald-600 text-white')}
                          >
                            {record.status.replace('-', ' ')}
                          </Badge>
                        </div>

                        <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted/40 p-2.5 text-xs">
                          <div>
                            <span className="text-muted-foreground block">Clock In / Out</span>
                            <span className="font-semibold">
                              {format(new Date(record.clockInTime), 'p')} –{' '}
                              {record.clockOutTime ? format(new Date(record.clockOutTime), 'p') : 'Active'}
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="text-muted-foreground block">Work / Break</span>
                            <span className="font-semibold">
                              {formatDuration(record.totalWorkDuration)} /{' '}
                              {formatDuration(record.totalBreakDuration)}
                            </span>
                          </div>
                        </div>

                        {isAdmin && (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setRecordToEdit(record)}
                            className="w-full min-h-[44px] rounded-xl text-xs font-semibold"
                          >
                            <Edit className="mr-1.5 h-4 w-4" /> Edit Time Record
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <Table>
                      <TableHeader className="bg-muted/20">
                        <TableRow>
                          <TableHead>Date</TableHead>
                          <TableHead>Operator</TableHead>
                          <TableHead>Clock In</TableHead>
                          <TableHead>Clock Out</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Work Duration</TableHead>
                          <TableHead>Break Duration</TableHead>
                          {isAdmin && <TableHead className="text-right">Actions</TableHead>}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {paginatedRecords.map((record) => (
                          <TableRow key={record.id}>
                            <TableCell>{format(new Date(record.clockInTime), 'dd/MM/yyyy')}</TableCell>
                            <TableCell className="font-semibold font-mono text-xs">{record.operator}</TableCell>
                            <TableCell>{format(new Date(record.clockInTime), 'p')}</TableCell>
                            <TableCell>
                              {record.clockOutTime ? format(new Date(record.clockOutTime), 'p') : 'Active'}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={record.status === 'clocked-out' ? 'default' : 'secondary'}
                                className={cn(record.status === 'clocked-out' && 'bg-emerald-600 text-white')}
                              >
                                {record.status.replace('-', ' ')}
                              </Badge>
                            </TableCell>
                            <TableCell className="font-semibold">
                              {formatDuration(record.totalWorkDuration)}
                            </TableCell>
                            <TableCell>{formatDuration(record.totalBreakDuration)}</TableCell>
                            {isAdmin && (
                              <TableCell className="text-right">
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  onClick={() => setRecordToEdit(record)}
                                >
                                  <Edit className="h-4 w-4" />
                                </Button>
                              </TableCell>
                            )}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  <SimplePagination
                    currentPage={currentPage}
                    totalPages={totalPages}
                    onPageChange={setCurrentPage}
                    className="px-4 py-3 border-t bg-muted/10"
                  />
                </>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

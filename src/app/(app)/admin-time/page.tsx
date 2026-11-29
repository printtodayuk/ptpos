'use client';

import { useState, useTransition, useEffect, useCallback, useMemo } from 'react';
import { format } from 'date-fns';
import { Loader2, Edit, Calendar as CalendarIcon, Plus } from 'lucide-react';
import { DateRange } from 'react-day-picker';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { getTimeRecordsForReport } from '@/lib/server-actions-attendance';
import type { TimeRecord } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { Badge } from '@/components/ui/badge';
import { PinLock } from '@/components/admin/pin-lock';
import { EditTimeRecordDialog } from '@/components/admin/edit-time-record-dialog';
import { ManualTimeRecordDialog } from '@/components/admin/manual-time-record-dialog';
import { SimplePagination } from '@/components/ui/pagination';
import { MobileFilterSheet } from '@/components/mobile/mobile-filter-sheet';


const ROWS_PER_PAGE = 10;

function formatDuration(minutes: number | null | undefined) {
    if (minutes === null || typeof minutes === 'undefined' || isNaN(minutes) || minutes < 0) return '0h 0m';
    const hours = Math.floor(minutes / 60);
    const mins = Math.round(minutes % 60);
    return `${hours}h ${mins}m`;
}

export default function AdminTimePage() {
    const [records, setRecords] = useState<TimeRecord[]>([]);
    const [isSearching, startSearchTransition] = useTransition();
    const [date, setDate] = useState<DateRange | undefined>();
    const [recordToEdit, setRecordToEdit] = useState<TimeRecord | null>(null);
    const [isManualDialogOpen, setIsManualDialogOpen] = useState(false);
    const [currentPage, setCurrentPage] = useState(1);

    const totalPages = Math.ceil(records.length / ROWS_PER_PAGE);

    const paginatedRecords = useMemo(() => {
        const startIndex = (currentPage - 1) * ROWS_PER_PAGE;
        return records.slice(startIndex, startIndex + ROWS_PER_PAGE);
    }, [records, currentPage]);

    const performSearch = useCallback((dateRange?: DateRange) => {
        startSearchTransition(async () => {
            const endOfDay = dateRange?.to ? new Date(dateRange.to.setHours(23, 59, 59, 999)) : undefined;
            const data = await getTimeRecordsForReport({
                startDate: dateRange?.from?.toISOString(),
                endDate: endOfDay?.toISOString(),
            });
            setRecords(data);
            setCurrentPage(1);
        });
    }, []);

    useEffect(() => {
        performSearch(date);
    }, [date, performSearch]);

    const handleEditSuccess = () => {
        setRecordToEdit(null);
        performSearch(date);
    };

    const handleManualSuccess = () => {
        setIsManualDialogOpen(false);
        performSearch(date);
    };

    const handlePageChange = (page: number) => {
        if (page >= 1 && page <= totalPages) {
            setCurrentPage(page);
        }
    };

    return (
        <PinLock>
            <EditTimeRecordDialog
                record={recordToEdit}
                isOpen={!!recordToEdit}
                onClose={() => setRecordToEdit(null)}
                onSuccess={handleEditSuccess}
            />
            <ManualTimeRecordDialog
                isOpen={isManualDialogOpen}
                onClose={() => setIsManualDialogOpen(false)}
                onSuccess={handleManualSuccess}
            />
            <div className="flex flex-col gap-6">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <CardHeader className="p-0">
                        <CardTitle>Admin Time Management</CardTitle>
                        <CardDescription>View and edit operator time records.</CardDescription>
                    </CardHeader>
                    <Button onClick={() => setIsManualDialogOpen(true)}>
                        <Plus className="mr-2 h-4 w-4" />
                        Add Manual Entry
                    </Button>
                </div>
                <Card>
                    <CardContent className="p-3.5 sm:p-4">
                        <div className="flex items-center gap-2">
                            <MobileFilterSheet
                              title="Filter Time Records"
                              activeCount={date?.from ? 1 : 0}
                              onClear={() => setDate(undefined)}
                            >
                              <div className="space-y-2">
                                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Date Range</span>
                                <Popover>
                                  <PopoverTrigger asChild>
                                    <Button
                                      variant="outline"
                                      className={cn(
                                        'w-full justify-start text-left font-normal min-h-[44px] rounded-xl',
                                        !date && 'text-muted-foreground'
                                      )}
                                    >
                                      <CalendarIcon className="mr-2 h-4 w-4" />
                                      {date?.from ? (
                                        date.to ? `${format(date.from, 'dd/MM/yyyy')} - ${format(date.to, 'dd/MM/yyyy')}` : format(date.from, 'dd/MM/yyyy')
                                      ) : (
                                        <span>Pick a date range</span>
                                      )}
                                    </Button>
                                  </PopoverTrigger>
                                  <PopoverContent className="w-auto p-0" align="center">
                                    <Calendar initialFocus mode="range" defaultMonth={date?.from} selected={date} onSelect={setDate} numberOfMonths={1} />
                                  </PopoverContent>
                                </Popover>
                              </div>
                            </MobileFilterSheet>

                            <Popover>
                                <PopoverTrigger asChild>
                                    <Button
                                        id="date"
                                        variant={"outline"}
                                        className={cn(
                                            "hidden md:inline-flex w-[300px] justify-start text-left font-normal",
                                            !date && "text-muted-foreground"
                                        )}
                                    >
                                        <CalendarIcon className="mr-2 h-4 w-4" />
                                        {date?.from ? (
                                            date.to ? (
                                                <>
                                                    {format(date.from, "LLL dd, y")} - {format(date.to, "LLL dd, y")}
                                                </>
                                            ) : (
                                                format(date.from, "LLL dd, y")
                                            )
                                        ) : (
                                            <span>Pick a date range</span>
                                        )}
                                    </Button>
                                </PopoverTrigger>
                                <PopoverContent className="w-auto p-0" align="start">
                                    <Calendar
                                        initialFocus
                                        mode="range"
                                        defaultMonth={date?.from}
                                        selected={date}
                                        onSelect={setDate}
                                        numberOfMonths={2}
                                    />
                                </PopoverContent>
                            </Popover>
                        </div>

                        <div className="mt-4 border rounded-lg">
                            {isSearching ? (
                                <div className="flex justify-center items-center p-10">
                                <Loader2 className="h-8 w-8 animate-spin text-primary" />
                                </div>
                            ) : records.length === 0 ? (
                                <div className="text-center text-muted-foreground p-10">
                                    No records found for the selected period.
                                </div>
                            ) : (
                            <>
                            {/* Mobile Cards View */}
                            <div className="md:hidden p-3 space-y-3">
                              {paginatedRecords.map((record) => (
                                <div key={record.id} className="rounded-2xl border bg-card p-4 shadow-sm space-y-3">
                                  <div className="flex items-center justify-between gap-2">
                                    <div>
                                      <p className="font-bold text-sm">{record.operator}</p>
                                      <p className="text-xs text-muted-foreground">{format(record.clockInTime, 'dd/MM/yyyy')}</p>
                                    </div>
                                    <Badge variant={record.status === 'clocked-out' ? 'default' : 'secondary'} className={cn(record.status === 'clocked-out' && 'bg-green-500 text-white')}>
                                      {record.status.replace('-', ' ')}
                                    </Badge>
                                  </div>
                                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted/40 p-2.5 text-xs">
                                    <div>
                                      <span className="text-muted-foreground block">Clock In / Out</span>
                                      <span className="font-semibold">{format(record.clockInTime, 'p')} – {record.clockOutTime ? format(record.clockOutTime, 'p') : 'N/A'}</span>
                                    </div>
                                    <div className="text-right">
                                      <span className="text-muted-foreground block">Work / Break</span>
                                      <span className="font-semibold">{formatDuration(record.totalWorkDuration)} / {formatDuration(record.totalBreakDuration)}</span>
                                    </div>
                                  </div>
                                  <Button variant="outline" onClick={() => setRecordToEdit(record)} className="w-full min-h-[44px] rounded-xl text-xs font-semibold">
                                    <Edit className="mr-2 h-4 w-4" /> Edit Time Record
                                  </Button>
                                </div>
                              ))}
                            </div>

                            {/* Desktop Table */}
                            <div className="hidden md:block">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Date</TableHead>
                                        <TableHead>Operator</TableHead>
                                        <TableHead>Clock In</TableHead>
                                        <TableHead>Clock Out</TableHead>
                                        <TableHead>Status</TableHead>
                                        <TableHead>Work Duration</TableHead>
                                        <TableHead>Break Duration</TableHead>
                                        <TableHead><span className="sr-only">Actions</span></TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {paginatedRecords.map((record) => (
                                    <TableRow key={record.id}>
                                        <TableCell>{format(record.clockInTime, 'dd/MM/yyyy')}</TableCell>
                                        <TableCell>{record.operator}</TableCell>
                                        <TableCell>{format(record.clockInTime, 'p')}</TableCell>
                                        <TableCell>{record.clockOutTime ? format(record.clockOutTime, 'p') : 'N/A'}</TableCell>
                                        <TableCell>
                                            <Badge variant={record.status === 'clocked-out' ? 'default' : 'secondary'} className={cn(record.status === 'clocked-out' && 'bg-green-500 text-white')}>
                                                {record.status.replace('-', ' ')}
                                            </Badge>
                                        </TableCell>
                                        <TableCell>{formatDuration(record.totalWorkDuration)}</TableCell>
                                        <TableCell>{formatDuration(record.totalBreakDuration)}</TableCell>
                                        <TableCell className="text-right">
                                            <Button variant="ghost" size="icon" onClick={() => setRecordToEdit(record)}>
                                                <Edit className="h-4 w-4" />
                                                <span className="sr-only">Edit</span>
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                            </div>
                            <SimplePagination 
                                currentPage={currentPage} 
                                totalPages={totalPages} 
                                onPageChange={handlePageChange}
                                className="p-4 border-t"
                            />
                            </>
                        )}
                        </div>
                    </CardContent>
                </Card>
            </div>
        </PinLock>
    );
}

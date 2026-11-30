'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { differenceInCalendarDays, format } from 'date-fns';
import { enGB } from 'date-fns/locale';
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  Loader2,
  Plus,
  Send,
  XCircle,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { useSession } from '@/components/auth/session-provider';
import { reviewLeaveRequest, submitLeaveRequest } from '@/lib/server-actions-employees';
import {
  leaveTypes,
  type EmployeeProfile,
  type LeaveRequest,
  type LeaveStatus,
  type LeaveType,
} from '@/lib/types';

type EmployeeLeaveTabProps = {
  profile: EmployeeProfile;
  leaveRequests: LeaveRequest[];
  isAdmin: boolean;
  showAllOperators: boolean;
  onUpdated: () => void;
};

function getLeaveBadgeClass(status: LeaveStatus) {
  switch (status) {
    case 'Approved':
      return 'bg-emerald-100 text-emerald-800 border-emerald-300';
    case 'Rejected':
      return 'bg-rose-100 text-rose-800 border-rose-300';
    case 'Cancelled':
      return 'bg-slate-100 text-slate-700 border-slate-300';
    default:
      return 'bg-amber-100 text-amber-800 border-amber-300';
  }
}

export function EmployeeLeaveTab({
  profile,
  leaveRequests,
  isAdmin,
  showAllOperators,
  onUpdated,
}: EmployeeLeaveTabProps) {
  const { operator } = useSession();
  const { toast } = useToast();

  const [isApplyOpen, setIsApplyOpen] = useState(false);
  const [leaveType, setLeaveType] = useState<LeaveType>('Annual Leave');
  const [startDate, setStartDate] = useState<Date>(new Date());
  const [endDate, setEndDate] = useState<Date>(new Date());
  const [daysStr, setDaysStr] = useState('1');
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  useEffect(() => {
    const diff = differenceInCalendarDays(endDate, startDate) + 1;
    if (diff >= 1) {
      setDaysStr(String(diff));
    }
  }, [startDate, endDate]);

  const activeHrYear = profile.hrYearLabel || '2026-2027';

  const employeeRequests = useMemo(() => {
    if (showAllOperators && isAdmin) return leaveRequests;
    return leaveRequests.filter((r) => r.operatorId === profile.operatorId);
  }, [leaveRequests, profile.operatorId, showAllOperators, isAdmin]);

  const leaveStats = useMemo(() => {
    const ownInHrYear = leaveRequests.filter(
      (r) =>
        r.operatorId === profile.operatorId &&
        (!r.hrYearLabel || r.hrYearLabel === activeHrYear)
    );
    const approvedDays = ownInHrYear
      .filter((r) => r.status === 'Approved')
      .reduce((s, r) => s + (Number(r.days) || 0), 0);
    const pendingDays = ownInHrYear
      .filter((r) => r.status === 'Pending')
      .reduce((s, r) => s + (Number(r.days) || 0), 0);
    const allowance = Number(profile.annualLeaveAllowance) || 0;
    return {
      allowance,
      approvedDays,
      pendingDays,
      remainingDays: Math.max(0, allowance - approvedDays),
    };
  }, [leaveRequests, profile.operatorId, profile.annualLeaveAllowance, activeHrYear]);

  const handleApplyLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    const days = Math.max(0.5, parseFloat(daysStr) || 1);
    if (!reason.trim()) {
      toast({
        variant: 'destructive',
        title: 'Reason Required',
        description: 'Please enter a reason for leave.',
      });
      return;
    }

    setIsSubmitting(true);
    const res = await submitLeaveRequest({
      operatorId: profile.operatorId,
      employeeName: profile.fullName || profile.operatorId,
      hrYearLabel: activeHrYear,
      leaveType,
      startDate,
      endDate,
      days,
      reason: reason.trim(),
    });
    setIsSubmitting(false);

    if (res.success) {
      toast({ title: 'Leave Applied', description: res.message });
      setIsApplyOpen(false);
      setReason('');
      onUpdated();
    } else {
      toast({ variant: 'destructive', title: 'Error', description: res.message });
    }
  };

  const handleStatusUpdate = async (req: LeaveRequest, status: LeaveStatus) => {
    if (!req.id) return;
    setReviewingId(req.id);
    const res = await reviewLeaveRequest(req.id, status, operator || 'Admin');
    setReviewingId(null);

    if (res.success) {
      toast({ title: `Leave ${status}`, description: res.message });
      onUpdated();
    } else {
      toast({ variant: 'destructive', title: 'Update Failed', description: res.message });
    }
  };

  return (
    <div className="space-y-5">
      {/* HR Year Balance Summary Cards */}
      {!showAllOperators && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-semibold text-muted-foreground">Active HR Year</p>
              <p className="text-lg sm:text-xl font-black mt-1">{activeHrYear}</p>
              {profile.hrYearStart && profile.hrYearEnd && (
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {format(new Date(profile.hrYearStart), 'dd/MM/yy')} –{' '}
                  {format(new Date(profile.hrYearEnd), 'dd/MM/yy')}
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-semibold text-muted-foreground">Leave Allowance</p>
              <p className="text-2xl font-black mt-1 text-indigo-700 dark:text-indigo-300">
                {leaveStats.allowance} <span className="text-xs font-semibold">days</span>
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-semibold text-muted-foreground">Used / Pending</p>
              <p className="text-2xl font-black mt-1">
                {leaveStats.approvedDays}{' '}
                <span className="text-xs font-semibold text-amber-600">
                  ({leaveStats.pendingDays} pending)
                </span>
              </p>
            </CardContent>
          </Card>

          <Card className="border-emerald-300/70">
            <CardContent className="p-4">
              <p className="text-xs font-semibold text-muted-foreground">Remaining Balance</p>
              <p className="text-2xl font-black mt-1 text-emerald-600">
                {leaveStats.remainingDays} <span className="text-xs font-semibold">days</span>
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Leave Requests Table / Mobile Cards */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base sm:text-lg">
              {showAllOperators && isAdmin ? 'All Employees Leave Requests' : 'Leave History & Applications'}
            </CardTitle>
            <CardDescription className="text-xs">
              Apply for leave, track approval status, and review HR Year leave deductions.
            </CardDescription>
          </div>
          {!showAllOperators && (
            <Button
              type="button"
              onClick={() => setIsApplyOpen(true)}
              className="w-full sm:w-auto min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
            >
              <Plus className="mr-2 h-4 w-4" />
              Apply for Leave
            </Button>
          )}
        </CardHeader>

        <CardContent className="p-0">
          {employeeRequests.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">
              No leave requests recorded yet.
            </div>
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="md:hidden p-3 space-y-3">
                {employeeRequests.map((req) => {
                  const busy = reviewingId === req.id;
                  const canApprove = isAdmin && req.status === 'Pending';
                  const canCancelOwn =
                    !isAdmin && req.operatorId === operator && req.status === 'Pending';

                  return (
                    <div key={req.id} className="rounded-2xl border bg-background p-4 space-y-2.5 shadow-sm">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm">{req.employeeName}</span>
                            <Badge variant="outline" className="text-[10px]">
                              {req.leaveType}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {format(new Date(req.startDate), 'dd/MM/yyyy')} &rarr;{' '}
                            {format(new Date(req.endDate), 'dd/MM/yyyy')} &bull;{' '}
                            <strong>{req.days} day(s)</strong>
                          </p>
                        </div>
                        <Badge variant="outline" className={cn('text-xs shrink-0', getLeaveBadgeClass(req.status))}>
                          {req.status}
                        </Badge>
                      </div>

                      <p className="text-xs bg-muted/40 rounded-xl p-2.5 break-words">{req.reason}</p>

                      {(canApprove || canCancelOwn) && (
                        <div className="flex items-center gap-2 pt-1">
                          {canApprove && (
                            <>
                              <Button
                                type="button"
                                disabled={busy}
                                onClick={() => handleStatusUpdate(req, 'Approved')}
                                className="flex-1 min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                              >
                                <CheckCircle2 className="mr-1.5 h-4 w-4" /> Approve
                              </Button>
                              <Button
                                type="button"
                                variant="destructive"
                                disabled={busy}
                                onClick={() => handleStatusUpdate(req, 'Rejected')}
                                className="flex-1 min-h-[44px] rounded-xl text-xs font-bold"
                              >
                                <XCircle className="mr-1.5 h-4 w-4" /> Reject
                              </Button>
                            </>
                          )}
                          {canCancelOwn && (
                            <Button
                              type="button"
                              variant="outline"
                              disabled={busy}
                              onClick={() => handleStatusUpdate(req, 'Cancelled')}
                              className="w-full min-h-[44px] rounded-xl text-xs font-semibold text-rose-600"
                            >
                              Cancel Application
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <Table>
                  <TableHeader className="bg-muted/20">
                    <TableRow>
                      <TableHead>Employee</TableHead>
                      <TableHead>HR Year</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Dates</TableHead>
                      <TableHead className="text-right">Days</TableHead>
                      <TableHead>Reason</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {employeeRequests.map((req) => {
                      const busy = reviewingId === req.id;
                      return (
                        <TableRow key={req.id}>
                          <TableCell className="font-semibold">
                            {req.employeeName}
                            <div className="text-[11px] text-muted-foreground font-mono">
                              {req.operatorId}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">{req.hrYearLabel}</TableCell>
                          <TableCell>
                            <Badge variant="outline">{req.leaveType}</Badge>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-xs">
                            {format(new Date(req.startDate), 'dd/MM/yyyy')} &ndash;{' '}
                            {format(new Date(req.endDate), 'dd/MM/yyyy')}
                          </TableCell>
                          <TableCell className="text-right font-bold">{req.days}</TableCell>
                          <TableCell className="max-w-[220px] truncate text-xs">{req.reason}</TableCell>
                          <TableCell>
                            <Badge variant="outline" className={cn('text-xs', getLeaveBadgeClass(req.status))}>
                              {req.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap">
                            {isAdmin && req.status === 'Pending' ? (
                              <div className="flex justify-end gap-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => handleStatusUpdate(req, 'Approved')}
                                  className="h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
                                >
                                  Approve
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="destructive"
                                  disabled={busy}
                                  onClick={() => handleStatusUpdate(req, 'Rejected')}
                                  className="h-8 rounded-lg text-xs"
                                >
                                  Reject
                                </Button>
                              </div>
                            ) : req.operatorId === operator && req.status === 'Pending' ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                onClick={() => handleStatusUpdate(req, 'Cancelled')}
                                className="h-8 text-xs text-rose-600"
                              >
                                Cancel
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                {req.reviewedBy ? `By ${req.reviewedBy}` : '—'}
                              </span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Apply for Leave Modal */}
      <Dialog open={isApplyOpen} onOpenChange={setIsApplyOpen}>
        <DialogContent className="max-w-md w-[95vw] rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-bold">
              Apply for Leave — {profile.fullName || profile.operatorId}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleApplyLeave} className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Leave Type
              </Label>
              <Select value={leaveType} onValueChange={(v) => setLeaveType(v as LeaveType)}>
                <SelectTrigger className="rounded-xl min-h-[44px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {leaveTypes.map((lt) => (
                    <SelectItem key={lt} value={lt}>
                      {lt}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Start Date
                </Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" type="button" className="w-full justify-start rounded-xl min-h-[44px] text-xs">
                      <CalendarIcon className="mr-1.5 h-4 w-4 text-indigo-600" />
                      {format(startDate, 'dd/MM/yyyy', { locale: enGB })}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      selected={startDate}
                      onSelect={(d) => {
                        if (d) {
                          setStartDate(d);
                          if (d > endDate) setEndDate(d);
                        }
                      }}
                    />
                  </PopoverContent>
                </Popover>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  End Date
                </Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" type="button" className="w-full justify-start rounded-xl min-h-[44px] text-xs">
                      <CalendarIcon className="mr-1.5 h-4 w-4 text-indigo-600" />
                      {format(endDate, 'dd/MM/yyyy', { locale: enGB })}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="end">
                    <Calendar
                      mode="single"
                      selected={endDate}
                      onSelect={(d) => d && setEndDate(d)}
                    />
                  </PopoverContent>
                </Popover>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Total Days (Editable for Half-Days)
              </Label>
              <Input
                type="number"
                step="0.5"
                min="0.5"
                value={daysStr}
                onChange={(e) => setDaysStr(e.target.value)}
                className="rounded-xl min-h-[44px] font-bold"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Reason / Notes
              </Label>
              <Textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason for leave request..."
                className="rounded-xl"
                required
              />
            </div>

            <div className="flex items-center gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsApplyOpen(false)}
                className="min-h-[44px] rounded-xl"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting}
                className="flex-1 min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
              >
                {isSubmitting ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Send className="mr-2 h-4 w-4" />
                )}
                Submit Leave Application
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

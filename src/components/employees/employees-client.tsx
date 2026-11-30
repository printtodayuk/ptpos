'use client';

import React, { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import {
  CalendarDays,
  Clock,
  FileCheck2,
  Loader2,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { useSession } from '@/components/auth/session-provider';
import {
  getAllEmployeeProfiles,
  getEmployeeDocuments,
  getLeaveRequests,
} from '@/lib/server-actions-employees';
import { EmployeeInfoTab } from './employee-info-tab';
import { EmployeeLeaveTab } from './employee-leave-tab';
import { EmployeeDocumentsTab } from './employee-documents-tab';
import { EmployeeTimeTab } from './employee-time-tab';
import type { EmployeeDocument, EmployeeProfile, LeaveRequest } from '@/lib/types';

function makeFallbackProfile(operatorId: string): EmployeeProfile {
  const now = new Date();
  const year = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return {
    id: operatorId,
    operatorId,
    fullName: operatorId,
    employeeCode: operatorId,
    jobTitle: '',
    department: '',
    email: '',
    phone: '',
    address: '',
    emergencyContact: '',
    startDate: null,
    hrYearLabel: `${year}-${year + 1}`,
    hrYearStart: new Date(year, 3, 1).toISOString(),
    hrYearEnd: new Date(year + 1, 2, 31).toISOString(),
    annualLeaveAllowance: 28,
    passportNumber: '',
    passportExpiry: null,
    workPermitNumber: '',
    workPermitExpiry: null,
    employmentStatus: 'Active',
    notes: '',
  };
}

export function EmployeesClient() {
  const { operator, operators, isAdmin, login, refreshOperators } = useSession();

  const [profiles, setProfiles] = useState<EmployeeProfile[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [documents, setDocuments] = useState<EmployeeDocument[]>([]);
  const [isLoading, startLoading] = useTransition();

  // For Admin: 'ALL' or specific operatorId. Non-admin is always locked to their own operator.
  const [selectedScope, setSelectedScope] = useState<string>(operator || '');
  const [activeSubTab, setActiveSubTab] = useState<'info' | 'leave' | 'documents' | 'time'>('info');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get('tab');
      if (tab && ['info', 'leave', 'documents', 'time'].includes(tab)) {
        setActiveSubTab(tab as 'info' | 'leave' | 'documents' | 'time');
      }
    }
  }, []);

  // Ensure non-admins stay locked to their own operator
  useEffect(() => {
    if (!operator) return;
    if (!isAdmin) {
      setSelectedScope(operator);
    } else if (!selectedScope) {
      setSelectedScope(operator);
    }
  }, [operator, isAdmin, selectedScope]);

  const loadHrData = useCallback(() => {
    if (!operator) return;
    startLoading(async () => {
      if (isAdmin) {
        const [allProfiles, allLeaves, allDocs] = await Promise.all([
          getAllEmployeeProfiles(),
          getLeaveRequests(),
          getEmployeeDocuments(),
        ]);
        setProfiles(allProfiles);
        setLeaveRequests(allLeaves);
        setDocuments(allDocs);
      } else {
        const [allProfiles, ownLeaves, ownDocs] = await Promise.all([
          getAllEmployeeProfiles(),
          getLeaveRequests(operator),
          getEmployeeDocuments(operator),
        ]);
        setProfiles(allProfiles.filter((p) => p.operatorId === operator));
        setLeaveRequests(ownLeaves);
        setDocuments(ownDocs);
      }
    });
  }, [operator, isAdmin]);

  useEffect(() => {
    loadHrData();
  }, [loadHrData]);

  const employeeList = useMemo(() => {
    const ops = isAdmin ? operators : operators.filter((o) => o.id === operator);
    return ops.map((op) => {
      const saved = profiles.find((p) => p.operatorId === op.id);
      return {
        operatorRecord: op,
        profile: saved || makeFallbackProfile(op.id),
      };
    });
  }, [operators, profiles, isAdmin, operator]);

  const showAllOperators = isAdmin && selectedScope === 'ALL';

  const activeOperatorId = useMemo(() => {
    if (!isAdmin) return operator || '';
    if (selectedScope !== 'ALL' && employeeList.some((e) => e.operatorRecord.id === selectedScope)) {
      return selectedScope;
    }
    return operator || employeeList[0]?.operatorRecord.id || '';
  }, [isAdmin, selectedScope, employeeList, operator]);

  const activeEmployee = useMemo(() => {
    return (
      employeeList.find((e) => e.operatorRecord.id === activeOperatorId) || {
        operatorRecord: { id: activeOperatorId, pin: '', isAdmin: false },
        profile: makeFallbackProfile(activeOperatorId),
      }
    );
  }, [employeeList, activeOperatorId]);

  const handleOperatorRenamed = async (oldId: string, newId: string) => {
    if (operator === oldId) {
      login(newId as any);
    }
    setSelectedScope(newId);
    await refreshOperators();
    loadHrData();
  };

  if (!operator) {
    return (
      <Card>
        <CardContent className="p-10 text-center text-muted-foreground">
          Please sign in to view Employee &amp; HR records.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-5 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="p-2 rounded-2xl bg-gradient-to-tr from-indigo-600 to-purple-600 text-white shadow-md shrink-0">
              <Users className="h-6 w-6" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              Employees &amp; HR
            </h1>
            {isAdmin ? (
              <Badge className="bg-indigo-600 text-white font-semibold">
                <ShieldCheck className="mr-1 h-3.5 w-3.5" /> Admin HR Control
              </Badge>
            ) : (
              <Badge variant="secondary" className="font-semibold">
                <UserCheck className="mr-1 h-3.5 w-3.5" /> My Profile ({operator})
              </Badge>
            )}
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            {isAdmin
              ? 'Switch between employees to manage HR Year, leave requests, onboarding documents, and Clock In/Out exports.'
              : 'View your employee details, HR Year leave allowance, uploaded HR documents, apply for leave, and export your Clock In/Out times.'}
          </p>
        </div>
      </div>

      {/* Admin-Only Dynamic Employee Tab Switcher */}
      {isAdmin && (
        <Card className="border-primary/20 bg-muted/20">
          <CardContent className="p-3 sm:p-4 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Switch Employee / View Scope
            </div>
            <div className="w-full overflow-x-auto pb-1">
              <div className="inline-flex items-center gap-2 min-w-full sm:min-w-0">
                <Button
                  type="button"
                  variant={selectedScope === 'ALL' ? 'default' : 'outline'}
                  onClick={() => {
                    setSelectedScope('ALL');
                    if (activeSubTab === 'info') {
                      setActiveSubTab('time');
                    }
                  }}
                  className={cn(
                    'min-h-[44px] rounded-xl text-xs font-bold shrink-0 px-3.5',
                    selectedScope === 'ALL' && 'bg-indigo-600 hover:bg-indigo-700 text-white'
                  )}
                >
                  <Users className="mr-1.5 h-4 w-4" />
                  All Employees
                </Button>

                {employeeList.map(({ operatorRecord, profile }) => {
                  const isActive = selectedScope === operatorRecord.id;
                  const showFullName =
                    profile.fullName && profile.fullName !== operatorRecord.id;
                  return (
                    <Button
                      key={operatorRecord.id}
                      type="button"
                      variant={isActive ? 'default' : 'outline'}
                      onClick={() => setSelectedScope(operatorRecord.id)}
                      className={cn(
                        'min-h-[44px] rounded-xl text-xs font-semibold shrink-0 px-3.5 flex items-center gap-1.5',
                        isActive && 'bg-indigo-600 hover:bg-indigo-700 text-white'
                      )}
                    >
                      <span className="font-mono font-bold">{operatorRecord.id}</span>
                      {showFullName && (
                        <span className="opacity-85 max-w-[110px] truncate">
                          ({profile.fullName})
                        </span>
                      )}
                      {operatorRecord.isAdmin && (
                        <Badge
                          variant={isActive ? 'secondary' : 'outline'}
                          className="text-[9px] px-1.5 py-0 ml-0.5"
                        >
                          Admin
                        </Badge>
                      )}
                    </Button>
                  );
                })}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {isLoading && profiles.length === 0 ? (
        <div className="flex justify-center p-12">
          <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
        </div>
      ) : (
        <Tabs
          value={activeSubTab}
          onValueChange={(v) => setActiveSubTab(v as 'info' | 'leave' | 'documents' | 'time')}
          className="w-full space-y-5"
        >
          <div className="w-full overflow-x-auto pb-1">
            <TabsList className="inline-flex h-auto p-1.5 rounded-2xl bg-muted/70 gap-1 min-w-full sm:w-auto justify-start">
              <TabsTrigger
                value="info"
                className="min-h-[44px] rounded-xl px-3.5 text-xs sm:text-sm font-semibold gap-1.5 whitespace-nowrap shrink-0 data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm"
              >
                <UserCheck className="h-4 w-4 shrink-0" />
                <span>Info &amp; HR Year</span>
              </TabsTrigger>
              <TabsTrigger
                value="leave"
                className="min-h-[44px] rounded-xl px-3.5 text-xs sm:text-sm font-semibold gap-1.5 whitespace-nowrap shrink-0 data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm"
              >
                <CalendarDays className="h-4 w-4 shrink-0" />
                <span>Leave</span>
              </TabsTrigger>
              <TabsTrigger
                value="documents"
                className="min-h-[44px] rounded-xl px-3.5 text-xs sm:text-sm font-semibold gap-1.5 whitespace-nowrap shrink-0 data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm"
              >
                <FileCheck2 className="h-4 w-4 shrink-0" />
                <span>Documents</span>
              </TabsTrigger>
              <TabsTrigger
                value="time"
                className="min-h-[44px] rounded-xl px-3.5 text-xs sm:text-sm font-semibold gap-1.5 whitespace-nowrap shrink-0 data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm"
              >
                <Clock className="h-4 w-4 shrink-0" />
                <span>Clock In / Out</span>
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="info" className="mt-0">
            {showAllOperators ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {employeeList.map(({ operatorRecord, profile }) => (
                  <Card
                    key={operatorRecord.id}
                    onClick={() => setSelectedScope(operatorRecord.id)}
                    className="cursor-pointer hover:border-indigo-400 transition-all"
                  >
                    <CardContent className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-base truncate">{profile.fullName}</span>
                        <Badge variant="outline" className="font-mono text-xs shrink-0">
                          {operatorRecord.id}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {profile.jobTitle || 'Role not set'} &bull; {profile.department || 'General'}
                      </p>
                      <div className="flex items-center justify-between pt-2 border-t text-xs">
                        <span>HR Year: {profile.hrYearLabel}</span>
                        <Badge variant="secondary">{profile.annualLeaveAllowance}d Leave</Badge>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <EmployeeInfoTab
                profile={activeEmployee.profile}
                isAdmin={isAdmin}
                isCurrentOperatorAdmin={Boolean(activeEmployee.operatorRecord.isAdmin)}
                onProfileSaved={loadHrData}
                onOperatorRenamed={handleOperatorRenamed}
              />
            )}
          </TabsContent>

          <TabsContent value="leave" className="mt-0">
            <EmployeeLeaveTab
              profile={activeEmployee.profile}
              leaveRequests={leaveRequests}
              isAdmin={isAdmin}
              showAllOperators={showAllOperators}
              onUpdated={loadHrData}
            />
          </TabsContent>

          <TabsContent value="documents" className="mt-0">
            <EmployeeDocumentsTab
              profile={activeEmployee.profile}
              documents={documents}
              isAdmin={isAdmin}
              showAllOperators={showAllOperators}
              onUpdated={loadHrData}
            />
          </TabsContent>

          <TabsContent value="time" className="mt-0">
            <EmployeeTimeTab
              profile={activeEmployee.profile}
              isAdmin={isAdmin}
              showAllOperators={showAllOperators}
            />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

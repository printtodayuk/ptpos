'use client';

import React, { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { enGB } from 'date-fns/locale';
import {
  Briefcase,
  Calendar as CalendarIcon,
  Check,
  Edit3,
  KeyRound,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Save,
  ShieldAlert,
  User,
  X,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { saveEmployeeProfile } from '@/lib/server-actions-employees';
import { renameOperator } from '@/lib/server-actions-operators';
import type { EmployeeProfile } from '@/lib/types';

type EmployeeInfoTabProps = {
  profile: EmployeeProfile;
  isAdmin: boolean;
  isCurrentOperatorAdmin?: boolean;
  onProfileSaved: () => void;
  onOperatorRenamed: (oldId: string, newId: string) => void;
};

function DatePickerButton({
  value,
  onChange,
  disabled,
  placeholder = 'Select date',
}: {
  value?: Date | null;
  onChange: (date: Date | null) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          className={cn(
            'w-full justify-start text-left font-normal rounded-xl min-h-[44px]',
            !value && 'text-muted-foreground'
          )}
        >
          <CalendarIcon className="mr-2 h-4 w-4 text-indigo-600 shrink-0" />
          {value ? format(value, 'dd/MM/yyyy', { locale: enGB }) : placeholder}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={value || undefined}
          onSelect={(d) => onChange(d || null)}
          initialFocus
        />
        {value && (
          <div className="p-2 border-t flex justify-end">
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
              Clear
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function toValidDate(val?: Date | string | null): Date | null {
  if (!val) return null;
  const d = val instanceof Date ? val : new Date(val);
  return isNaN(d.getTime()) ? null : d;
}

export function EmployeeInfoTab({
  profile,
  isAdmin,
  isCurrentOperatorAdmin,
  onProfileSaved,
  onOperatorRenamed,
}: EmployeeInfoTabProps) {
  const { toast } = useToast();
  const [isSaving, setIsSaving] = useState(false);

  const [fullName, setFullName] = useState(profile.fullName || profile.operatorId);
  const [employeeCode, setEmployeeCode] = useState(profile.employeeCode || '');
  const [jobTitle, setJobTitle] = useState(profile.jobTitle || '');
  const [department, setDepartment] = useState(profile.department || '');
  const [employmentStatus, setEmploymentStatus] = useState<'Active' | 'On Leave' | 'Inactive'>(
    profile.employmentStatus || 'Active'
  );
  const [email, setEmail] = useState(profile.email || '');
  const [phone, setPhone] = useState(profile.phone || '');
  const [address, setAddress] = useState(profile.address || '');
  const [emergencyContact, setEmergencyContact] = useState(profile.emergencyContact || '');
  const [startDate, setStartDate] = useState<Date | null>(toValidDate(profile.startDate));

  const [hrYearLabel, setHrYearLabel] = useState(profile.hrYearLabel || '2026-2027');
  const [hrYearStart, setHrYearStart] = useState<Date | null>(toValidDate(profile.hrYearStart));
  const [hrYearEnd, setHrYearEnd] = useState<Date | null>(toValidDate(profile.hrYearEnd));
  const [annualLeaveAllowance, setAnnualLeaveAllowance] = useState(
    String(profile.annualLeaveAllowance ?? 28)
  );

  const [passportNumber, setPassportNumber] = useState(profile.passportNumber || '');
  const [passportExpiry, setPassportExpiry] = useState<Date | null>(
    toValidDate(profile.passportExpiry)
  );
  const [workPermitNumber, setWorkPermitNumber] = useState(profile.workPermitNumber || '');
  const [workPermitExpiry, setWorkPermitExpiry] = useState<Date | null>(
    toValidDate(profile.workPermitExpiry)
  );
  const [notes, setNotes] = useState(profile.notes || '');

  // Rename operator ID inline state (Admin only, non-PTITAdmin)
  const [isRenaming, setIsRenaming] = useState(false);
  const [newOperatorId, setNewOperatorId] = useState(profile.operatorId);
  const [savingRename, setSavingRename] = useState(false);

  useEffect(() => {
    setFullName(profile.fullName || profile.operatorId);
    setEmployeeCode(profile.employeeCode || '');
    setJobTitle(profile.jobTitle || '');
    setDepartment(profile.department || '');
    setEmploymentStatus(profile.employmentStatus || 'Active');
    setEmail(profile.email || '');
    setPhone(profile.phone || '');
    setAddress(profile.address || '');
    setEmergencyContact(profile.emergencyContact || '');
    setStartDate(toValidDate(profile.startDate));
    setHrYearLabel(profile.hrYearLabel || '2026-2027');
    setHrYearStart(toValidDate(profile.hrYearStart));
    setHrYearEnd(toValidDate(profile.hrYearEnd));
    setAnnualLeaveAllowance(String(profile.annualLeaveAllowance ?? 28));
    setPassportNumber(profile.passportNumber || '');
    setPassportExpiry(toValidDate(profile.passportExpiry));
    setWorkPermitNumber(profile.workPermitNumber || '');
    setWorkPermitExpiry(toValidDate(profile.workPermitExpiry));
    setNotes(profile.notes || '');
    setIsRenaming(false);
    setNewOperatorId(profile.operatorId);
  }, [profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;

    setIsSaving(true);
    const res = await saveEmployeeProfile({
      id: profile.id,
      operatorId: profile.operatorId,
      fullName: fullName.trim() || profile.operatorId,
      employeeCode: employeeCode.trim(),
      jobTitle: jobTitle.trim(),
      department: department.trim(),
      employmentStatus,
      email: email.trim(),
      phone: phone.trim(),
      address: address.trim(),
      emergencyContact: emergencyContact.trim(),
      startDate,
      hrYearLabel: hrYearLabel.trim() || '2026-2027',
      hrYearStart,
      hrYearEnd,
      annualLeaveAllowance: Math.max(0, Number(annualLeaveAllowance) || 0),
      passportNumber: passportNumber.trim(),
      passportExpiry,
      workPermitNumber: workPermitNumber.trim(),
      workPermitExpiry,
      notes: notes.trim() || null,
    });
    setIsSaving(false);

    if (res.success) {
      toast({ title: 'Saved', description: res.message });
      onProfileSaved();
    } else {
      toast({ variant: 'destructive', title: 'Error', description: res.message });
    }
  };

  const handleConfirmRename = async () => {
    if (!isAdmin || profile.operatorId === 'PTITAdmin') return;
    setSavingRename(true);
    const res = await renameOperator(profile.operatorId, newOperatorId);
    setSavingRename(false);

    if (res.success && res.newId) {
      toast({ title: 'Operator Renamed', description: res.message });
      setIsRenaming(false);
      onOperatorRenamed(profile.operatorId, res.newId);
    } else {
      toast({ variant: 'destructive', title: 'Rename Failed', description: res.message });
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-5">
      {/* Linked Operator Identity Card */}
      <Card>
        <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base sm:text-lg flex items-center gap-2">
              <User className="h-5 w-5 text-indigo-600 shrink-0" />
              <span>Employee Information</span>
            </CardTitle>
            <CardDescription className="text-xs">
              Linked to Operator Login ID{' '}
              <span className="font-mono font-bold text-foreground">{profile.operatorId}</span>
              {isCurrentOperatorAdmin && (
                <Badge variant="secondary" className="ml-2 text-[10px]">
                  Admin Access
                </Badge>
              )}
            </CardDescription>
          </div>

          {isAdmin && profile.operatorId !== 'PTITAdmin' && (
            <div>
              {isRenaming ? (
                <div className="flex items-center gap-1.5">
                  <Input
                    value={newOperatorId}
                    onChange={(e) => setNewOperatorId(e.target.value.toUpperCase())}
                    placeholder="New Operator ID"
                    className="min-h-[44px] w-40 font-mono text-xs"
                  />
                  <Button
                    type="button"
                    size="icon"
                    disabled={savingRename}
                    onClick={handleConfirmRename}
                    className="min-h-[44px] min-w-[44px] bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl"
                  >
                    {savingRename ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    onClick={() => setIsRenaming(false)}
                    className="min-h-[44px] min-w-[44px] rounded-xl"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsRenaming(true)}
                  className="min-h-[44px] rounded-xl text-xs font-semibold"
                >
                  <Edit3 className="mr-1.5 h-4 w-4 text-indigo-600" />
                  Change Operator ID
                </Button>
              )}
            </div>
          )}
        </CardHeader>

        <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Employee Full Name
            </Label>
            <Input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              disabled={!isAdmin}
              className="rounded-xl min-h-[44px]"
              placeholder="e.g. Alex Rahman"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Staff / Payroll Code (Optional)
            </Label>
            <Input
              value={employeeCode}
              onChange={(e) => setEmployeeCode(e.target.value)}
              disabled={!isAdmin}
              className="rounded-xl min-h-[44px]"
              placeholder="e.g. EMP-001 (separate from Operator ID)"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Employment Status
            </Label>
            <Select
              value={employmentStatus}
              onValueChange={(v) => setEmploymentStatus(v as 'Active' | 'On Leave' | 'Inactive')}
              disabled={!isAdmin}
            >
              <SelectTrigger className="rounded-xl min-h-[44px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Active">Active</SelectItem>
                <SelectItem value="On Leave">On Leave</SelectItem>
                <SelectItem value="Inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
              <Briefcase className="h-3.5 w-3.5" /> Job Title
            </Label>
            <Input
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              disabled={!isAdmin}
              className="rounded-xl min-h-[44px]"
              placeholder="e.g. Print Production Specialist"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Department
            </Label>
            <Input
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              disabled={!isAdmin}
              className="rounded-xl min-h-[44px]"
              placeholder="e.g. Production / Sales / Design"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Start Date
            </Label>
            <DatePickerButton value={startDate} onChange={setStartDate} disabled={!isAdmin} />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
              <Mail className="h-3.5 w-3.5" /> Email
            </Label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={!isAdmin}
              className="rounded-xl min-h-[44px]"
              placeholder="employee@company.com"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
              <Phone className="h-3.5 w-3.5" /> Phone
            </Label>
            <Input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={!isAdmin}
              className="rounded-xl min-h-[44px]"
              placeholder="+44 7..."
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
              <ShieldAlert className="h-3.5 w-3.5" /> Emergency Contact
            </Label>
            <Input
              value={emergencyContact}
              onChange={(e) => setEmergencyContact(e.target.value)}
              disabled={!isAdmin}
              className="rounded-xl min-h-[44px]"
              placeholder="Name & Phone"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3 space-y-1.5">
            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" /> Home Address
            </Label>
            <Input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              disabled={!isAdmin}
              className="rounded-xl min-h-[44px]"
              placeholder="Full residential address"
            />
          </div>
        </CardContent>
      </Card>

      {/* HR Year & Leave Entitlement + Passport & Work Permit Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-bold">HR Year &amp; Leave Allowance</CardTitle>
            <CardDescription className="text-xs">
              Configure the active HR holiday year and annual leave entitlement for this employee.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                HR Year Label
              </Label>
              <Input
                value={hrYearLabel}
                onChange={(e) => setHrYearLabel(e.target.value)}
                disabled={!isAdmin}
                className="rounded-xl min-h-[44px]"
                placeholder="e.g. 2026-2027"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Leave Allowance (Days)
              </Label>
              <Input
                type="number"
                step="0.5"
                min="0"
                value={annualLeaveAllowance}
                onChange={(e) => setAnnualLeaveAllowance(e.target.value)}
                disabled={!isAdmin}
                className="rounded-xl min-h-[44px] font-bold"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                HR Year Start
              </Label>
              <DatePickerButton value={hrYearStart} onChange={setHrYearStart} disabled={!isAdmin} />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                HR Year End
              </Label>
              <DatePickerButton value={hrYearEnd} onChange={setHrYearEnd} disabled={!isAdmin} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-indigo-600" />
              <span>Passport &amp; Work Permit Details</span>
            </CardTitle>
            <CardDescription className="text-xs">
              Track document numbers and expiry dates (upload scans inside HR Documents tab).
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Passport Number
              </Label>
              <Input
                value={passportNumber}
                onChange={(e) => setPassportNumber(e.target.value)}
                disabled={!isAdmin}
                className="rounded-xl min-h-[44px]"
                placeholder="Passport #"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Passport Expiry
              </Label>
              <DatePickerButton
                value={passportExpiry}
                onChange={setPassportExpiry}
                disabled={!isAdmin}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Work Permit / Visa Ref
              </Label>
              <Input
                value={workPermitNumber}
                onChange={(e) => setWorkPermitNumber(e.target.value)}
                disabled={!isAdmin}
                className="rounded-xl min-h-[44px]"
                placeholder="BRP / Share Code / Visa #"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Work Permit Expiry
              </Label>
              <DatePickerButton
                value={workPermitExpiry}
                onChange={setWorkPermitExpiry}
                disabled={!isAdmin}
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* HR Notes */}
      <Card>
        <CardContent className="p-4 sm:p-6 space-y-3">
          <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            HR Notes
          </Label>
          <Textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            disabled={!isAdmin}
            placeholder="Internal HR notes, probation status, training notes..."
            className="rounded-xl"
          />

          {isAdmin && (
            <div className="pt-2 flex justify-end">
              <Button
                type="submit"
                disabled={isSaving}
                className="w-full sm:w-auto min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-6"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving...
                  </>
                ) : (
                  <>
                    <Save className="mr-2 h-4 w-4" /> Save Employee Info
                  </>
                )}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </form>
  );
}

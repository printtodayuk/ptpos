'use server';

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { db } from '@/lib/firebase';
import { deleteS3Object } from '@/lib/s3-client';
import {
  EmployeeDocumentSchema,
  EmployeeProfileSchema,
  LeaveRequestSchema,
  type EmployeeDocument,
  type EmployeeProfile,
  type LeaveRequest,
  type LeaveStatus,
} from '@/lib/types';

function toIsoOrNull(val: any): string | null {
  if (!val) return null;
  if (typeof val?.toDate === 'function') return val.toDate().toISOString();
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string') return val;
  return null;
}

function toTimestampOrNull(val: Date | string | null | undefined) {
  if (!val) return null;
  const d = val instanceof Date ? val : new Date(val);
  if (isNaN(d.getTime())) return null;
  return Timestamp.fromDate(d);
}

function buildDefaultProfile(operatorId: string): EmployeeProfile {
  const now = new Date();
  const year = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const hrStart = new Date(year, 3, 1); // April 1
  const hrEnd = new Date(year + 1, 2, 31); // March 31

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
    hrYearStart: hrStart.toISOString(),
    hrYearEnd: hrEnd.toISOString(),
    annualLeaveAllowance: 28,
    passportNumber: '',
    passportExpiry: null,
    workPermitNumber: '',
    workPermitExpiry: null,
    employmentStatus: 'Active',
    notes: '',
  };
}

function mapDocToProfile(id: string, data: Record<string, any>): EmployeeProfile {
  const defaults = buildDefaultProfile(data.operatorId || id);
  return {
    ...defaults,
    ...data,
    id,
    operatorId: data.operatorId || id,
    fullName: data.fullName || data.operatorId || id,
    annualLeaveAllowance:
      typeof data.annualLeaveAllowance === 'number'
        ? data.annualLeaveAllowance
        : Number(data.annualLeaveAllowance) || 28,
    startDate: toIsoOrNull(data.startDate),
    hrYearStart: toIsoOrNull(data.hrYearStart) || defaults.hrYearStart,
    hrYearEnd: toIsoOrNull(data.hrYearEnd) || defaults.hrYearEnd,
    passportExpiry: toIsoOrNull(data.passportExpiry),
    workPermitExpiry: toIsoOrNull(data.workPermitExpiry),
    createdAt: toIsoOrNull(data.createdAt),
    updatedAt: toIsoOrNull(data.updatedAt),
  };
}

export async function getAllEmployeeProfiles(): Promise<EmployeeProfile[]> {
  try {
    const snap = await getDocs(collection(db, 'employees'));
    return snap.docs.map((d) => mapDocToProfile(d.id, d.data()));
  } catch (error) {
    console.error('Error fetching employee profiles:', error);
    return [];
  }
}

export async function getEmployeeProfile(operatorId: string): Promise<EmployeeProfile> {
  try {
    const snap = await getDoc(doc(db, 'employees', operatorId));
    if (snap.exists()) {
      return mapDocToProfile(snap.id, snap.data());
    }
    return buildDefaultProfile(operatorId);
  } catch (error) {
    console.error('Error fetching employee profile:', error);
    return buildDefaultProfile(operatorId);
  }
}

const SaveEmployeeProfileSchema = EmployeeProfileSchema.omit({
  createdAt: true,
  updatedAt: true,
});

export async function saveEmployeeProfile(
  data: z.input<typeof SaveEmployeeProfileSchema>
): Promise<{ success: boolean; message: string; profile?: EmployeeProfile }> {
  const validated = SaveEmployeeProfileSchema.safeParse(data);
  if (!validated.success) {
    const firstErr = Object.values(validated.error.flatten().fieldErrors).flat()[0];
    return { success: false, message: firstErr || 'Validation failed.' };
  }

  try {
    const {
      id,
      operatorId,
      startDate,
      hrYearStart,
      hrYearEnd,
      passportExpiry,
      workPermitExpiry,
      ...rest
    } = validated.data;

    const docId = operatorId;
    const ref = doc(db, 'employees', docId);
    const existing = await getDoc(ref);

    const payload: Record<string, any> = {
      ...rest,
      operatorId,
      startDate: toTimestampOrNull(startDate),
      hrYearStart: toTimestampOrNull(hrYearStart),
      hrYearEnd: toTimestampOrNull(hrYearEnd),
      passportExpiry: toTimestampOrNull(passportExpiry),
      workPermitExpiry: toTimestampOrNull(workPermitExpiry),
      updatedAt: serverTimestamp(),
    };

    if (!existing.exists()) {
      payload.createdAt = serverTimestamp();
    }

    await setDoc(ref, payload, { merge: true });
    revalidatePath('/employees');

    const saved = await getDoc(ref);
    return {
      success: true,
      message: `Employee profile for ${rest.fullName} saved successfully.`,
      profile: saved.exists() ? mapDocToProfile(saved.id, saved.data()) : undefined,
    };
  } catch (error) {
    console.error('Error saving employee profile:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Failed to save employee profile.',
    };
  }
}

// ==========================================
// Leave Requests
// ==========================================

function mapDocToLeave(id: string, data: Record<string, any>): LeaveRequest {
  return {
    id,
    operatorId: data.operatorId || '',
    employeeName: data.employeeName || data.operatorId || '',
    hrYearLabel: data.hrYearLabel || '',
    leaveType: data.leaveType || 'Annual Leave',
    startDate: toIsoOrNull(data.startDate) || new Date().toISOString(),
    endDate: toIsoOrNull(data.endDate) || new Date().toISOString(),
    days: Number(data.days) || 1,
    reason: data.reason || '',
    status: data.status || 'Pending',
    reviewedBy: data.reviewedBy || null,
    reviewedAt: toIsoOrNull(data.reviewedAt),
    adminNote: data.adminNote || null,
    createdAt: toIsoOrNull(data.createdAt),
    updatedAt: toIsoOrNull(data.updatedAt),
  };
}

export async function getLeaveRequests(operatorId?: string): Promise<LeaveRequest[]> {
  try {
    const col = collection(db, 'leaveRequests');
    const q = operatorId
      ? query(col, where('operatorId', '==', operatorId))
      : query(col, orderBy('createdAt', 'desc'));

    const snap = await getDocs(q);
    const items = snap.docs.map((d) => mapDocToLeave(d.id, d.data()));
    items.sort(
      (a, b) =>
        new Date(b.createdAt || b.startDate).getTime() -
        new Date(a.createdAt || a.startDate).getTime()
    );
    return items;
  } catch (error) {
    console.error('Error fetching leave requests:', error);
    return [];
  }
}

const SubmitLeaveSchema = LeaveRequestSchema.omit({
  id: true,
  status: true,
  reviewedBy: true,
  reviewedAt: true,
  adminNote: true,
  createdAt: true,
  updatedAt: true,
});

export async function submitLeaveRequest(
  data: z.input<typeof SubmitLeaveSchema>
): Promise<{ success: boolean; message: string }> {
  const validated = SubmitLeaveSchema.safeParse(data);
  if (!validated.success) {
    const firstErr = Object.values(validated.error.flatten().fieldErrors).flat()[0];
    return { success: false, message: firstErr || 'Validation failed.' };
  }

  try {
    const { startDate, endDate, ...rest } = validated.data;
    await addDoc(collection(db, 'leaveRequests'), {
      ...rest,
      startDate: toTimestampOrNull(startDate) || Timestamp.now(),
      endDate: toTimestampOrNull(endDate) || Timestamp.now(),
      status: 'Pending',
      reviewedBy: null,
      reviewedAt: null,
      adminNote: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    revalidatePath('/employees');
    return { success: true, message: 'Leave application submitted for approval.' };
  } catch (error) {
    console.error('Error submitting leave request:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Failed to submit leave request.',
    };
  }
}

export async function reviewLeaveRequest(
  id: string,
  status: LeaveStatus,
  reviewedBy: string,
  adminNote?: string
): Promise<{ success: boolean; message: string }> {
  if (!id) {
    return { success: false, message: 'Leave request ID is required.' };
  }

  try {
    await updateDoc(doc(db, 'leaveRequests', id), {
      status,
      reviewedBy,
      reviewedAt: serverTimestamp(),
      adminNote: adminNote?.trim() || null,
      updatedAt: serverTimestamp(),
    });
    revalidatePath('/employees');
    return { success: true, message: `Leave request marked as ${status}.` };
  } catch (error) {
    console.error('Error reviewing leave request:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Failed to update leave request.',
    };
  }
}

// ==========================================
// Employee HR Documents (Starter Checklist, Passport, Work Permit, etc.)
// ==========================================

function mapDocToHrDocument(id: string, data: Record<string, any>): EmployeeDocument {
  return {
    id,
    operatorId: data.operatorId || '',
    docType: data.docType || 'other',
    title: data.title || data.fileName || 'Document',
    expiryDate: toIsoOrNull(data.expiryDate),
    fileUrl: data.fileUrl || '',
    fileKey: data.fileKey || '',
    fileName: data.fileName || '',
    fileType: data.fileType || null,
    uploadedBy: data.uploadedBy || 'System',
    notes: data.notes || null,
    createdAt: toIsoOrNull(data.createdAt),
  };
}

export async function getEmployeeDocuments(operatorId?: string): Promise<EmployeeDocument[]> {
  try {
    const col = collection(db, 'employeeDocuments');
    const q = operatorId ? query(col, where('operatorId', '==', operatorId)) : query(col);
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => mapDocToHrDocument(d.id, d.data()));
    list.sort(
      (a, b) =>
        new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
    return list;
  } catch (error) {
    console.error('Error fetching employee documents:', error);
    return [];
  }
}

const SaveEmployeeDocumentSchema = EmployeeDocumentSchema.omit({
  id: true,
  createdAt: true,
});

export async function saveEmployeeDocument(
  data: z.input<typeof SaveEmployeeDocumentSchema>
): Promise<{ success: boolean; message: string }> {
  const validated = SaveEmployeeDocumentSchema.safeParse(data);
  if (!validated.success) {
    const firstErr = Object.values(validated.error.flatten().fieldErrors).flat()[0];
    return { success: false, message: firstErr || 'Validation failed.' };
  }

  try {
    const { expiryDate, ...rest } = validated.data;
    await addDoc(collection(db, 'employeeDocuments'), {
      ...rest,
      expiryDate: toTimestampOrNull(expiryDate),
      createdAt: serverTimestamp(),
    });

    revalidatePath('/employees');
    return { success: true, message: 'HR document uploaded and linked.' };
  } catch (error) {
    console.error('Error saving employee document:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Failed to save document.',
    };
  }
}

export async function deleteEmployeeDocument(
  id: string
): Promise<{ success: boolean; message: string }> {
  if (!id) {
    return { success: false, message: 'Document ID is required.' };
  }

  try {
    const ref = doc(db, 'employeeDocuments', id);
    const snap = await getDoc(ref);
    const fileKey = snap.exists() ? snap.data().fileKey : null;

    await deleteDoc(ref);
    if (fileKey) {
      await deleteS3Object(fileKey);
    }

    revalidatePath('/employees');
    return { success: true, message: 'HR document deleted.' };
  } catch (error) {
    console.error('Error deleting employee document:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Failed to delete document.',
    };
  }
}

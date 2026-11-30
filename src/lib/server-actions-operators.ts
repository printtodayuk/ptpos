'use server';

import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
} from 'firebase/firestore';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/firebase';

export type OperatorRecord = {
  id: string;
  pin: string;
  isAdmin?: boolean;
};

const DEFAULT_OPERATOR_DATA: OperatorRecord[] = [
  { id: 'PTMGH', pin: '7044', isAdmin: false },
  { id: 'PTM', pin: '1414', isAdmin: false },
  { id: 'PTRK', pin: '1593', isAdmin: false },
  { id: 'PTASAD', pin: '2563', isAdmin: false },
  { id: 'PTASH', pin: '6969', isAdmin: false },
  { id: 'PTITAdmin', pin: '5206', isAdmin: true },
];

export async function getOperators(): Promise<OperatorRecord[]> {
  try {
    const colRef = collection(db, 'operators');
    const snapshot = await getDocs(colRef);

    if (snapshot.empty) {
      for (const op of DEFAULT_OPERATOR_DATA) {
        await setDoc(doc(db, 'operators', op.id), {
          pin: op.pin,
          isAdmin: Boolean(op.isAdmin),
        });
      }
      return DEFAULT_OPERATOR_DATA;
    }

    return snapshot.docs.map((d) => ({
      id: d.id,
      pin: d.data().pin || '',
      isAdmin: d.id === 'PTITAdmin' ? true : Boolean(d.data().isAdmin),
    }));
  } catch (error) {
    console.error('Error fetching operators:', error);
    return DEFAULT_OPERATOR_DATA;
  }
}

export async function isValidOperator(name: string): Promise<boolean> {
  try {
    const docSnap = await getDoc(doc(db, 'operators', name));
    return docSnap.exists();
  } catch (error) {
    console.error('Error checking operator existence:', error);
    return DEFAULT_OPERATOR_DATA.some((op) => op.id === name);
  }
}

export async function saveOperator(id: string, pin: string, isAdmin?: boolean) {
  try {
    if (!id || id.trim().length === 0) {
      return { success: false, message: 'Operator ID is required.' };
    }
    if (!pin || pin.trim().length < 4) {
      return { success: false, message: 'PIN code must be at least 4 digits.' };
    }

    const formattedId = id.trim().toUpperCase();
    const existingSnap = await getDoc(doc(db, 'operators', formattedId));
    const existingAdmin = existingSnap.exists() ? Boolean(existingSnap.data().isAdmin) : false;
    const resolvedAdmin =
      formattedId === 'PTITADMIN' || formattedId === 'PTITAdmin'
        ? true
        : typeof isAdmin === 'boolean'
          ? isAdmin
          : existingAdmin;

    const finalId = formattedId === 'PTITADMIN' ? 'PTITAdmin' : formattedId;

    await setDoc(
      doc(db, 'operators', finalId),
      { pin: pin.trim(), isAdmin: resolvedAdmin },
      { merge: true }
    );

    revalidatePath('/admin');
    revalidatePath('/employees');
    revalidatePath('/dashboard');
    return { success: true, message: `Operator '${finalId}' saved successfully.` };
  } catch (error) {
    console.error('Error saving operator:', error);
    return { success: false, message: 'Failed to save operator.' };
  }
}

export async function setOperatorAdminAccess(id: string, isAdmin: boolean) {
  try {
    if (!id) {
      return { success: false, message: 'Operator ID is required.' };
    }
    if (id === 'PTITAdmin' && !isAdmin) {
      return { success: false, message: 'Cannot revoke admin access from Master Admin (PTITAdmin).' };
    }

    await setDoc(doc(db, 'operators', id), { isAdmin }, { merge: true });
    revalidatePath('/admin');
    revalidatePath('/employees');
    return {
      success: true,
      message: `${id} ${isAdmin ? 'granted' : 'revoked'} Admin Access.`,
    };
  } catch (error) {
    console.error('Error updating operator admin access:', error);
    return { success: false, message: 'Failed to update admin access.' };
  }
}

export async function renameOperator(oldId: string, newIdRaw: string) {
  try {
    if (!oldId || !newIdRaw || !newIdRaw.trim()) {
      return { success: false, message: 'New operator name/ID is required.' };
    }
    if (oldId === 'PTITAdmin') {
      return { success: false, message: 'Cannot rename Master Admin (PTITAdmin).' };
    }

    const newId = newIdRaw.trim().toUpperCase();
    if (newId === oldId) {
      return { success: false, message: 'New operator name is identical to the current name.' };
    }
    if (newId === 'PTITADMIN') {
      return { success: false, message: 'This operator name is reserved.' };
    }

    const oldRef = doc(db, 'operators', oldId);
    const oldSnap = await getDoc(oldRef);
    if (!oldSnap.exists()) {
      return { success: false, message: `Operator '${oldId}' not found.` };
    }

    const targetRef = doc(db, 'operators', newId);
    const targetSnap = await getDoc(targetRef);
    if (targetSnap.exists()) {
      return { success: false, message: `Operator '${newId}' already exists.` };
    }

    const oldData = oldSnap.data();
    await setDoc(targetRef, {
      pin: oldData.pin || '0000',
      isAdmin: Boolean(oldData.isAdmin),
    });

    // Migrate Employee Profile doc if exists
    const oldEmpRef = doc(db, 'employees', oldId);
    const oldEmpSnap = await getDoc(oldEmpRef);
    if (oldEmpSnap.exists()) {
      const empData = oldEmpSnap.data();
      await setDoc(doc(db, 'employees', newId), {
        ...empData,
        operatorId: newId,
      });
      await deleteDoc(oldEmpRef);
    }

    // Migrate linked Time Records, Leave Requests, and Employee Documents
    const collectionsToMigrate: { name: string; field: string }[] = [
      { name: 'timeRecords', field: 'operator' },
      { name: 'leaveRequests', field: 'operatorId' },
      { name: 'employeeDocuments', field: 'operatorId' },
    ];

    for (const col of collectionsToMigrate) {
      try {
        const snap = await getDocs(
          query(collection(db, col.name), where(col.field, '==', oldId))
        );
        await Promise.all(
          snap.docs.map((d) => updateDoc(d.ref, { [col.field]: newId }))
        );
      } catch (migErr) {
        console.error(`Error migrating ${col.name} for renamed operator:`, migErr);
      }
    }

    await deleteDoc(oldRef);

    revalidatePath('/admin');
    revalidatePath('/employees');
    revalidatePath('/dashboard');
    return {
      success: true,
      message: `Operator '${oldId}' renamed to '${newId}'.`,
      newId,
    };
  } catch (error) {
    console.error('Error renaming operator:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Failed to rename operator.',
    };
  }
}

export async function deleteOperator(id: string) {
  try {
    if (id === 'PTITAdmin') {
      return { success: false, message: 'Cannot delete the master admin user (PTITAdmin).' };
    }

    await deleteDoc(doc(db, 'operators', id));

    revalidatePath('/admin');
    revalidatePath('/employees');
    revalidatePath('/dashboard');
    return { success: true, message: `Operator '${id}' deleted successfully.` };
  } catch (error) {
    console.error('Error deleting operator:', error);
    return { success: false, message: 'Failed to delete operator.' };
  }
}

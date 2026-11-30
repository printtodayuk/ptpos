'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function AttendanceReportRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/employees?tab=time');
  }, [router]);
  return null;
}

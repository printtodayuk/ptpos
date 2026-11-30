'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function JsReportRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/job-sheet?tab=report');
  }, [router]);
  return null;
}

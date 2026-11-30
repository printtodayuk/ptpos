'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function QuotationReportRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/quotation?tab=report');
  }, [router]);
  return null;
}

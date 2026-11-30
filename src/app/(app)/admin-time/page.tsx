'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function AdminTimeRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/admin?tab=admin-time');
  }, [router]);
  return null;
}

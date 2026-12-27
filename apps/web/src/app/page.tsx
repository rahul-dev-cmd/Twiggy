'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { getStoredToken } from '@/lib/auth';

export default function HomePage() {
  const router = useRouter();

  useEffect(() => {
    router.replace(getStoredToken() ? '/chat' : '/login');
  }, [router]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#FFF8F4] text-sm font-bold text-[#777181]">
      Loading Twiggy…
    </main>
  );
}

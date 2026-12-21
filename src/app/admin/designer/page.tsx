import { Suspense } from 'react';
import type { Metadata } from 'next';
import { AdminHeader } from '@/components/admin/admin-shell';
import { AdminSpotProvider } from '@/components/admin/admin-spot-context';
import DesignApp from '@/components/design/design-app';

export const metadata: Metadata = {
  title: 'контент · yomoyo',
};

export default function designer_page() {
  return (
    <AdminSpotProvider>
      <div className="flex h-[calc(100dvh-var(--safe-top)-var(--safe-bottom))] flex-col overflow-hidden bg-page">
        <AdminHeader wide />
        <Suspense fallback={<div className="min-h-0 flex-1 bg-[#eceae8]" />}>
          <DesignApp />
        </Suspense>
      </div>
    </AdminSpotProvider>
  );
}

'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import DesignEditor from '@/components/design/design-editor';
import DesignHome from '@/components/design/design-home';
import { FONTS_HREF } from '@/lib/design/model';

export default function DesignApp() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const doc = params.get('doc');

  return (
    <>
      <link rel="stylesheet" href={FONTS_HREF} precedence="default" />
      {doc ? null : (
        <nav className="flex shrink-0 gap-1 border-b border-black/10 bg-white px-3 py-2 text-sm">
          <span className="bg-[#20181b] px-3 py-1.5 text-white">макеты</span>
          <a href="/admin/designer/index.html" className="bg-neutral-100 px-3 py-1.5 text-neutral-600">
            брендбук
          </a>
        </nav>
      )}
      {doc ? (
        <DesignEditor key={doc} id={doc} on_back={() => router.push(pathname)} />
      ) : (
        <DesignHome on_open={(id) => router.push(`${pathname}?doc=${encodeURIComponent(id)}`)} />
      )}
    </>
  );
}

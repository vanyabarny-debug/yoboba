'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import ContentBoard from '@/components/content/content-board';
import ContentIdeas, { ideas_tab, useIdeasNudge } from '@/components/content/content-ideas';
import ContentPool from '@/components/content/content-pool';
import ContentStats from '@/components/content/content-stats';
import DesignEditor from '@/components/design/design-editor';
import DesignHome from '@/components/design/design-home';
import StudioEditor from '@/components/studio/studio-editor';
import { EXTRA_FONTS_HREF, FONTS_HREF } from '@/lib/design/model';

export default function DesignApp() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const doc = params.get('doc');
  const view = params.get('view');
  const layouts = view === 'layouts';
  const menu = view === 'menu';
  const stats = view === 'stats';
  const brandbook = view === 'brandbook';
  const ideas = view === 'ideas';
  const pool = view === 'pool';
  const nudge = useIdeasNudge(ideas && !doc);

  const tab = (active: boolean) =>
    `shrink-0 rounded-full px-3 py-1.5 transition-colors ${
      active ? 'bg-neutral-900 text-white' : 'text-neutral-500 hover:text-neutral-800'
    }`;

  return (
    <>
      <link rel="stylesheet" href={FONTS_HREF} precedence="default" />
      <link rel="stylesheet" href={EXTRA_FONTS_HREF} precedence="default" />
      {doc ? null : (
        <nav className="flex shrink-0 gap-1 overflow-x-auto px-4 py-2 text-sm [scrollbar-width:none]">
          <Link href={pathname} className={tab(!layouts && !menu && !stats && !brandbook && !ideas && !pool)}>
            план
          </Link>
          <Link href={`${pathname}?view=ideas`} className={ideas_tab(ideas, nudge)}>
            идеи
          </Link>
          <Link href={`${pathname}?view=pool`} className={tab(pool)}>
            гора
          </Link>
          <Link href={`${pathname}?view=layouts`} className={tab(layouts)}>
            макеты
          </Link>
          <Link href={`${pathname}?view=menu`} className={tab(menu)}>
            меню
          </Link>
          <Link href={`${pathname}?view=brandbook`} className={tab(brandbook)}>
            брендбук
          </Link>
          <Link href={`${pathname}?view=stats`} className={tab(stats)}>
            аналитика
          </Link>
        </nav>
      )}
      {doc ? (
        <DesignEditor key={doc} id={doc} on_back={() => router.push(`${pathname}?view=layouts`)} />
      ) : layouts ? (
        <DesignHome on_open={(id) => router.push(`${pathname}?doc=${encodeURIComponent(id)}`)} />
      ) : menu ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          <StudioEditor embedded />
        </div>
      ) : brandbook ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          <iframe
            src="/admin/designer/index.html"
            title="брендбук"
            className="h-full w-full border-0 bg-white"
            onLoad={(e) => {
              // в собранном брендбуке зашита своя шапка «← в админку» — внутри вкладки она лишняя
              const doc = e.currentTarget.contentDocument;
              if (!doc || doc.getElementById('yo-embed')) return;
              const style = doc.createElement('style');
              style.id = 'yo-embed';
              style.textContent = 'a[href="/admin"]{display:none!important}#root>div{padding-top:0!important}';
              doc.head.appendChild(style);
            }}
          />
        </div>
      ) : ideas ? (
        <div className="flex min-h-0 flex-1 flex-col px-[var(--page-gutter,1rem)] pb-2">
          <ContentIdeas />
        </div>
      ) : pool ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-[var(--page-gutter,1rem)]">
          <ContentPool />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-[var(--page-gutter,1rem)]">
          {stats ? <ContentStats /> : <ContentBoard />}
        </div>
      )}
    </>
  );
}

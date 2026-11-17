'use client';

import { useEffect, useState } from 'react';
import PersonnelTasksPanel from '@/components/admin/personnel-tasks-panel';
import InternsManage from '@/components/admin/interns-manage';
import SellersManage from '@/components/admin/sellers-manage';
import { intern_matches_spot, intern_notice_count, intern_seen_event_name, load_intern_seen, type intern } from '@/lib/study/interns';
import { get_spots } from '@/lib/spot-store';
import type { store_spot } from '@/lib/types';
import { spot_display } from '@/lib/spot-store';

/** стажёры / сотрудники / задачи — тот же дизайн, что был на отдельной странице */
export default function PersonnelPanel({ spot }: { spot?: store_spot } = {}) {
  const [tab, set_tab] = useState<'interns' | 'staff' | 'tasks'>(spot ? 'interns' : 'interns');
  const [intern_notices, set_intern_notices] = useState(0);

  useEffect(() => {
    let alive = true;
    async function refresh_notices() {
      const res = await fetch('/api/admin/interns');
      const data = (await res.json()) as { interns?: intern[] };
      if (!alive || !res.ok) return;
      const all_spots = get_spots();
      const rows = spot ? (data.interns ?? []).filter((row) => intern_matches_spot(row, spot, all_spots)) : data.interns ?? [];
      set_intern_notices(intern_notice_count(rows, load_intern_seen()));
    }
    void refresh_notices().catch(() => {
      if (alive) set_intern_notices(0);
    });
    function on_seen() {
      void refresh_notices().catch(() => {
        if (alive) set_intern_notices(0);
      });
    }
    window.addEventListener(intern_seen_event_name, on_seen);
    window.addEventListener('storage', on_seen);
    return () => {
      alive = false;
      window.removeEventListener(intern_seen_event_name, on_seen);
      window.removeEventListener('storage', on_seen);
    };
  }, [spot]);

  return (
    <div>
      {spot ? <p className="mb-3 text-sm text-neutral-500">персонал точки · {spot_display(spot)}</p> : null}
      <div className="mb-4 flex w-fit gap-1 rounded-xl border border-surface bg-white p-1">
        <button
          type="button"
          onClick={() => set_tab('interns')}
          className={`inline-flex items-center rounded-lg px-3 py-1.5 text-sm font-medium ${
            tab === 'interns' ? 'bg-neutral-900 text-white' : 'text-neutral-500'
          }`}
        >
          стажёры
          {intern_notices > 0 ? (
            <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-accent px-1.5 py-0.5 text-[11px] font-semibold text-white">
              {intern_notices}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          onClick={() => set_tab('staff')}
          className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
            tab === 'staff' ? 'bg-neutral-900 text-white' : 'text-neutral-500'
          }`}
        >
          сотрудники
        </button>
        {!spot ? (
          <button
            type="button"
            onClick={() => set_tab('tasks')}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
              tab === 'tasks' ? 'bg-neutral-900 text-white' : 'text-neutral-500'
            }`}
          >
            задачи
          </button>
        ) : null}
      </div>
      {tab === 'interns' ? (
        <InternsManage spot={spot} />
      ) : tab === 'staff' ? (
        <SellersManage bare spot={spot} />
      ) : (
        <PersonnelTasksPanel />
      )}
    </div>
  );
}

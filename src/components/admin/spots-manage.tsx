'use client';

import { createElement, useEffect, useState } from 'react';
import type { store_spot } from '@/lib/types';
import AdminShell from '@/components/admin/admin-shell';
import PersonnelPanel from '@/components/admin/personnel-panel';
import SpotEditSheet from '@/components/admin/spot-edit-sheet';
import { intern_matches_spot, intern_notice_count, intern_seen_event_name, load_intern_seen, type intern } from '@/lib/study/interns';
import { spot_display } from '@/lib/spot-store';
import {
  delete_spot,
  get_spots,
  new_spot_id,
  subscribe_spot_store,
  upsert_spot,
} from '@/lib/spot-store';

export default function SpotsManage() {
  const [spots, set_spots] = useState<store_spot[]>([]);
  const [editing, set_editing] = useState<store_spot | null>(null);
  const [personnel_open, set_personnel_open] = useState<Record<string, boolean>>({});
  const [intern_rows, set_intern_rows] = useState<intern[]>([]);

  useEffect(() => {
    function reload() {
      set_spots(get_spots());
    }
    reload();
    return subscribe_spot_store(reload);
  }, []);

  useEffect(() => {
    let alive = true;
    async function refresh_notices() {
      const res = await fetch('/api/admin/interns');
      const data = (await res.json()) as { interns?: intern[] };
      if (!alive || !res.ok) return;
      const rows = data.interns ?? [];
      set_intern_rows(rows);
      intern_notice_count(rows, load_intern_seen());
    }
    void refresh_notices().catch(() => {
      if (alive) set_intern_rows([]);
    });
    function on_seen() {
      void refresh_notices().catch(() => {
        if (alive) set_intern_rows([]);
      });
    }
    window.addEventListener(intern_seen_event_name, on_seen);
    window.addEventListener('storage', on_seen);
    return () => {
      alive = false;
      window.removeEventListener(intern_seen_event_name, on_seen);
      window.removeEventListener('storage', on_seen);
    };
  }, []);

  function open_create() {
    set_editing({
      id: new_spot_id(),
      city: 'кимры',
      address: '',
      label: '',
      is_active: true,
    });
  }

  return (
    <AdminShell>
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-neutral-900">точки выдачи</h2>
          <p className="text-sm text-neutral-500">адреса и рейтинг Яндекса для каждой точки</p>
        </div>

        <button
          type="button"
          onClick={open_create}
          className="rounded-pill bg-accent text-accent-foreground px-5 py-2.5 text-sm font-medium"
        >
          + добавить точку
        </button>

        <div className="grid gap-3">
          {spots.map((spot) => (
            <div
              key={spot.id}
              className={`rounded-card bg-page border border-surface p-4 flex items-start justify-between gap-4 ${
                !spot.is_active ? 'opacity-50' : ''
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="font-semibold text-neutral-900">{spot.address}</p>
                    <p className="text-sm text-neutral-500 mt-1 capitalize">
                      {spot.city}
                      {spot.label ? ` · ${spot.label}` : ''}
                      {spot.yandex_org_id ? ' · рейтинг яндекса' : ''}
                      {spot.hours ? ` · ${spot.hours.open}–${spot.hours.close}` : ''}
                      {!spot.is_active ? ' · неактивна' : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => set_editing(spot)}
                    className="text-sm text-accent font-medium shrink-0"
                  >
                    править
                  </button>
                </div>
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={() => set_personnel_open((prev) => ({ ...prev, [spot.id]: !prev[spot.id] }))}
                    aria-expanded={Boolean(personnel_open[spot.id])}
                    className="flex w-full items-center justify-between gap-3 rounded-2xl border border-neutral-200/80 bg-white px-4 py-3.5 text-left shadow-sm transition-colors hover:bg-neutral-50"
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-neutral-900">
                        персонал точки
                        {intern_notice_count(
                          intern_rows.filter((row) => intern_matches_spot(row, spot, spots)),
                          load_intern_seen()
                        ) > 0 ? (
                          <span className="ml-2 inline-flex min-w-5 items-center justify-center rounded-full bg-accent px-1.5 py-0.5 text-[11px] font-semibold text-white">
                            {
                              intern_notice_count(
                                intern_rows.filter((row) => intern_matches_spot(row, spot, spots)),
                                load_intern_seen()
                              )
                            }
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 block text-xs text-neutral-500">{spot_display(spot)}</span>
                    </span>
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      aria-hidden
                      className={`shrink-0 text-neutral-400 transition-transform ${
                        personnel_open[spot.id] ? 'rotate-180' : ''
                      }`}
                    >
                      <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                  {personnel_open[spot.id] ? (
                    <div className="mt-3 rounded-2xl border border-neutral-200/80 bg-white p-4">
                      <PersonnelPanel spot={spot} />
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {editing &&
        createElement(SpotEditSheet, {
          spot: editing,
          on_close: () => set_editing(null),
          on_save: upsert_spot,
          on_delete: delete_spot,
        })}
    </AdminShell>
  );
}

'use client';

import { useEffect, useState } from 'react';
import OnlineCounter from '@/components/admin/online-counter';
import LiveCarts from '@/components/admin/live-carts';
import ShiftsManage from '@/components/admin/shifts-manage';
import { useFinance, save_label } from '@/components/admin/finance/use-finance';
import { PeriodPicker, chip_active, chip_idle } from '@/components/admin/finance/ui';
import PlanSection from '@/components/admin/finance/plan-section';
import DashboardSection from '@/components/admin/finance/dashboard-section';
import MoneySection from '@/components/admin/finance/money-section';
import { useAdminSpot } from '@/components/admin/admin-spot-context';
import { useHydrated } from '@/lib/use-hydrated';
import SiteTrafficPanel from '@/components/admin/site-traffic-panel';

type stats = {
  orders_today: number;
  revenue_today: number;
  orders_week: number;
  revenue_week: number;
  avg_check_week: number;
  items_today: number;
};

type pane = 'dash' | 'plan' | 'site';

function pane_from_hash(): pane {
  if (typeof window === 'undefined') return 'dash';
  const tab = new URLSearchParams(window.location.search).get('tab');
  // смены и деньги — внутри дашборда
  if (tab === 'plan') return 'plan';
  if (tab === 'site') return 'site';
  return 'dash';
}

export default function BusinessDashboard() {
  const [pulse, set_pulse] = useState<stats | null>(null);
  const [pane, set_pane] = useState<pane>('dash');
  const { spot_id } = useAdminSpot();
  const finance = useFinance();

  const hydrated = useHydrated();
  const [pane_restored, set_pane_restored] = useState(false);
  if (hydrated && !pane_restored) {
    set_pane_restored(true);
    set_pane(pane_from_hash());
  }

  useEffect(() => {
    const q = spot_id ? `?spot_id=${encodeURIComponent(spot_id)}` : '';
    fetch(`/api/admin/stats${q}`, { credentials: 'same-origin' })
      .then((r) => r.json())
      .then((body: stats & { error?: string }) => {
        if (body.error) return;
        set_pulse(body);
      })
      .catch(() => {});
  }, [spot_id]);

  const section = finance.state
    ? {
        state: finance.state,
        set_state: finance.set_state,
        month: finance.month,
        set_month: finance.set_month,
        from: finance.from,
        to: finance.to,
        set_period: finance.set_period,
        menu: finance.menu,
        spot_id,
      }
    : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 overflow-x-auto rounded-pill border border-neutral-200/80 bg-white p-1 shadow-soft">
          {(
            [
              ['dash', 'дашборд'],
              ['plan', 'план'],
              ['site', 'сайт'],
            ] as [pane, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                set_pane(id);
                const url = new URL(window.location.href);
                if (id === 'dash') url.searchParams.delete('tab');
                else url.searchParams.set('tab', id);
                window.history.replaceState(null, '', `${url.pathname}${url.search}`);
              }}
              className={`shrink-0 ${pane === id ? chip_active : chip_idle}`}
            >
              {label}
            </button>
          ))}
        </div>
        {pane !== 'site' && finance.state ? (
          <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3">
            <span
              className={`hidden text-xs sm:inline ${
                finance.save_status === 'error' ? 'text-red-500' : finance.save_status === 'saved' ? 'text-emerald-600' : 'text-neutral-400'
              }`}
            >
              {save_label(finance.save_status)}
            </span>
            <PeriodPicker from={finance.from} to={finance.to} on_change={finance.set_period} />
          </div>
        ) : null}
      </div>

      {pane === 'site' ? (
        <SiteTrafficPanel />
      ) : finance.loading ? (
        <p className="text-sm text-neutral-500">загрузка…</p>
      ) : finance.error ? (
        <p className="text-sm text-red-500">{finance.error}</p>
      ) : (
        section && (
          <>
            {pane === 'dash' && (
              <div className="space-y-5">
                <DashboardSection {...section} pulse={pulse} />
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-4">
                    <OnlineCounter />
                  </div>
                  <div>
                    <LiveCarts />
                  </div>
                </div>
                <ShiftsManage embedded />
                <div className="space-y-3 border-t border-neutral-200/80 pt-5">
                  <div>
                    <h2 className="text-lg font-semibold text-neutral-900">деньги</h2>
                    <p className="text-sm text-neutral-500">прибыль, касса, расходы и операции</p>
                  </div>
                  <MoneySection {...section} />
                </div>
              </div>
            )}
            {pane === 'plan' && <PlanSection {...section} />}
          </>
        )
      )}
    </div>
  );
}

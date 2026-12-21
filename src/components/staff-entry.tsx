'use client';

import { useEffect, useState } from 'react';

type staff_info = { name: string; role_title: string; home: string };

/** сотрудник в своём аккаунте гостя — одна строка в рабочую yoSquad */
export default function StaffEntry() {
  const [staff, set_staff] = useState<staff_info | null>(null);
  const [busy, set_busy] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch('/api/staff/me', { credentials: 'same-origin', cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { staff?: staff_info | null } | null) => {
        if (alive && body?.staff) set_staff(body.staff);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  if (!staff) return null;

  async function enter() {
    if (busy) return;
    set_busy(true);
    try {
      const res = await fetch('/api/staff/me', { method: 'POST', credentials: 'same-origin' });
      const body = (await res.json().catch(() => null)) as { home?: string } | null;
      if (res.ok) window.location.href = body?.home || '/seller';
    } finally {
      set_busy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void enter()}
      disabled={busy}
      className="group flex w-full items-center justify-between gap-3 rounded-[20px] bg-neutral-900 px-5 py-4 text-left text-white transition-opacity disabled:opacity-60"
    >
      <span className="min-w-0">
        <span
          className="block text-lg font-bold tracking-tight"
          style={{ fontFamily: 'Fredoka, var(--font-sans), system-ui, sans-serif' }}
        >
          yoSquad
        </span>
        <span className="block text-sm text-white/60">{staff.role_title}</span>
      </span>
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden
        className="shrink-0 transition-transform group-hover:translate-x-0.5"
      >
        <path d="M9 5l7 7-7 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

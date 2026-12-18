'use client';

import { createElement } from 'react';
import SpotPicker from '@/components/spot-picker';
import type { user_location } from '@/lib/location';

type props = {
  open: boolean;
  on_close: () => void;
  on_confirm: (loc: user_location) => void;
};

export default function location_modal({ open, on_close, on_confirm }: props) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <button
        type="button"
        aria-label="закрыть"
        className="absolute inset-0 bg-black/40"
        onClick={on_close}
      />
      <div className="relative w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl p-6 shadow-soft max-h-[90vh] overflow-y-auto">
        <button
          type="button"
          aria-label="закрыть"
          onClick={on_close}
          className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-surface text-neutral-700 hover:bg-neutral-200/70 transition-colors"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        </button>
        <h2 className="text-lg font-bold mb-1 pr-10">точка выдачи</h2>
        <p className="text-sm text-neutral-500 mb-4">выберите адрес, где заберёте заказ</p>
        {createElement(SpotPicker, {
          on_confirm: (loc) => {
            on_confirm(loc);
            on_close();
          },
        })}
      </div>
    </div>
  );
}

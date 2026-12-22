'use client';

import { createElement, useRef, useState } from 'react';
import { admin_sheet } from '@/components/admin/admin-sheet';
import { ImageUploadButton } from '@/components/admin/image-file-picker';
import type { brand_settings } from '@/lib/brand-store';

type props = {
  open: boolean;
  brand: brand_settings;
  min_coffee_price: number;
  on_close: () => void;
  on_save: (next: brand_settings) => void;
};

export default function CoffeeBannerEditSheet({
  open,
  brand,
  min_coffee_price,
  on_close,
  on_save,
}: props) {
  const [bg, set_bg] = useState(brand.coffee_banner_bg ?? '');
  const [pos_x, set_pos_x] = useState(brand.coffee_banner_pos_x ?? 50);
  const [pos_y, set_pos_y] = useState(brand.coffee_banner_pos_y ?? 50);
  const [zoom, set_zoom] = useState(brand.coffee_banner_zoom ?? 1);

  const [synced_open, set_synced_open] = useState(false);
  if (open && !synced_open) {
    set_synced_open(true);
    set_bg(brand.coffee_banner_bg ?? '');
    set_pos_x(brand.coffee_banner_pos_x ?? 50);
    set_pos_y(brand.coffee_banner_pos_y ?? 50);
    set_zoom(brand.coffee_banner_zoom ?? 1);
  } else if (!open && synced_open) {
    set_synced_open(false);
  }

  const drag_ref = useRef<{ start_x: number; start_y: number; ox: number; oy: number } | null>(null);

  function handle_pointer_down(e: React.PointerEvent<HTMLDivElement>) {
    if (!bg) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag_ref.current = { start_x: e.clientX, start_y: e.clientY, ox: pos_x, oy: pos_y };
  }

  function handle_pointer_move(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag_ref.current;
    if (!d) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = ((e.clientX - d.start_x) / Math.max(1, rect.width)) * 100;
    const dy = ((e.clientY - d.start_y) / Math.max(1, rect.height)) * 100;
    set_pos_x(Math.max(0, Math.min(100, Math.round(d.ox - dx))));
    set_pos_y(Math.max(0, Math.min(100, Math.round(d.oy - dy))));
  }

  function handle_pointer_up() {
    drag_ref.current = null;
  }

  function handle_submit(e: React.FormEvent) {
    e.preventDefault();
    on_save({
      ...brand,
      coffee_banner_bg: bg.trim() || undefined,
      coffee_banner_pos_x: pos_x,
      coffee_banner_pos_y: pos_y,
      coffee_banner_zoom: zoom,
    });
    on_close();
  }

  return createElement(
    admin_sheet,
    { open, on_close, title: 'фон плашки «кофе от 220 ₽»' },
    <form onSubmit={handle_submit} className="space-y-4">
      <div
        onPointerDown={handle_pointer_down}
        onPointerMove={handle_pointer_move}
        onPointerUp={handle_pointer_up}
        onPointerCancel={handle_pointer_up}
        className={`relative flex w-full flex-col items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-r from-[#1c1310] via-[#32211a] to-[#1a110e] px-5 py-7 text-center text-white select-none touch-none ${
          bg ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
      >
        {bg && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={bg}
              alt=""
              draggable={false}
              style={{
                objectPosition: `${pos_x}% ${pos_y}%`,
                transform: `scale(${zoom})`,
                transformOrigin: `${pos_x}% ${pos_y}%`,
              }}
              className="pointer-events-none absolute inset-0 size-full object-cover"
            />
            <div className="pointer-events-none absolute inset-0 bg-black/45" />
          </>
        )}
        <span
          style={{ fontFamily: '"Montserrat Alternates", var(--font-inter), system-ui, sans-serif' }}
          className="relative z-10 block text-[28px] font-black leading-[1.05] tracking-[-0.02em]"
        >
          кофе от{' '}
          <span className="text-[#f5c77a] tabular-nums">{min_coffee_price} ₽</span>
        </span>
        <span className="relative z-10 mt-1.5 block text-[15px] font-bold leading-tight text-white/85">
          и не только
        </span>
      </div>

      {bg && (
        <p className="text-xs text-mute text-center">
          тяни картинку прямо в превью или подкрути ползунки ниже
        </p>
      )}

      <div className="flex gap-2">
        {createElement(ImageUploadButton, {
          on_pick: (url) => {
            set_bg(url);
            set_pos_x(50);
            set_pos_y(50);
            set_zoom(1);
          },
          label: bg ? 'заменить фото' : 'выбрать фото',
          className: 'flex-1',
        })}
        {bg && (
          <button
            type="button"
            onClick={() => set_bg('')}
            className="rounded-pill bg-surface px-4 py-2 text-sm font-medium text-ink"
          >
            убрать фон
          </button>
        )}
      </div>

      {bg && (
        <div className="space-y-3 rounded-2xl bg-surface/60 p-3.5 text-xs">
          <label className="block">
            <div className="mb-1 flex justify-between font-medium">
              <span>по горизонтали (X)</span>
              <span className="tabular-nums text-mute">{pos_x}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={pos_x}
              onChange={(e) => set_pos_x(Number(e.target.value))}
              className="w-full accent-accent"
            />
          </label>
          <label className="block">
            <div className="mb-1 flex justify-between font-medium">
              <span>по вертикали (Y)</span>
              <span className="tabular-nums text-mute">{pos_y}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={pos_y}
              onChange={(e) => set_pos_y(Number(e.target.value))}
              className="w-full accent-accent"
            />
          </label>
          <label className="block">
            <div className="mb-1 flex justify-between font-medium">
              <span>масштаб (зум)</span>
              <span className="tabular-nums text-mute">{Math.round(zoom * 100)}%</span>
            </div>
            <input
              type="range"
              min={100}
              max={250}
              step={5}
              value={Math.round(zoom * 100)}
              onChange={(e) => set_zoom(Number(e.target.value) / 100)}
              className="w-full accent-accent"
            />
          </label>
        </div>
      )}

      <button
        type="submit"
        className="w-full rounded-pill bg-accent text-accent-foreground py-2.5 text-sm font-semibold"
      >
        сохранить
      </button>
    </form>,
  );
}

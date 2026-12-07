/** иконки и цвета разделов меню для кассы */

import type { ReactNode } from 'react';

type icon_props = { className?: string };

export type category_tile_style = {
  label: string;
  icon: (p: icon_props) => ReactNode;
  /** фон плитки */
  bg: string;
  /** цвет иконки и текста */
  fg: string;
  border: string;
};

function icon_wrap({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className || 'h-9 w-9'}
      aria-hidden
    >
      {children}
    </svg>
  );
}

/** классический бабл ти — стакан с трубочкой и шариками */
function boba_classic_icon(props: icon_props) {
  return icon_wrap({
    ...props,
    children: (
      <>
        <path d="M12.2 2.4v6.4" />
        <path d="M7.2 9h9.6l-1 10.2A3.4 3.4 0 0 1 12.4 22.5h-.4A3.4 3.4 0 0 1 8.2 19.2L7.2 9z" />
        <path d="M8.6 13h6.8" />
        <circle cx="10.2" cy="16.4" r="1.05" fill="currentColor" stroke="none" />
        <circle cx="13.6" cy="15.6" r="1.2" fill="currentColor" stroke="none" />
        <circle cx="12" cy="18.8" r="1" fill="currentColor" stroke="none" />
      </>
    ),
  });
}

function pearl_icon(props: icon_props) {
  return icon_wrap({
    ...props,
    children: (
      <>
        <path d="M7 6h10l-1 11a4 4 0 0 1-4 3.5h0a4 4 0 0 1-4-3.5L7 6z" />
        <circle cx="10" cy="13" r="1.1" fill="currentColor" stroke="none" />
        <circle cx="13.5" cy="11.5" r="1.3" fill="currentColor" stroke="none" />
        <circle cx="12" cy="15.5" r="0.9" fill="currentColor" stroke="none" />
      </>
    ),
  });
}

function leaf_icon(props: icon_props) {
  return icon_wrap({
    ...props,
    children: (
      <>
        <path d="M4.5 19.5c7.5-.8 12-6.5 14-15-6.5 1.8-12.5 6-14 15z" />
        <path d="M7.5 16c2.2-3.2 5.2-5.5 9.2-7.2" />
      </>
    ),
  });
}

function heart_icon(props: icon_props) {
  return icon_wrap({
    ...props,
    children: (
      <path d="M12 20s-7.2-4.5-7.2-9.5A3.9 3.9 0 0 1 12 7.8a3.9 3.9 0 0 1 7.2 2.7C19.2 15.5 12 20 12 20z" />
    ),
  });
}

function snow_icon(props: icon_props) {
  return icon_wrap({
    ...props,
    children: (
      <>
        <path d="M12 3v18M5.5 7.5 18.5 16.5M18.5 7.5 5.5 16.5" />
        <circle cx="12" cy="12" r="1.4" />
      </>
    ),
  });
}

function bubbles_icon(props: icon_props) {
  return icon_wrap({
    ...props,
    children: (
      <>
        <path d="M6 8h11v7.5a3.5 3.5 0 0 1-3.5 3.5H9.5A3.5 3.5 0 0 1 6 15.5V8z" />
        <path d="M17 10h1.4a2 2 0 1 1 0 4H17" />
        <circle cx="9.5" cy="12" r="1.2" />
        <circle cx="12.8" cy="11" r="1.6" />
        <circle cx="11.2" cy="14.2" r="1" />
      </>
    ),
  });
}

function steam_cup_icon(props: icon_props) {
  return icon_wrap({
    ...props,
    children: (
      <>
        <path d="M8 9h8a1 1 0 0 1 1 1v6.5a3.5 3.5 0 0 1-3.5 3.5h-3A3.5 3.5 0 0 1 7 16.5V10a1 1 0 0 1 1-1z" />
        <path d="M17 11.5h1.4a2.2 2.2 0 0 1 0 4.4H17" />
        <path d="M10 4.5c.3.8.3 1.6 0 2.4M12.5 4c.4.9.4 1.8 0 2.7M15 4.5c.3.8.3 1.6 0 2.4" />
      </>
    ),
  });
}

function glass_icon(props: icon_props) {
  return icon_wrap({
    ...props,
    children: (
      <>
        <path d="M8 3h8l-1.1 12.2A3.5 3.5 0 0 1 11.4 18.5h0a3.5 3.5 0 0 1-3.5-3.3L8 3z" />
        <path d="M9.5 8.5h5M11.5 18.5V21" />
      </>
    ),
  });
}

function snack_icon(props: icon_props) {
  return icon_wrap({
    ...props,
    children: (
      <>
        <ellipse cx="12" cy="10" rx="7.5" ry="3.2" />
        <path d="M4.5 10v4.5c0 1.8 3.4 3.2 7.5 3.2s7.5-1.4 7.5-3.2V10" />
      </>
    ),
  });
}

function cake_icon(props: icon_props) {
  return icon_wrap({
    ...props,
    children: (
      <>
        <path d="M4 13h16v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-6z" />
        <path d="M4 13c0-2.8 3.6-4.5 8-4.5s8 1.7 8 4.5" />
        <path d="M12 4.5v4M10 6.2 12 4.5l2 1.7" />
      </>
    ),
  });
}

function combo_icon(props: icon_props) {
  return icon_wrap({
    ...props,
    children: (
      <>
        <rect x="3.5" y="7" width="7.5" height="11" rx="1.5" />
        <rect x="13" y="7" width="7.5" height="11" rx="1.5" />
        <path d="M7.2 4.2v2.8M16.8 4.2v2.8" />
      </>
    ),
  });
}

function lemon_icon(props: icon_props) {
  return icon_wrap({
    ...props,
    children: (
      <>
        <circle cx="12" cy="12" r="8" />
        <path d="M12 4v16" />
        <path d="M6.2 7.2 17.8 16.8" />
        <path d="M6.2 16.8 17.8 7.2" />
        <path d="M19.2 7.2c1.4-1.6 2-3.4 1.2-4.2-.8-.8-2.6-.2-4.2 1.2" />
      </>
    ),
  });
}

function smoothie_icon(props: icon_props) {
  return icon_wrap({
    ...props,
    children: (
      <>
        <path d="M8 8h8l-1 10.2A3.2 3.2 0 0 1 11.8 21h0a3.2 3.2 0 0 1-3.2-2.8L8 8z" />
        <path d="M9 8 10.2 4.8H16" />
        <path d="M9.2 13.2h5.6" />
      </>
    ),
  });
}

function milk_icon(props: icon_props) {
  return icon_wrap({
    ...props,
    children: (
      <>
        <path d="M8.5 8.5 10 5h4l1.5 3.5V20a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1V8.5z" />
        <path d="M10 5V3.8A1.3 1.3 0 0 1 11.3 2.5h1.4A1.3 1.3 0 0 1 14 3.8V5" />
        <path d="M9 12.5h6" />
      </>
    ),
  });
}

function coffee_icon(props: icon_props) {
  return icon_wrap({
    ...props,
    children: (
      <>
        <path d="M6.5 10h9.2a1 1 0 0 1 1 1v5.2A4.3 4.3 0 0 1 12.4 20.5H10A4.3 4.3 0 0 1 5.7 16.2V11a1 1 0 0 1 .8-1z" />
        <path d="M16.7 11.6h1.6a2.4 2.4 0 0 1 0 4.8h-1.5" />
        <path d="M9.2 4.4c.3.8.3 1.5 0 2.3M12 3.8c.35.9.35 1.8 0 2.7M14.8 4.4c.3.8.3 1.5 0 2.3" />
      </>
    ),
  });
}

function star_icon(props: icon_props) {
  return icon_wrap({
    ...props,
    children: (
      <path d="M12 3.4 14 9h6l-4.8 3.6 1.8 5.8L12 15.2 7 18.4l1.8-5.8L4 9h6z" />
    ),
  });
}

function autumn_icon(props: icon_props) {
  return icon_wrap({
    ...props,
    children: (
      <>
        <path d="M12 21V11.5" />
        <path d="M12 11.5 5.2 8.2l2-2.4L9.4 8 7 3.2 11 5.4 12 2.2l1 3.2 4-2.2-2.4 4.8 2.2-2.2 2 2.4z" />
        <path d="M8.2 12.8c-2.4 2.2-3.6 5.2-3.4 7.6" />
        <path d="M15.8 12.8c2.4 2.2 3.6 5.2 3.4 7.6" />
      </>
    ),
  });
}

function grid_icon(props: icon_props) {
  return icon_wrap({
    ...props,
    children: (
      <>
        <rect x="3.5" y="3.5" width="7" height="7" rx="1.3" />
        <rect x="13.5" y="3.5" width="7" height="7" rx="1.3" />
        <rect x="3.5" y="13.5" width="7" height="7" rx="1.3" />
        <rect x="13.5" y="13.5" width="7" height="7" rx="1.3" />
      </>
    ),
  });
}

/** палитра в тон бренду и разделов: коралл / синий / персик / мята / роза / крем / лёд / цитрус / слива / кофе */
const palette: { bg: string; fg: string; border: string }[] = [
  { bg: '#FFE8E8', fg: '#D64545', border: '#FFC9C9' },
  { bg: '#E7EEFF', fg: '#0039A6', border: '#C5D4FF' },
  { bg: '#FFF1E3', fg: '#C45E1A', border: '#FFD7B0' },
  { bg: '#E6F6EF', fg: '#1B7A56', border: '#BFE8D4' },
  { bg: '#FFEAF1', fg: '#C23B6B', border: '#FFC2D4' },
  { bg: '#FFF8E8', fg: '#A67C00', border: '#FFE6A8' },
  { bg: '#EAF4FF', fg: '#1E5BD6', border: '#C2DCFF' },
  { bg: '#FFF9D6', fg: '#B8860B', border: '#F3E08A' },
  { bg: '#F3EAFF', fg: '#6B3FA0', border: '#DCC4F5' },
  { bg: '#F3E6DC', fg: '#6B3F2A', border: '#E2C4AE' },
];

type rule = {
  test: (c: string) => boolean;
  icon: (p: icon_props) => ReactNode;
  color_i: number;
};

const rules: rule[] = [
  { test: (c) => c.includes('тёпл') || c.includes('горяч'), icon: steam_cup_icon, color_i: 2 },
  { test: (c) => c.includes('классик') || (c.includes('бабл ти') && !c.includes('газирован') && !c.includes('джус')), icon: boba_classic_icon, color_i: 0 },
  { test: (c) => c.includes('лимон'), icon: lemon_icon, color_i: 7 },
  { test: (c) => c.includes('смузи') || c.includes('пюре') || c.includes('фрукт'), icon: smoothie_icon, color_i: 4 },
  { test: (c) => c.includes('молочн'), icon: milk_icon, color_i: 5 },
  { test: (c) => c.includes('осен') || c.includes('дроп'), icon: autumn_icon, color_i: 2 },
  { test: (c) => c.includes('месяца'), icon: star_icon, color_i: 8 },
  { test: (c) => c.includes('кофе'), icon: coffee_icon, color_i: 9 },
  { test: (c) => c.includes('джусбол'), icon: pearl_icon, color_i: 1 },
  { test: (c) => c.includes('матча'), icon: leaf_icon, color_i: 3 },
  { test: (c) => c === 'пп' || c.startsWith('пп '), icon: heart_icon, color_i: 4 },
  { test: (c) => c.includes('фраппе'), icon: snow_icon, color_i: 6 },
  { test: (c) => c.includes('газирован'), icon: bubbles_icon, color_i: 6 },
  { test: (c) => c.includes('тоник'), icon: glass_icon, color_i: 7 },
  { test: (c) => c.includes('закуск'), icon: snack_icon, color_i: 5 },
  { test: (c) => c.includes('десерт'), icon: cake_icon, color_i: 4 },
  { test: (c) => c.includes('комбо'), icon: combo_icon, color_i: 1 },
];

function hash_index(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h + s.charCodeAt(i) * (i + 1)) % palette.length;
  return h;
}

export function category_tile_meta(category: string): category_tile_style {
  const c = category.trim().toLowerCase();
  for (const rule of rules) {
    if (rule.test(c)) {
      const color = palette[rule.color_i % palette.length];
      return { label: category, icon: rule.icon, ...color };
    }
  }
  const color = palette[hash_index(c)];
  return { label: category, icon: grid_icon, ...color };
}

export function category_tile_meta_pos(category: string): category_tile_style {
  return category_tile_meta(category);
}

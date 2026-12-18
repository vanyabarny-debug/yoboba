import type { CSSProperties } from 'react';

export type promo_image_vignette = {
  edge: 'top' | 'bottom';
  /** 0 = выкл, 1–100 сила затемнения */
  strength: number;
  /** цвет виньетки в hex (#rrggbb), по умолчанию фирменный коралл */
  color?: string;
};

/** фирменный коралл для верхней виньетки */
export const PROMO_VIGNETTE_CORAL = '#ff6b6b';
export const PROMO_VIGNETTE_CORAL_DARK = '#e85555';
export const PROMO_STANDARD_VIGNETTE_STRENGTH = 30;
export const PROMO_VIGNETTE_COLORS = [
  '#ff6b6b',
  '#20181b',
  '#f9bac2',
  '#2f6fe4',
  '#22a06b',
  '#ffffff',
];

/** фоны промо: коралл и розовый */
export const PROMO_BG_CORAL = '#ff6b6b';
export const PROMO_BG_PINK = '#f9bac2';

export function default_promo_image_vignette(
  partial?: Partial<promo_image_vignette>
): promo_image_vignette {
  return {
    edge: 'top',
    strength: 0,
    ...partial,
  };
}

export function standard_promo_vignette(
  partial?: Partial<promo_image_vignette>
): promo_image_vignette {
  return default_promo_image_vignette({
    edge: 'top',
    strength: PROMO_STANDARD_VIGNETTE_STRENGTH,
    ...partial,
  });
}

export function resolve_promo_image_vignette(
  vignette?: promo_image_vignette | null
): promo_image_vignette | null {
  if (!vignette || vignette.strength <= 0) return null;
  const color =
    typeof vignette.color === 'string' && /^#[0-9a-f]{6}$/i.test(vignette.color)
      ? vignette.color
      : undefined;
  return {
    edge: vignette.edge === 'top' ? 'top' : 'bottom',
    strength: clamp(vignette.strength, 1, 100),
    color,
  };
}

function hex_rgba(hex: string, alpha: number) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

export function promo_image_vignette_style(vignette: promo_image_vignette): CSSProperties {
  const strength = clamp(vignette.strength, 1, 100);
  const alpha = (strength / 100) * 0.62;
  const height_pct = 16 + (strength / 100) * 44;
  const base = vignette.color || PROMO_VIGNETTE_CORAL;
  const deep_hex = vignette.color ? base : PROMO_VIGNETTE_CORAL_DARK;
  const main = hex_rgba(base, alpha);
  const soft = hex_rgba(base, alpha * 0.38);
  const deep = hex_rgba(deep_hex, alpha * 0.85);
  const gradient =
    vignette.edge === 'top'
      ? `linear-gradient(to bottom, ${deep} 0%, ${main} 42%, ${soft} 68%, transparent 100%)`
      : `linear-gradient(to top, ${deep} 0%, ${main} 42%, ${soft} 68%, transparent 100%)`;

  return {
    position: 'absolute',
    left: 0,
    right: 0,
    [vignette.edge]: 0,
    height: `${height_pct}%`,
    background: gradient,
    pointerEvents: 'none',
    zIndex: 2,
  };
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

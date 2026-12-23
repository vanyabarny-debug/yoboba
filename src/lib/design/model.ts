/** макет как документ в фотошопе: размер в пикселях, слои снизу вверх */

export type design_mode = 'rgb' | 'cmyk';
export type design_kind = 'text' | 'logo' | 'image' | 'qr' | 'shape';
export type shape_kind = 'rect' | 'circle' | 'triangle' | 'star' | 'diamond' | 'hexagon';
export type shape_fill_kind = 'none' | 'solid' | 'linear' | 'radial' | 'pattern';
export type logo_variant = 'default' | 'holiday' | 'holiday_gif';
export type design_align = 'left' | 'center' | 'right';
export type text_mode = 'line' | 'box';
export type bg_kind = 'solid' | 'linear' | 'radial';

export const HOLIDAY_LOGO_PNG = '/images/logo/yomoyo-holiday.png';
export const HOLIDAY_LOGO_GIF = '/images/logo/yomoyo-holiday.gif';
export const HOLIDAY_LOGO_RATIO = 960 / 360;

export function is_holiday_logo(layer: Pick<design_layer, 'kind' | 'logo_variant'>) {
  return layer.kind === 'logo' && (layer.logo_variant === 'holiday' || layer.logo_variant === 'holiday_gif');
}

export type design_layer = {
  id: string;
  kind: design_kind;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  flip_x: boolean;
  flip_y: boolean;
  opacity: number;
  hidden: boolean;
  locked: boolean;
  text: string;
  font: string;
  weight: number;
  size: number;
  line_height: number;
  /** тысячные доли кегля, как трекинг в фотошопе */
  tracking: number;
  color: string;
  align: design_align;
  text_mode: text_mode;
  /** при экспорте на сайт впечатывать этот текст в картинку (по умолчанию текст скрывается) */
  site_text?: boolean;
  /** вид логотипа в дизайнере */
  logo_variant?: logo_variant;
  /** фон QR-кода (по умолчанию белый, #00000000 — прозрачный) */
  qr_bg?: string;
  /** тип геометрической фигуры */
  shape?: shape_kind;
  /** скругление углов прямоугольника (px) */
  shape_radius?: number;
  /** тип заливки фигуры */
  shape_fill?: shape_fill_kind;
  /** второй цвет для градиента фигуры */
  shape_fill_b?: string;
  /** угол линейного градиента фигуры */
  shape_fill_angle?: number;
  /** масштаб паттерна (1 = 100%) */
  shape_pattern_scale?: number;
  /** толщина обводки (px, 0 — без обводки) */
  shape_stroke_width?: number;
  /** цвет обводки */
  shape_stroke_color?: string;
  /** положение обводки у текста: снаружи (по умолчанию) или по центру */
  shape_stroke_pos?: 'outside' | 'center';
  /** внешняя тень */
  shape_shadow_on?: boolean;
  shape_shadow_color?: string;
  shape_shadow_opacity?: number;
  shape_shadow_blur?: number;
  shape_shadow_x?: number;
  shape_shadow_y?: number;
  /** внутренняя тень */
  shape_inner_shadow_on?: boolean;
  shape_inner_shadow_color?: string;
  shape_inner_shadow_opacity?: number;
  shape_inner_shadow_blur?: number;
  shape_inner_shadow_x?: number;
  shape_inner_shadow_y?: number;
  blob: string;
};

export type design_bg = {
  kind: bg_kind;
  a: string;
  b: string;
  angle: number;
  vignette: number;
  vignette_color: string;
};

export type design_print = { w_mm: number; h_mm: number; dpi: number };

export type design_doc = {
  id: string;
  name: string;
  w: number;
  h: number;
  mode: design_mode;
  print: design_print | null;
  bg: design_bg;
  layers: design_layer[];
  created: number;
  updated: number;
};

export type design_preset = {
  id: string;
  label: string;
  note: string;
  w: number;
  h: number;
  print?: { w_mm: number; h_mm: number };
};

export const PRINT_DPI = 300;

export const NEWS_FORMAT = { w: 1080, h: 1350, ratio: 4 / 5 } as const;

export const PRESET_GROUPS: { id: string; label: string; items: design_preset[] }[] = [
  {
    id: 'site',
    label: 'сайт',
    items: [
      { id: 'site-news', label: 'новость сайта', note: '4:5 · главная и сторис', w: 1080, h: 1350 },
    ],
  },
  {
    id: 'social',
    label: 'соцсети',
    items: [
      { id: 'square', label: 'пост квадрат', note: 'ВК · Instagram', w: 1200, h: 1200 },
      { id: 'wide', label: 'пост широкий', note: 'ВК · превью ссылки', w: 1200, h: 628 },
      { id: 'portrait', label: 'пост 4:5', note: 'Instagram · подходит в новости', w: 1080, h: 1350 },
      { id: 'story', label: 'сторис и клипы', note: 'ВК · Instagram', w: 1080, h: 1920 },
    ],
  },
  {
    id: 'vk',
    label: 'ВК',
    items: [
      { id: 'vk-cover', label: 'обложка сообщества', note: 'ВК', w: 1920, h: 768 },
      { id: 'vk-avatar', label: 'аватар', note: 'ВК', w: 400, h: 400 },
    ],
  },
  {
    id: 'places',
    label: 'площадки',
    items: [
      { id: 'place-square', label: 'фото 1:1', note: 'Яндекс Еда · Карты · 2ГИС', w: 1080, h: 1080 },
      { id: 'place-wide', label: 'обложка 16:9', note: 'Карты · 2ГИС', w: 1920, h: 1080 },
    ],
  },
  {
    id: 'print',
    label: 'печать',
    items: [
      { id: 'a5', label: 'A5', note: '148 × 210 мм', w: 0, h: 0, print: { w_mm: 148, h_mm: 210 } },
      { id: 'a4', label: 'A4', note: '210 × 297 мм', w: 0, h: 0, print: { w_mm: 210, h_mm: 297 } },
      { id: 'a3', label: 'A3', note: '297 × 420 мм', w: 0, h: 0, print: { w_mm: 297, h_mm: 420 } },
      { id: 'a2', label: 'A2', note: '420 × 594 мм', w: 0, h: 0, print: { w_mm: 420, h_mm: 594 } },
      { id: 'a1', label: 'A1', note: '594 × 841 мм', w: 0, h: 0, print: { w_mm: 594, h_mm: 841 } },
    ],
  },
];

export const FONTS: { family: string; label: string; weights: number[] }[] = [
  { family: 'Fredoka', label: 'Fredoka · лого', weights: [400, 500, 600, 700] },
  { family: 'Nunito', label: 'Nunito · заголовки', weights: [400, 600, 700, 800, 900] },
  { family: 'Comfortaa', label: 'Comfortaa · текст', weights: [400, 500, 600, 700] },
  { family: 'Caveat', label: 'Caveat · рукописный', weights: [400, 500, 600, 700] },
  { family: 'Montserrat', label: 'Montserrat', weights: [400, 500, 600, 700, 800, 900] },
  { family: 'Montserrat Alternates', label: 'Montserrat Alternates', weights: [400, 500, 600, 700, 800, 900] },
  { family: 'Dela Gothic One', label: 'Dela Gothic One · побочный', weights: [400] },
  { family: 'Bagel Fat One', label: 'Bagel Fat One · побочный', weights: [400] },
  { family: 'Comic CAT', label: 'Comic CAT · побочный (жирный)', weights: [700] },
  { family: 'Zero Cool', label: 'Zero Cool · побочный', weights: [400] },
];

export const FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Bagel+Fat+One&family=Caveat:wght@400..700&family=Comfortaa:wght@300..700&family=Dela+Gothic+One&family=Fredoka:wght@300..700&family=Montserrat:wght@400..900&family=Montserrat+Alternates:wght@400;500;600;700;800;900&family=Nunito:wght@400..900&display=swap';

export const EXTRA_FONTS_HREF = '/fonts/extra-fonts.css';

export const SHAPES: { id: shape_kind; label: string; icon: string }[] = [
  { id: 'circle', label: 'круг', icon: '●' },
  { id: 'rect', label: 'прямоугольник', icon: '■' },
  { id: 'triangle', label: 'треугольник', icon: '▲' },
  { id: 'star', label: 'звезда', icon: '★' },
  { id: 'diamond', label: 'ромб', icon: '◆' },
  { id: 'hexagon', label: 'шестиугольник', icon: '⬢' },
];

export const SWATCHES = ['#FF6B6B', '#F04E45', '#0039A6', '#20181B', '#FFFFFF', '#FFF7EC'];

export const LOGO_TEXT = 'yomoyo';

export function uid(prefix = 'l') {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function mm_to_px(mm: number, dpi = PRINT_DPI) {
  return Math.round((mm / 25.4) * dpi);
}

export function font_stack(family: string) {
  return `"${family}", system-ui, sans-serif`;
}

export function nearest_weight(family: string, weight: number) {
  const list = FONTS.find((item) => item.family === family)?.weights ?? [400, 700];
  return list.reduce((best, item) => (Math.abs(item - weight) < Math.abs(best - weight) ? item : best), list[0]);
}

export function make_layer(partial: Partial<design_layer> & Pick<design_layer, 'kind'>): design_layer {
  return {
    id: uid(),
    name: '',
    x: 0,
    y: 0,
    w: 100,
    h: 100,
    rotation: 0,
    flip_x: false,
    flip_y: false,
    opacity: 1,
    hidden: false,
    locked: false,
    text: '',
    font: 'Nunito',
    weight: 800,
    size: 96,
    line_height: 1.1,
    tracking: 0,
    color: '#20181B',
    align: 'left',
    text_mode: 'line',
    blob: '',
    ...partial,
  };
}

export function new_doc(input: {
  name: string;
  w: number;
  h: number;
  mode: design_mode;
  print: design_print | null;
}): design_doc {
  const now = Date.now();
  return {
    id: uid('d'),
    name: input.name,
    w: input.w,
    h: input.h,
    mode: input.mode,
    print: input.print,
    bg: { kind: 'solid', a: '#FFFFFF', b: '#FF6B6B', angle: 180, vignette: 0, vignette_color: '#000000' },
    layers: [],
    created: now,
    updated: now,
  };
}

export function copy_doc(doc: design_doc): design_doc {
  const now = Date.now();
  return { ...structuredClone(doc), id: uid('d'), name: `${doc.name} копия`, created: now, updated: now };
}

export function layer_label(layer: design_layer) {
  if (layer.name) return layer.name;
  if (layer.kind === 'logo') return 'логотип';
  if (layer.kind === 'image') return 'картинка';
  if (layer.kind === 'qr') return 'QR-код';
  if (layer.kind === 'shape') return SHAPES.find((s) => s.id === layer.shape)?.label ?? 'фигура';
  const first = layer.text.split('\n')[0].trim();
  return first ? first.slice(0, 28) : 'текст';
}

export function size_label(doc: Pick<design_doc, 'w' | 'h' | 'print'>) {
  if (doc.print) return `${doc.print.w_mm} × ${doc.print.h_mm} мм · ${doc.print.dpi} dpi`;
  return `${doc.w} × ${doc.h}`;
}

export function blob_ids(doc: design_doc) {
  return doc.layers.filter((layer) => Boolean(layer.blob)).map((layer) => layer.blob);
}

export function css_background(bg: design_bg) {
  if (bg.kind === 'linear') return `linear-gradient(${bg.angle}deg, ${bg.a}, ${bg.b})`;
  if (bg.kind === 'radial') return `radial-gradient(circle farthest-corner at 50% 50%, ${bg.a}, ${bg.b})`;
  return bg.a;
}

export function css_vignette(bg: design_bg) {
  if (!bg.vignette) return '';
  return `radial-gradient(circle farthest-corner at 50% 50%, ${rgba(bg.vignette_color, 0)} 40%, ${rgba(bg.vignette_color, bg.vignette)} 100%)`;
}

export function rgba(hex: string, alpha: number) {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : '000000';
  const n = parseInt(clean, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

export function slug(text: string) {
  return (
    text
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '') || 'макет'
  );
}

/** самый крупный видимый текстовый слой — для автозаголовка при публикации на сайт */
export function largest_text(doc: design_doc): string {
  let best: design_layer | null = null;
  for (const layer of doc.layers) {
    if (layer.hidden || layer.kind !== 'text') continue;
    if (!layer.text.trim()) continue;
    if (!best || layer.size > best.size) best = layer;
  }
  return (best?.text.trim() || doc.name.trim() || 'новость').replace(/\s+/g, ' ');
}

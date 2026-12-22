/**
 * Локальные PNG/JPG через встроенный оптимизатор Next (/_next/image):
 * сервер ужимает до нужной ширины и отдаёт WebP — вместо 200–600 КБ выходит 5–40 КБ.
 * GIF/SVG/видео и внешние ссылки не трогаем.
 */

const optimizable = /^\/(images\/|api\/promo-media\/)/;

/** ширины должны совпадать с images.deviceSizes/imageSizes в next.config */
export const IMAGE_WIDTHS = {
  thumb: [128, 256],
  card: [256, 384, 640],
  wide: [640, 828, 1080],
} as const;

export function can_optimize_image(src: string | null | undefined): src is string {
  if (!src || !optimizable.test(src)) return false;
  const path = src.split('?')[0].toLowerCase();
  return !/\.(svg|gif|mp4|webm|mov)$/.test(path);
}

export function optimized_image_url(src: string, width: number) {
  if (!can_optimize_image(src)) return src;
  return `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=75`;
}

export function optimized_src_set(src: string, widths: readonly number[]) {
  if (!can_optimize_image(src)) return undefined;
  return widths.map((w) => `${optimized_image_url(src, w)} ${w}w`).join(', ');
}

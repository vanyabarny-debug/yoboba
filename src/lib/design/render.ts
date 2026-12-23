import QRCode from 'qrcode';
import {
  HOLIDAY_LOGO_PNG,
  font_stack,
  is_holiday_logo,
  rgba,
  type design_bg,
  type design_doc,
  type design_layer,
} from '@/lib/design/model';
import { get_blob } from '@/lib/design/store';

export type text_layout = {
  lines: string[];
  widths: number[];
  width: number;
  height: number;
  line_h: number;
  ascent: number;
  descent: number;
  tracking_px: number;
};

let measure_ctx: CanvasRenderingContext2D | null = null;

function measurer() {
  if (!measure_ctx) measure_ctx = document.createElement('canvas').getContext('2d');
  if (!measure_ctx) throw new Error('холст недоступен');
  return measure_ctx;
}

export function font_css(layer: Pick<design_layer, 'weight' | 'size' | 'font'>) {
  return `${layer.weight} ${layer.size}px ${font_stack(layer.font)}`;
}

export async function ensure_font(layer: Pick<design_layer, 'weight' | 'size' | 'font'>) {
  try {
    await document.fonts.load(font_css(layer), 'абвAa');
  } catch {
    /* без шрифта рисуем запасным */
  }
}

function width_of(ctx: CanvasRenderingContext2D, text: string, tracking_px: number) {
  return ctx.measureText(text).width + tracking_px * [...text].length;
}

/** неразрывный пробел не считается местом переноса — так «169 ₽» не разваливается */
function wrap_paragraph(ctx: CanvasRenderingContext2D, para: string, max_w: number, tracking_px: number) {
  const words = para.split(/ +/).filter((word, index, all) => word || all.length === 1);
  const out: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (!line || width_of(ctx, next, tracking_px) <= max_w) {
      line = next;
      continue;
    }
    out.push(line);
    line = word;
  }
  out.push(line);
  return out.flatMap((item) => split_long(ctx, item, max_w, tracking_px));
}

function split_long(ctx: CanvasRenderingContext2D, line: string, max_w: number, tracking_px: number) {
  if (width_of(ctx, line, tracking_px) <= max_w) return [line];
  const out: string[] = [];
  let part = '';
  for (const ch of line) {
    if (part && width_of(ctx, part + ch, tracking_px) > max_w) {
      out.push(part);
      part = ch;
    } else {
      part += ch;
    }
  }
  if (part) out.push(part);
  return out;
}

export function layout_text(layer: design_layer, ctx = measurer()): text_layout {
  ctx.font = font_css(layer);
  const tracking_px = (layer.size * layer.tracking) / 1000;
  const paras = layer.text.split('\n');
  const lines =
    layer.text_mode === 'box'
      ? paras.flatMap((para) => wrap_paragraph(ctx, para, Math.max(1, layer.w), tracking_px))
      : paras;
  const widths = lines.map((line) => width_of(ctx, line, tracking_px));
  const metrics = ctx.measureText('Hgйу');
  const ascent = metrics.fontBoundingBoxAscent || layer.size * 0.9;
  const descent = metrics.fontBoundingBoxDescent || layer.size * 0.25;
  const line_h = layer.size * layer.line_height;
  return {
    lines,
    widths,
    width: Math.max(1, ...widths),
    height: Math.max(line_h, lines.length * line_h),
    line_h,
    ascent,
    descent,
    tracking_px,
  };
}

/** у строки размер считается по тексту, у абзаца ширина задана, высота по тексту */
export function fit_text(layer: design_layer): Pick<design_layer, 'w' | 'h'> {
  const box = layout_text(layer);
  return {
    w: layer.text_mode === 'box' ? layer.w : Math.ceil(box.width),
    h: Math.ceil(box.height),
  };
}

export function draw_text(ctx: CanvasRenderingContext2D, layer: design_layer) {
  const box = layout_text(layer, ctx);
  ctx.fillStyle = layer.color;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  box.lines.forEach((line, index) => {
    const lw = box.widths[index];
    const x = layer.align === 'center' ? (layer.w - lw) / 2 : layer.align === 'right' ? layer.w - lw : 0;
    const y = index * box.line_h + (box.line_h - (box.ascent + box.descent)) / 2 + box.ascent;
    const bold_comic = layer.font === 'Comic CAT';
    if (bold_comic) {
      ctx.strokeStyle = layer.color;
      ctx.lineWidth = Math.max(1, layer.size * 0.035);
      ctx.lineJoin = 'round';
    }
    if (!box.tracking_px) {
      if (bold_comic) ctx.strokeText(line, x, y);
      ctx.fillText(line, x, y);
      return;
    }
    let prefix = '';
    let n = 0;
    for (const ch of line) {
      const cx = x + ctx.measureText(prefix).width + n * box.tracking_px;
      if (bold_comic) ctx.strokeText(ch, cx, y);
      ctx.fillText(ch, cx, y);
      prefix += ch;
      n += 1;
    }
  });
}

export function paint_bg(ctx: CanvasRenderingContext2D, bg: design_bg, w: number, h: number) {
  if (bg.kind === 'linear') {
    const a = (bg.angle * Math.PI) / 180;
    const dx = Math.sin(a);
    const dy = -Math.cos(a);
    const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
    const g = ctx.createLinearGradient(w / 2 - dx * half, h / 2 - dy * half, w / 2 + dx * half, h / 2 + dy * half);
    g.addColorStop(0, bg.a);
    g.addColorStop(1, bg.b);
    ctx.fillStyle = g;
  } else if (bg.kind === 'radial') {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w / 2, h / 2));
    g.addColorStop(0, bg.a);
    g.addColorStop(1, bg.b);
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = bg.a;
  }
  ctx.fillRect(0, 0, w, h);
  if (bg.vignette > 0) {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w / 2, h / 2));
    g.addColorStop(0.4, rgba(bg.vignette_color, 0));
    g.addColorStop(1, rgba(bg.vignette_color, bg.vignette));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
}

async function load_bitmap(id: string) {
  const blob = await get_blob(id);
  if (!blob) return null;
  try {
    return await createImageBitmap(blob);
  } catch {
    return null;
  }
}

async function load_url_bitmap(url: string): Promise<ImageBitmap | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await createImageBitmap(blob);
  } catch {
    return null;
  }
}

export async function render_doc(
  doc: design_doc,
  opts: { scale: number; transparent: boolean; for_site?: boolean },
): Promise<HTMLCanvasElement> {
  await document.fonts.ready;
  await Promise.all(doc.layers.filter((layer) => layer.kind === 'text' || layer.kind === 'logo').map(ensure_font));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(doc.w * opts.scale));
  canvas.height = Math.max(1, Math.round(doc.h * opts.scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('холст недоступен');
  ctx.scale(opts.scale, opts.scale);
  ctx.imageSmoothingQuality = 'high';
  if (!opts.transparent) paint_bg(ctx, doc.bg, doc.w, doc.h);
  for (const layer of doc.layers) {
    if (layer.hidden) continue;
    if (opts.for_site && layer.kind === 'text' && !layer.site_text) continue;
    ctx.save();
    ctx.globalAlpha = layer.opacity;
    ctx.translate(layer.x + layer.w / 2, layer.y + layer.h / 2);
    ctx.rotate((layer.rotation * Math.PI) / 180);
    ctx.scale(layer.flip_x ? -1 : 1, layer.flip_y ? -1 : 1);
    ctx.translate(-layer.w / 2, -layer.h / 2);
    if (layer.kind === 'image') {
      const bmp = layer.blob ? await load_bitmap(layer.blob) : null;
      if (bmp) {
        ctx.drawImage(bmp, 0, 0, layer.w, layer.h);
        bmp.close();
      }
    } else if (layer.kind === 'qr') {
      const url = await QRCode.toDataURL(layer.text || 'https://yomoyo.su', {
        margin: 1,
        width: Math.max(128, Math.round(Math.max(layer.w, layer.h) * opts.scale)),
        color: {
          dark: layer.color || '#20181B',
          light: layer.qr_bg ?? '#FFFFFF',
        },
      });
      const bmp = await load_url_bitmap(url);
      if (bmp) {
        ctx.drawImage(bmp, 0, 0, layer.w, layer.h);
        bmp.close();
      }
    } else if (is_holiday_logo(layer)) {
      const bmp = await load_url_bitmap(HOLIDAY_LOGO_PNG);
      if (bmp) {
        ctx.drawImage(bmp, 0, 0, layer.w, layer.h);
        bmp.close();
      }
    } else {
      draw_text(ctx, layer);
    }
    ctx.restore();
  }
  return canvas;
}

export function canvas_blob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('файл не собрался'))), type, quality),
  );
}

export async function render_thumb(doc: design_doc) {
  const scale = Math.min(1, 480 / Math.max(doc.w, doc.h));
  const canvas = await render_doc(doc, { scale, transparent: false });
  return canvas_blob(canvas, 'image/jpeg', 0.8);
}

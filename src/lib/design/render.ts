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

function make_fill_style(
  ctx: CanvasRenderingContext2D,
  layer: design_layer,
  w: number,
  h: number,
  pattern_img: CanvasImageSource | null,
): string | CanvasGradient | CanvasPattern | null {
  const fill_kind = layer.shape_fill ?? 'solid';
  if (fill_kind === 'none') return null;
  if (fill_kind === 'solid') return layer.color || '#20181B';
  if (fill_kind === 'linear') {
    const a = ((layer.shape_fill_angle ?? 180) * Math.PI) / 180;
    const dx = Math.sin(a);
    const dy = -Math.cos(a);
    const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
    const g = ctx.createLinearGradient(w / 2 - dx * half, h / 2 - dy * half, w / 2 + dx * half, h / 2 + dy * half);
    g.addColorStop(0, layer.color || '#FF6B6B');
    g.addColorStop(1, layer.shape_fill_b || '#F04E45');
    return g;
  }
  if (fill_kind === 'radial') {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w / 2, h / 2));
    g.addColorStop(0, layer.color || '#FF6B6B');
    g.addColorStop(1, layer.shape_fill_b || '#F04E45');
    return g;
  }
  if (pattern_img) {
    const pat = ctx.createPattern(pattern_img, 'repeat');
    if (pat) {
      const s = Math.max(0.05, layer.shape_pattern_scale ?? 1);
      if (typeof pat.setTransform === 'function') pat.setTransform(new DOMMatrix().scale(s, s));
      return pat;
    }
  }
  return layer.color || '#20181B';
}

function each_text_run(
  ctx: CanvasRenderingContext2D,
  layer: design_layer,
  box: text_layout,
  draw: (text: string, x: number, y: number) => void,
) {
  box.lines.forEach((line, index) => {
    const lw = box.widths[index];
    const x = layer.align === 'center' ? (layer.w - lw) / 2 : layer.align === 'right' ? layer.w - lw : 0;
    const y = index * box.line_h + (box.line_h - (box.ascent + box.descent)) / 2 + box.ascent;
    if (!box.tracking_px) {
      draw(line, x, y);
      return;
    }
    let prefix = '';
    let n = 0;
    for (const ch of line) {
      const cx = x + ctx.measureText(prefix).width + n * box.tracking_px;
      draw(ch, cx, y);
      prefix += ch;
      n += 1;
    }
  });
}

export function draw_text(
  ctx: CanvasRenderingContext2D,
  layer: design_layer,
  pattern_img: CanvasImageSource | null = null,
) {
  const box = layout_text(layer, ctx);
  const w = Math.max(1, layer.w);
  const h = Math.max(1, layer.h);
  const fill_style = make_fill_style(ctx, layer, w, h, pattern_img);
  const stroke_w = Math.max(0, layer.shape_stroke_width ?? 0);
  const bold_comic = layer.font === 'Comic CAT';

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  // 1. заливка (+ внешняя тень, если есть заливка)
  if (fill_style) {
    ctx.save();
    if (layer.shape_shadow_on) {
      ctx.shadowColor = rgba(layer.shape_shadow_color || '#000000', layer.shape_shadow_opacity ?? 0.35);
      ctx.shadowBlur = layer.shape_shadow_blur ?? 24;
      ctx.shadowOffsetX = layer.shape_shadow_x ?? 0;
      ctx.shadowOffsetY = layer.shape_shadow_y ?? 12;
    }
    ctx.fillStyle = fill_style;
    if (bold_comic) {
      ctx.strokeStyle = fill_style;
      ctx.lineWidth = Math.max(1, layer.size * 0.035);
      ctx.lineJoin = 'round';
    }
    each_text_run(ctx, layer, box, (text, x, y) => {
      if (bold_comic) ctx.strokeText(text, x, y);
      ctx.fillText(text, x, y);
    });
    ctx.restore();
  }

  // 2. внутренняя тень (через offscreen-маску текста)
  if (layer.shape_inner_shadow_on) {
    const blur = layer.shape_inner_shadow_blur ?? 24;
    const ox = layer.shape_inner_shadow_x ?? 0;
    const oy = layer.shape_inner_shadow_y ?? 10;
    const pad = Math.ceil(blur * 2 + Math.max(Math.abs(ox), Math.abs(oy)) + 16);
    const iw = Math.max(1, Math.ceil(w + pad * 2));
    const ih = Math.max(1, Math.ceil(h + pad * 2));
    const inv = document.createElement('canvas');
    inv.width = iw;
    inv.height = ih;
    const ictx = inv.getContext('2d');
    const res = document.createElement('canvas');
    res.width = Math.max(1, Math.ceil(w));
    res.height = Math.max(1, Math.ceil(h));
    const rctx = res.getContext('2d');
    if (ictx && rctx) {
      ictx.fillStyle = '#000000';
      ictx.fillRect(0, 0, iw, ih);
      ictx.globalCompositeOperation = 'destination-out';
      ictx.font = font_css(layer);
      ictx.textBaseline = 'alphabetic';
      ictx.textAlign = 'left';
      ictx.translate(pad, pad);
      each_text_run(ictx, layer, box, (text, x, y) => ictx.fillText(text, x, y));

      rctx.font = font_css(layer);
      rctx.textBaseline = 'alphabetic';
      rctx.textAlign = 'left';
      rctx.fillStyle = '#000000';
      each_text_run(rctx, layer, box, (text, x, y) => rctx.fillText(text, x, y));
      rctx.globalCompositeOperation = 'source-in';
      rctx.shadowColor = rgba(layer.shape_inner_shadow_color || '#000000', layer.shape_inner_shadow_opacity ?? 0.35);
      rctx.shadowBlur = blur;
      rctx.shadowOffsetX = ox;
      rctx.shadowOffsetY = oy;
      rctx.drawImage(inv, -pad, -pad);

      ctx.save();
      ctx.drawImage(res, 0, 0, res.width, res.height);
      ctx.restore();
    }
  }

  // 3. обводка: у текста — строго снаружи букв, у фигур — по контуру (как было)
  if (stroke_w > 0 && layer.kind === 'text') {
    draw_outer_text_stroke(ctx, layer, box, stroke_w, fill_style);
  } else if (stroke_w > 0) {
    ctx.save();
    if (!fill_style && layer.shape_shadow_on) {
      ctx.shadowColor = rgba(layer.shape_shadow_color || '#000000', layer.shape_shadow_opacity ?? 0.35);
      ctx.shadowBlur = layer.shape_shadow_blur ?? 24;
      ctx.shadowOffsetX = layer.shape_shadow_x ?? 0;
      ctx.shadowOffsetY = layer.shape_shadow_y ?? 12;
    }
    ctx.strokeStyle = layer.shape_stroke_color || '#20181B';
    ctx.lineWidth = stroke_w;
    ctx.lineJoin = 'round';
    each_text_run(ctx, layer, box, (text, x, y) => ctx.strokeText(text, x, y));
    ctx.restore();
  }
}

/** обводка снаружи: контур удвоенной толщины минус внутренность букв, на отдельном холсте */
function draw_outer_text_stroke(
  ctx: CanvasRenderingContext2D,
  layer: design_layer,
  box: text_layout,
  stroke_w: number,
  fill_style: string | CanvasGradient | CanvasPattern | null,
) {
  const t = ctx.getTransform();
  const k = Math.max(0.1, Math.hypot(t.a, t.b));
  const pad = Math.ceil(stroke_w + 4);
  const cw = Math.max(1, Math.ceil(layer.w + pad * 2));
  const ch = Math.max(1, Math.ceil(layer.h + pad * 2));
  const off = document.createElement('canvas');
  off.width = Math.max(1, Math.ceil(cw * k));
  off.height = Math.max(1, Math.ceil(ch * k));
  const octx = off.getContext('2d');
  if (!octx) return;
  octx.setTransform(k, 0, 0, k, pad * k, pad * k);
  octx.font = font_css(layer);
  octx.textBaseline = 'alphabetic';
  octx.textAlign = 'left';
  octx.strokeStyle = layer.shape_stroke_color || '#20181B';
  octx.lineWidth = stroke_w * 2;
  octx.lineJoin = 'round';
  each_text_run(octx, layer, box, (text, x, y) => octx.strokeText(text, x, y));
  octx.globalCompositeOperation = 'destination-out';
  octx.fillStyle = '#000000';
  each_text_run(octx, layer, box, (text, x, y) => octx.fillText(text, x, y));

  ctx.save();
  if (!fill_style && layer.shape_shadow_on) {
    ctx.shadowColor = rgba(layer.shape_shadow_color || '#000000', layer.shape_shadow_opacity ?? 0.35);
    ctx.shadowBlur = layer.shape_shadow_blur ?? 24;
    ctx.shadowOffsetX = layer.shape_shadow_x ?? 0;
    ctx.shadowOffsetY = layer.shape_shadow_y ?? 12;
  }
  ctx.drawImage(off, -pad, -pad, cw, ch);
  ctx.restore();
}

export function shape_pad(layer: design_layer) {
  // у текста обводка идёт наружу целиком, у фигур — пополам по контуру
  const stroke = (layer.shape_stroke_width ?? 0) * (layer.kind === 'text' ? 1 : 0.5);
  const shadow = layer.shape_shadow_on
    ? (layer.shape_shadow_blur ?? 24) * 2 +
      Math.max(Math.abs(layer.shape_shadow_x ?? 0), Math.abs(layer.shape_shadow_y ?? 12))
    : 0;
  return Math.ceil(Math.max(stroke, shadow) + 4);
}

function build_shape_path(layer: design_layer): Path2D {
  const w = Math.max(1, layer.w);
  const h = Math.max(1, layer.h);
  const kind = layer.shape ?? 'circle';
  const p = new Path2D();
  if (kind === 'rect') {
    const r = Math.max(0, Math.min(layer.shape_radius ?? 0, w / 2, h / 2));
    if (r > 0 && typeof p.roundRect === 'function') p.roundRect(0, 0, w, h, r);
    else p.rect(0, 0, w, h);
    return p;
  }
  if (kind === 'circle') {
    p.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    return p;
  }
  if (kind === 'triangle') {
    p.moveTo(w / 2, 0);
    p.lineTo(w, h);
    p.lineTo(0, h);
    p.closePath();
    return p;
  }
  if (kind === 'diamond') {
    p.moveTo(w / 2, 0);
    p.lineTo(w, h / 2);
    p.lineTo(w / 2, h);
    p.lineTo(0, h / 2);
    p.closePath();
    return p;
  }
  if (kind === 'hexagon') {
    for (let i = 0; i < 6; i += 1) {
      const a = ((-90 + i * 60) * Math.PI) / 180;
      const x = w / 2 + (w / 2) * Math.cos(a);
      const y = h / 2 + (h / 2) * Math.sin(a);
      if (i === 0) p.moveTo(x, y);
      else p.lineTo(x, y);
    }
    p.closePath();
    return p;
  }
  // 5-конечная звезда
  const outer = 0.5;
  const inner = 0.21;
  for (let i = 0; i < 10; i += 1) {
    const a = ((-90 + i * 36) * Math.PI) / 180;
    const r = i % 2 === 0 ? outer : inner;
    const x = w / 2 + w * r * Math.cos(a);
    const y = h / 2 + h * r * Math.sin(a);
    if (i === 0) p.moveTo(x, y);
    else p.lineTo(x, y);
  }
  p.closePath();
  return p;
}

export function draw_shape(
  ctx: CanvasRenderingContext2D,
  layer: design_layer,
  pattern_img: CanvasImageSource | null = null,
) {
  const w = Math.max(1, layer.w);
  const h = Math.max(1, layer.h);
  const path = build_shape_path(layer);
  const fill_kind = layer.shape_fill ?? 'solid';
  const stroke_w = Math.max(0, layer.shape_stroke_width ?? 0);

  let fill_style: string | CanvasGradient | CanvasPattern | null = null;
  if (fill_kind === 'solid') {
    fill_style = layer.color || '#FF6B6B';
  } else if (fill_kind === 'linear') {
    const a = ((layer.shape_fill_angle ?? 180) * Math.PI) / 180;
    const dx = Math.sin(a);
    const dy = -Math.cos(a);
    const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
    const g = ctx.createLinearGradient(w / 2 - dx * half, h / 2 - dy * half, w / 2 + dx * half, h / 2 + dy * half);
    g.addColorStop(0, layer.color || '#FF6B6B');
    g.addColorStop(1, layer.shape_fill_b || '#F04E45');
    fill_style = g;
  } else if (fill_kind === 'radial') {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w / 2, h / 2));
    g.addColorStop(0, layer.color || '#FF6B6B');
    g.addColorStop(1, layer.shape_fill_b || '#F04E45');
    fill_style = g;
  } else if (fill_kind === 'pattern') {
    if (pattern_img) {
      const pat = ctx.createPattern(pattern_img, 'repeat');
      if (pat) {
        const s = Math.max(0.05, layer.shape_pattern_scale ?? 1);
        if (typeof pat.setTransform === 'function') pat.setTransform(new DOMMatrix().scale(s, s));
        fill_style = pat;
      }
    } else {
      fill_style = layer.color || '#FF6B6B';
    }
  }

  // 1. заливка (+ внешняя тень, если есть заливка)
  if (fill_style) {
    ctx.save();
    if (layer.shape_shadow_on) {
      ctx.shadowColor = rgba(layer.shape_shadow_color || '#000000', layer.shape_shadow_opacity ?? 0.35);
      ctx.shadowBlur = layer.shape_shadow_blur ?? 24;
      ctx.shadowOffsetX = layer.shape_shadow_x ?? 0;
      ctx.shadowOffsetY = layer.shape_shadow_y ?? 12;
    }
    ctx.fillStyle = fill_style;
    ctx.fill(path);
    ctx.restore();
  }

  // 2. внутренняя тень
  if (layer.shape_inner_shadow_on) {
    const blur = layer.shape_inner_shadow_blur ?? 24;
    const ox = layer.shape_inner_shadow_x ?? 0;
    const oy = layer.shape_inner_shadow_y ?? 10;
    const pad = Math.max(w, h) + blur * 2 + Math.abs(ox) + Math.abs(oy) + 200;
    const inverted = new Path2D();
    inverted.rect(-pad, -pad, w + pad * 2, h + pad * 2);
    inverted.addPath(path);
    ctx.save();
    ctx.clip(path);
    ctx.shadowColor = rgba(layer.shape_inner_shadow_color || '#000000', layer.shape_inner_shadow_opacity ?? 0.35);
    ctx.shadowBlur = blur;
    ctx.shadowOffsetX = ox;
    ctx.shadowOffsetY = oy;
    ctx.fillStyle = '#000000';
    ctx.fill(inverted, 'evenodd');
    ctx.restore();
  }

  // 3. обводка (+ внешняя тень, если заливки нет)
  if (stroke_w > 0) {
    ctx.save();
    if (!fill_style && layer.shape_shadow_on) {
      ctx.shadowColor = rgba(layer.shape_shadow_color || '#000000', layer.shape_shadow_opacity ?? 0.35);
      ctx.shadowBlur = layer.shape_shadow_blur ?? 24;
      ctx.shadowOffsetX = layer.shape_shadow_x ?? 0;
      ctx.shadowOffsetY = layer.shape_shadow_y ?? 12;
    }
    ctx.strokeStyle = layer.shape_stroke_color || '#20181B';
    ctx.lineWidth = stroke_w;
    ctx.lineJoin = 'round';
    ctx.stroke(path);
    ctx.restore();
  }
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
    } else if (layer.kind === 'shape') {
      const bmp = layer.shape_fill === 'pattern' && layer.blob ? await load_bitmap(layer.blob) : null;
      draw_shape(ctx, layer, bmp);
      bmp?.close();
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
      const bmp = layer.shape_fill === 'pattern' && layer.blob ? await load_bitmap(layer.blob) : null;
      draw_text(ctx, layer, bmp);
      bmp?.close();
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

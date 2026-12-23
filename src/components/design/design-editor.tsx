'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  FONTS,
  HOLIDAY_LOGO_GIF,
  HOLIDAY_LOGO_PNG,
  HOLIDAY_LOGO_RATIO,
  LOGO_TEXT,
  SHAPES,
  SWATCHES,
  css_background,
  css_vignette,
  font_stack,
  is_holiday_logo,
  layer_label,
  make_layer,
  nearest_weight,
  size_label,
  uid,
  type design_bg,
  type design_doc,
  type design_layer,
  type logo_variant,
  type shape_fill_kind,
  type shape_kind,
} from '@/lib/design/model';
import { draw_shape, draw_text, ensure_font, fit_text, render_thumb, shape_pad } from '@/lib/design/render';
import { blob_url, get_doc, put_blob, put_doc, put_thumb } from '@/lib/design/store';
import ExportDialog from '@/components/design/export-dialog';

type menu_state = { x: number; y: number; layer_id: string | null; at: { x: number; y: number } };
type handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const HISTORY = 60;

export default function DesignEditor({ id, on_back }: { id: string; on_back: () => void }) {
  const [doc, set_doc] = useState<design_doc | null>(null);
  const [missing, set_missing] = useState(false);
  const [selected, set_selected] = useState<string | null>(null);
  const [editing, set_editing] = useState<string | null>(null);
  const [menu, set_menu] = useState<menu_state | null>(null);
  const [zoom, set_zoom] = useState<number | null>(null);
  const [fit, set_fit] = useState(0.3);
  const [guides, set_guides] = useState<{ v: number | null; h: number | null }>({ v: null, h: null });
  const [font_tick, set_font_tick] = useState(0);
  const [history_n, set_history_n] = useState({ past: 0, future: 0 });
  const [exporting, set_exporting] = useState(false);
  const [panel, set_panel] = useState(true);
  const [note, set_note] = useState('');
  const doc_ref = useRef<design_doc | null>(null);
  const opened = useRef<design_doc | null>(null);
  const past = useRef<design_doc[]>([]);
  const future = useRef<design_doc[]>([]);
  const stage_ref = useRef<HTMLDivElement>(null);
  const board_ref = useRef<HTMLDivElement>(null);
  const file_ref = useRef<HTMLInputElement>(null);
  const file_cb = useRef<((file: File) => void) | null>(null);

  const z = zoom ?? fit;

  const commit = useCallback((next: design_doc) => {
    doc_ref.current = next;
    set_doc(next);
  }, []);

  const refit_all = useCallback(() => {
    const current = doc_ref.current;
    if (!current) return;
    let changed = false;
    const layers = current.layers.map((layer) => {
      if (layer.kind === 'image' || layer.kind === 'qr' || layer.kind === 'shape' || is_holiday_logo(layer)) return layer;
      const size = fit_text(layer);
      if (Math.abs(size.w - layer.w) < 0.5 && Math.abs(size.h - layer.h) < 0.5) return layer;
      changed = true;
      return { ...layer, ...size };
    });
    if (changed) commit({ ...current, layers });
  }, [commit]);

  useEffect(() => {
    let live = true;
    void get_doc(id)
      .then(async (found) => {
        if (!live) return;
        if (!found) {
          set_missing(true);
          return;
        }
        await Promise.all(
          found.layers.filter((layer) => layer.kind === 'text' || layer.kind === 'logo').map(ensure_font),
        );
        if (!live) return;
        commit(found);
        refit_all();
        opened.current = doc_ref.current;
      })
      .catch(() => {
        if (live) set_missing(true);
      });
    return () => {
      live = false;
    };
  }, [id, commit, refit_all]);

  useEffect(() => {
    const on_done = () => {
      set_font_tick((n) => n + 1);
      refit_all();
    };
    document.fonts.addEventListener('loadingdone', on_done);
    return () => document.fonts.removeEventListener('loadingdone', on_done);
  }, [refit_all]);

  useEffect(() => {
    if (!doc || doc === opened.current) return;
    const save = window.setTimeout(() => {
      put_doc({ ...doc, updated: Date.now() })
        .then(() => set_note(''))
        .catch(() => set_note('не удалось сохранить — в браузере кончилось место'));
    }, 400);
    const thumb = window.setTimeout(() => {
      void render_thumb(doc)
        .then((blob) => put_thumb(doc.id, blob))
        .catch(() => undefined);
    }, 1500);
    return () => {
      window.clearTimeout(save);
      window.clearTimeout(thumb);
    };
  }, [doc]);

  useLayoutEffect(() => {
    const el = stage_ref.current;
    if (!el || !doc) return;
    const measure = () => {
      const next = Math.min((el.clientWidth - 64) / doc.w, (el.clientHeight - 64) / doc.h);
      set_fit(Math.max(0.02, Math.min(1, next)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [doc?.w, doc?.h, panel]); // eslint-disable-line react-hooks/exhaustive-deps

  function remember() {
    const current = doc_ref.current;
    if (!current) return;
    past.current.push(structuredClone(current));
    if (past.current.length > HISTORY) past.current.shift();
    future.current = [];
    set_history_n({ past: past.current.length, future: 0 });
  }

  function push_before(before: design_doc | null) {
    if (!before) return;
    past.current.push(before);
    if (past.current.length > HISTORY) past.current.shift();
    future.current = [];
    set_history_n({ past: past.current.length, future: 0 });
  }

  function undo() {
    const prev = past.current.pop();
    const current = doc_ref.current;
    if (!prev || !current) return;
    future.current.push(structuredClone(current));
    set_history_n({ past: past.current.length, future: future.current.length });
    commit(prev);
    set_editing(null);
    set_menu(null);
  }

  function redo() {
    const next = future.current.pop();
    const current = doc_ref.current;
    if (!next || !current) return;
    past.current.push(structuredClone(current));
    set_history_n({ past: past.current.length, future: future.current.length });
    commit(next);
    set_editing(null);
    set_menu(null);
  }

  function patch_layer(layer_id: string, partial: Partial<design_layer> | ((layer: design_layer) => Partial<design_layer>)) {
    const current = doc_ref.current;
    if (!current) return;
    commit({
      ...current,
      layers: current.layers.map((layer) => {
        if (layer.id !== layer_id) return layer;
        const next = { ...layer, ...(typeof partial === 'function' ? partial(layer) : partial) };
        return next.kind === 'image' || next.kind === 'qr' || next.kind === 'shape' || is_holiday_logo(next)
          ? next
          : { ...next, ...fit_text(next) };
      }),
    });
  }

  function patch_bg(partial: Partial<design_bg>) {
    const current = doc_ref.current;
    if (!current) return;
    commit({ ...current, bg: { ...current.bg, ...partial } });
  }

  function add_layer(layer: design_layer, center: { x: number; y: number }) {
    const current = doc_ref.current;
    if (!current) return;
    const sized =
      layer.kind === 'image' || layer.kind === 'qr' || layer.kind === 'shape' || is_holiday_logo(layer)
        ? layer
        : { ...layer, ...fit_text(layer) };
    const placed = { ...sized, x: Math.round(center.x - sized.w / 2), y: Math.round(center.y - sized.h / 2) };
    remember();
    commit({ ...current, layers: [...current.layers, placed] });
    set_selected(placed.id);
    set_menu(null);
    return placed;
  }

  function add_text(at: { x: number; y: number }) {
    const current = doc_ref.current;
    if (!current) return;
    const layer = make_layer({
      kind: 'text',
      text: 'текст',
      font: 'Nunito',
      weight: 800,
      size: Math.round(Math.min(current.w, current.h) / 10),
    });
    void ensure_font(layer).then(() => {
      const placed = add_layer(layer, at);
      if (placed) set_editing(placed.id);
    });
  }

  function add_logo(at: { x: number; y: number }) {
    const current = doc_ref.current;
    if (!current) return;
    const layer = make_layer({
      kind: 'logo',
      text: LOGO_TEXT,
      font: 'Fredoka',
      weight: 600,
      size: Math.round(Math.min(current.w, current.h) / 7),
      color: '#FF6B6B',
      line_height: 1,
    });
    void ensure_font(layer).then(() => add_layer(layer, at));
  }

  function add_qr(at: { x: number; y: number }) {
    const current = doc_ref.current;
    if (!current) return;
    const side = Math.round(Math.min(current.w, current.h) * 0.28);
    add_layer(
      make_layer({
        kind: 'qr',
        name: 'QR',
        text: 'https://yomoyo.su',
        color: '#20181B',
        qr_bg: '#FFFFFF',
        w: side,
        h: side,
      }),
      at,
    );
  }

  function add_shape(shape: shape_kind, at: { x: number; y: number }) {
    const current = doc_ref.current;
    if (!current) return;
    const side = Math.round(Math.min(current.w, current.h) * 0.3);
    add_layer(
      make_layer({
        kind: 'shape',
        shape,
        shape_radius: shape === 'rect' ? 24 : 0,
        shape_fill: 'solid',
        color: '#FF6B6B',
        shape_fill_b: '#F04E45',
        shape_fill_angle: 180,
        shape_pattern_scale: 1,
        shape_stroke_width: 0,
        shape_stroke_color: '#20181B',
        shape_shadow_on: false,
        shape_shadow_color: '#000000',
        shape_shadow_opacity: 0.35,
        shape_shadow_blur: 24,
        shape_shadow_x: 0,
        shape_shadow_y: 12,
        shape_inner_shadow_on: false,
        shape_inner_shadow_color: '#000000',
        shape_inner_shadow_opacity: 0.35,
        shape_inner_shadow_blur: 24,
        shape_inner_shadow_x: 0,
        shape_inner_shadow_y: 10,
        w: side,
        h: side,
      }),
      at,
    );
  }

  async function set_shape_pattern(layer_id: string, file: File) {
    try {
      const bmp = await createImageBitmap(file);
      bmp.close();
    } catch {
      set_note('эта картинка не читается — нужен PNG, JPEG или WebP');
      return;
    }
    const blob = await put_blob(file);
    remember();
    patch_layer(layer_id, { shape_fill: 'pattern', blob });
  }

  async function image_layer(file: File) {
    const current = doc_ref.current;
    if (!current) return null;
    let natural = { w: 0, h: 0 };
    try {
      const bmp = await createImageBitmap(file);
      natural = { w: bmp.width, h: bmp.height };
      bmp.close();
    } catch {
      set_note('эта картинка не читается — нужен PNG, JPEG или WebP');
      return null;
    }
    const blob = await put_blob(file);
    const k = Math.min(1, (current.w * 0.7) / natural.w, (current.h * 0.7) / natural.h);
    return { blob, w: Math.round(natural.w * k), h: Math.round(natural.h * k) };
  }

  async function add_image(file: File, at: { x: number; y: number }) {
    try {
      const made = await image_layer(file);
      if (!made) return;
      add_layer(make_layer({ kind: 'image', name: file.name.replace(/\.[^.]+$/, ''), ...made }), at);
    } catch {
      set_note('не хватило места в браузере для картинки');
    }
  }

  async function replace_image(layer_id: string, file: File) {
    try {
      const made = await image_layer(file);
      if (!made) return;
      remember();
      patch_layer(layer_id, (layer) => {
        const k = Math.sqrt((layer.w * layer.h) / (made.w * made.h));
        const w = Math.round(made.w * k);
        const h = Math.round(made.h * k);
        return { blob: made.blob, w, h, x: layer.x + (layer.w - w) / 2, y: layer.y + (layer.h - h) / 2 };
      });
    } catch {
      set_note('не хватило места в браузере для картинки');
    }
  }

  function pick_file(done: (file: File) => void) {
    file_cb.current = done;
    file_ref.current?.click();
  }

  function remove_layer(layer_id: string) {
    const current = doc_ref.current;
    if (!current) return;
    remember();
    commit({ ...current, layers: current.layers.filter((layer) => layer.id !== layer_id) });
    set_selected(null);
    set_editing(null);
    set_menu(null);
  }

  function duplicate_layer(layer_id: string) {
    const current = doc_ref.current;
    const layer = current?.layers.find((item) => item.id === layer_id);
    if (!current || !layer) return;
    const index = current.layers.indexOf(layer);
    const copy = { ...layer, id: uid(), x: layer.x + 24, y: layer.y + 24, locked: false };
    remember();
    const layers = [...current.layers];
    layers.splice(index + 1, 0, copy);
    commit({ ...current, layers });
    set_selected(copy.id);
    set_menu(null);
  }

  function move_layer(layer_id: string, to: number) {
    const current = doc_ref.current;
    if (!current) return;
    const from = current.layers.findIndex((layer) => layer.id === layer_id);
    if (from < 0) return;
    const target = Math.max(0, Math.min(current.layers.length - 1, to));
    if (target === from) return;
    remember();
    const layers = [...current.layers];
    const [item] = layers.splice(from, 1);
    layers.splice(target, 0, item);
    commit({ ...current, layers });
  }

  function to_doc(client_x: number, client_y: number) {
    const rect = board_ref.current?.getBoundingClientRect();
    const current = doc_ref.current;
    if (!rect || !current) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(current.w, (client_x - rect.left) / z)),
      y: Math.max(0, Math.min(current.h, (client_y - rect.top) / z)),
    };
  }

  function open_menu(client_x: number, client_y: number, layer_id: string | null) {
    set_menu({ x: client_x, y: client_y, layer_id, at: to_doc(client_x, client_y) });
    set_selected(layer_id);
    set_editing(null);
  }

  function center_at() {
    const current = doc_ref.current;
    return current ? { x: current.w / 2, y: current.h / 2 } : { x: 0, y: 0 };
  }

  function begin_move(event: React.PointerEvent, layer: design_layer) {
    if (event.button !== 0 || editing === layer.id) return;
    event.preventDefault();
    event.stopPropagation();
    set_selected(layer.id);
    set_editing(null);
    set_menu(null);
    const start = { x: event.clientX, y: event.clientY };
    const origin = { ...layer };
    const before = structuredClone(doc_ref.current);
    let moved = false;
    let held = false;
    const timer =
      event.pointerType === 'mouse'
        ? 0
        : window.setTimeout(() => {
            if (moved) return;
            held = true;
            open_menu(start.x, start.y, layer.id);
          }, 450);
    const move = (ev: PointerEvent) => {
      if (held) return;
      const dist = Math.hypot(ev.clientX - start.x, ev.clientY - start.y);
      if (!moved && dist < 3) return;
      if (timer) window.clearTimeout(timer);
      moved = true;
      const current = doc_ref.current;
      if (!current) return;
      const snapped = snap(
        { ...origin, x: origin.x + (ev.clientX - start.x) / z, y: origin.y + (ev.clientY - start.y) / z },
        current,
        ev.altKey ? 0 : 6 / z,
      );
      set_guides({ v: snapped.v, h: snapped.h });
      patch_layer(layer.id, { x: snapped.x, y: snapped.y });
    };
    const up = () => {
      if (timer) window.clearTimeout(timer);
      set_guides({ v: null, h: null });
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (moved) push_before(before);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  function begin_resize(event: React.PointerEvent, layer: design_layer, which: handle) {
    event.preventDefault();
    event.stopPropagation();
    const start = { x: event.clientX, y: event.clientY };
    const origin = { ...layer };
    const before = structuredClone(doc_ref.current);
    const sx = which.includes('e') ? 1 : which.includes('w') ? -1 : 0;
    const sy = which.includes('s') ? 1 : which.includes('n') ? -1 : 0;
    const corner = sx !== 0 && sy !== 0;
    const rad = (origin.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - start.x) / z;
      const dy = (ev.clientY - start.y) / z;
      const lx = dx * cos + dy * sin;
      const ly = -dx * sin + dy * cos;
      if (origin.kind === 'image' || origin.kind === 'shape') {
        let w = Math.max(8, origin.w + sx * lx);
        let h = Math.max(8, origin.h + sy * ly);
        if (corner && !ev.shiftKey) {
          const s = Math.max(w / origin.w, h / origin.h);
          w = Math.max(8, origin.w * s);
          h = Math.max(8, origin.h * s);
        }
        if (!sx) w = origin.w;
        if (!sy) h = origin.h;
        patch_layer(layer.id, { w, h, ...place(origin, sx, sy, w, h) });
        return;
      }
      if (corner && origin.kind === 'qr') {
        const s = Math.max((origin.w + sx * lx) / origin.w, (origin.h + sy * ly) / origin.h, 0.05);
        const side = Math.max(32, origin.w * s);
        patch_layer(layer.id, { w: side, h: side, ...place(origin, sx, sy, side, side) });
        return;
      }
      if (corner && is_holiday_logo(origin)) {
        const s = Math.max((origin.w + sx * lx) / origin.w, (origin.h + sy * ly) / origin.h, 0.05);
        const w = Math.max(24, origin.w * s);
        const h = w / HOLIDAY_LOGO_RATIO;
        patch_layer(layer.id, { w, h, ...place(origin, sx, sy, w, h) });
        return;
      }
      if (corner) {
        const s = Math.max((origin.w + sx * lx) / origin.w, (origin.h + sy * ly) / origin.h, 0.05);
        const next = { ...origin, size: Math.max(4, Math.round(origin.size * s * 10) / 10), w: origin.w * s };
        const size = fit_text(next);
        patch_layer(layer.id, { size: next.size, w: size.w, ...place(origin, sx, sy, size.w, size.h) });
        return;
      }
      if (!sx || origin.kind === 'logo' || origin.kind === 'qr') return;
      const w = Math.max(origin.size * 0.6, origin.w + sx * lx);
      const size = fit_text({ ...origin, text_mode: 'box', w });
      patch_layer(layer.id, { text_mode: 'box', w, ...place(origin, sx, 1, w, size.h) });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      push_before(before);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  function begin_rotate(event: React.PointerEvent, layer: design_layer) {
    event.preventDefault();
    event.stopPropagation();
    const rect = board_ref.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.left + (layer.x + layer.w / 2) * z;
    const cy = rect.top + (layer.y + layer.h / 2) * z;
    const a0 = Math.atan2(event.clientY - cy, event.clientX - cx);
    const rot0 = layer.rotation;
    const before = structuredClone(doc_ref.current);
    const move = (ev: PointerEvent) => {
      const a = Math.atan2(ev.clientY - cy, ev.clientX - cx);
      let deg = rot0 + ((a - a0) * 180) / Math.PI;
      deg = ((deg % 360) + 540) % 360 - 180;
      if (ev.shiftKey) deg = Math.round(deg / 15) * 15;
      else if (Math.abs(deg - Math.round(deg / 90) * 90) < 3) deg = Math.round(deg / 90) * 90;
      patch_layer(layer.id, { rotation: deg });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      push_before(before);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  function begin_board(event: React.PointerEvent) {
    if (event.button !== 0) return;
    set_selected(null);
    set_editing(null);
    set_menu(null);
    if (event.pointerType === 'mouse') return;
    const start = { x: event.clientX, y: event.clientY };
    const timer = window.setTimeout(() => open_menu(start.x, start.y, null), 450);
    const cancel = () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerup', cancel);
      window.removeEventListener('pointermove', far);
    };
    const far = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 8) cancel();
    };
    window.addEventListener('pointerup', cancel);
    window.addEventListener('pointermove', far);
  }

  function set_zoom_keep(next: number) {
    set_zoom(Math.max(0.02, Math.min(8, next)));
  }

  useEffect(() => {
    const el = stage_ref.current;
    if (!el) return;
    const on_wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      set_zoom((prev) => Math.max(0.02, Math.min(8, (prev ?? fit) * Math.exp(-e.deltaY * 0.01))));
    };
    el.addEventListener('wheel', on_wheel, { passive: false });
    return () => el.removeEventListener('wheel', on_wheel);
  }, [fit, doc === null]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    function on_key(e: KeyboardEvent) {
      const target = e.target;
      if (target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"]')) return;
      const current = doc_ref.current;
      if (!current) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && key === 'y') {
        e.preventDefault();
        redo();
      } else if (mod && key === 'd' && selected) {
        e.preventDefault();
        duplicate_layer(selected);
      } else if (mod && (key === '=' || key === '+')) {
        e.preventDefault();
        set_zoom_keep(z * 1.25);
      } else if (mod && key === '-') {
        e.preventDefault();
        set_zoom_keep(z / 1.25);
      } else if (mod && key === '0') {
        e.preventDefault();
        set_zoom(null);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selected) {
        e.preventDefault();
        remove_layer(selected);
      } else if (e.key === 'Escape') {
        set_menu(null);
        set_editing(null);
        set_selected(null);
      } else if (e.key === 'Enter' && selected) {
        const layer = current.layers.find((item) => item.id === selected);
        if (layer?.kind === 'text') {
          e.preventDefault();
          remember();
          set_editing(layer.id);
        }
      } else if (selected && e.key.startsWith('Arrow')) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        remember();
        patch_layer(selected, (layer) => ({ x: layer.x + dx, y: layer.y + dy }));
      }
    }
    function on_paste(e: ClipboardEvent) {
      const target = e.target;
      if (target instanceof HTMLElement && target.closest('input, textarea')) return;
      const file = [...(e.clipboardData?.files ?? [])].find((item) => item.type.startsWith('image/'));
      if (!file) return;
      e.preventDefault();
      void add_image(file, center_at());
    }
    window.addEventListener('keydown', on_key);
    window.addEventListener('paste', on_paste);
    return () => {
      window.removeEventListener('keydown', on_key);
      window.removeEventListener('paste', on_paste);
    };
  });

  async function leave() {
    const current = doc_ref.current;
    if (current && current !== opened.current) {
      try {
        await put_doc({ ...current, updated: Date.now() });
        await put_thumb(current.id, await render_thumb(current));
      } catch {
        /* последнее автосохранение уже записано */
      }
    }
    on_back();
  }

  if (missing) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 bg-[#eceae8] text-sm">
        <p>макет не найден в этом браузере</p>
        <button type="button" onClick={on_back} className="bg-[#20181b] px-4 py-2 text-white">
          к макетам
        </button>
      </div>
    );
  }

  if (!doc) return <div className="min-h-0 flex-1 bg-[#eceae8]" />;

  const selected_layer = doc.layers.find((layer) => layer.id === selected) ?? null;
  const editing_layer = editing ? doc.layers.find((layer) => layer.id === editing) ?? null : null;
  const menu_layer = menu?.layer_id ? doc.layers.find((layer) => layer.id === menu.layer_id) ?? null : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#eceae8] text-[#20181b]">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-black/10 bg-white px-3 text-sm">
        <button type="button" onClick={() => void leave()} className="shrink-0 text-neutral-500">
          ← макеты
        </button>
        <input
          value={doc.name}
          onChange={(e) => commit({ ...doc, name: e.target.value })}
          className="w-40 min-w-0 border border-transparent px-1.5 py-1 hover:border-neutral-200 focus:border-neutral-300"
        />
        <span className="hidden shrink-0 text-[11px] text-neutral-500 sm:inline">
          {size_label(doc)}
          {doc.mode === 'cmyk' ? ' · CMYK' : ' · RGB'}
        </span>
        {note ? <span className="truncate text-[11px] text-[#c24141]">{note}</span> : null}
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <button type="button" onClick={undo} disabled={!history_n.past} className="px-2 py-1 disabled:opacity-30" title="⌘Z">
            ↶
          </button>
          <button type="button" onClick={redo} disabled={!history_n.future} className="px-2 py-1 disabled:opacity-30" title="⇧⌘Z">
            ↷
          </button>
          <button type="button" onClick={() => set_zoom_keep(z / 1.25)} className="px-2 py-1" title="⌘−">
            −
          </button>
          <button type="button" onClick={() => set_zoom(null)} className="w-14 py-1 text-center text-xs" title="вписать · ⌘0">
            {Math.round(z * 100)}%
          </button>
          <button type="button" onClick={() => set_zoom_keep(z * 1.25)} className="px-2 py-1" title="⌘+">
            +
          </button>
          <button
            type="button"
            onClick={() => set_panel(!panel)}
            className={`px-2 py-1 ${panel ? 'text-[#20181b]' : 'text-neutral-400'}`}
          >
            слои
          </button>
          <button type="button" onClick={() => set_exporting(true)} className="bg-[#20181b] px-3 py-1.5 text-white">
            экспорт
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <div
          ref={stage_ref}
          className="relative min-h-0 min-w-0 flex-1 overflow-auto"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.pad) begin_board(e);
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            if ((e.target as HTMLElement).closest('[data-layer]')) return;
            open_menu(e.clientX, e.clientY, null);
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const files = [...e.dataTransfer.files].filter((item) => item.type.startsWith('image/'));
            const at = to_doc(e.clientX, e.clientY);
            for (const file of files) void add_image(file, at);
          }}
        >
          <div
            data-pad
            className="flex p-8"
            style={{ minWidth: '100%', minHeight: '100%', alignItems: 'safe center', justifyContent: 'safe center' }}
          >
            <div ref={board_ref} className="relative shrink-0 shadow-lg" style={{ width: doc.w * z, height: doc.h * z }}>
              <div
                className="absolute left-0 top-0 overflow-hidden"
                style={{
                  width: doc.w,
                  height: doc.h,
                  transform: `scale(${z})`,
                  transformOrigin: '0 0',
                  background: css_background(doc.bg),
                }}
                onPointerDown={(e) => {
                  if (!(e.target as HTMLElement).closest('[data-layer], textarea')) begin_board(e);
                }}
              >
                {doc.bg.vignette ? (
                  <div className="pointer-events-none absolute inset-0" style={{ background: css_vignette(doc.bg) }} />
                ) : null}
                {doc.layers.map((layer) =>
                  layer.hidden ? null : (
                    <LayerView
                      key={layer.id}
                      layer={layer}
                      zoom={z}
                      font_tick={font_tick}
                      editing={editing === layer.id}
                      on_pointer_down={(e) => begin_move(e, layer)}
                      on_context={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        open_menu(e.clientX, e.clientY, layer.id);
                      }}
                      on_double={() => {
                        if (layer.kind !== 'text') {
                          open_menu(window.innerWidth / 2 - 140, 80, layer.id);
                          return;
                        }
                        remember();
                        set_selected(layer.id);
                        set_editing(layer.id);
                      }}
                    />
                  ),
                )}
                {editing_layer ? (
                  <TextEditor
                    key={editing_layer.id}
                    layer={editing_layer}
                    on_text={(text) => patch_layer(editing_layer.id, { text })}
                    on_done={() => set_editing(null)}
                  />
                ) : null}
              </div>
              {guides.v != null ? (
                <div className="pointer-events-none absolute top-0 bottom-0 w-px bg-sky-500" style={{ left: guides.v * z }} />
              ) : null}
              {guides.h != null ? (
                <div className="pointer-events-none absolute left-0 right-0 h-px bg-sky-500" style={{ top: guides.h * z }} />
              ) : null}
              {selected_layer && !selected_layer.hidden ? (
                <Selection
                  layer={selected_layer}
                  zoom={z}
                  editing={editing === selected_layer.id}
                  on_resize={(e, which) => begin_resize(e, selected_layer, which)}
                  on_rotate={(e) => begin_rotate(e, selected_layer)}
                  on_remove={() => remove_layer(selected_layer.id)}
                  on_duplicate={() => duplicate_layer(selected_layer.id)}
                  on_flip={(axis) => {
                    remember();
                    patch_layer(selected_layer.id, (layer) =>
                      axis === 'x' ? { flip_x: !layer.flip_x } : { flip_y: !layer.flip_y },
                    );
                  }}
                />
              ) : null}
            </div>
          </div>
        </div>

        {panel ? (
          <LayersPanel
            doc={doc}
            selected={selected}
            on_select={(layer_id) => {
              set_selected(layer_id);
              set_editing(null);
            }}
            on_toggle={(layer_id, key) => {
              remember();
              patch_layer(layer_id, (layer) => ({ [key]: !layer[key] }));
              if (key === 'hidden' || key === 'locked') set_selected(null);
            }}
            on_rename={(layer_id, name) => {
              remember();
              patch_layer(layer_id, { name });
            }}
            on_move={move_layer}
            on_bg={(e) => open_menu(e.clientX - 300, e.clientY - 200, null)}
          />
        ) : null}
      </div>

      {menu ? (
        <ContextMenu
          menu={menu}
          doc={doc}
          layer={menu_layer}
          on_close={() => set_menu(null)}
          on_remember={remember}
          on_patch={(partial) => menu_layer && patch_layer(menu_layer.id, partial)}
          on_patch_bg={patch_bg}
          on_font={(family, weight) => {
            if (!menu_layer) return;
            const next = { font: family, weight: nearest_weight(family, weight) };
            patch_layer(menu_layer.id, next);
            void ensure_font({ ...menu_layer, ...next }).then(() => {
              set_font_tick((n) => n + 1);
              refit_all();
            });
          }}
          on_add_text={() => add_text(menu.at)}
          on_add_logo={() => add_logo(menu.at)}
          on_add_qr={() => add_qr(menu.at)}
          on_add_shape={(shape) => add_shape(shape, menu.at)}
          on_add_image={() => pick_file((file) => void add_image(file, menu.at))}
          on_replace={() => menu_layer && pick_file((file) => void replace_image(menu_layer.id, file))}
          on_upload_pattern={() => menu_layer && pick_file((file) => void set_shape_pattern(menu_layer.id, file))}
          on_duplicate={() => menu_layer && duplicate_layer(menu_layer.id)}
          on_remove={() => menu_layer && remove_layer(menu_layer.id)}
          on_order={(dir) => {
            if (!menu_layer) return;
            move_layer(menu_layer.id, dir > 0 ? doc.layers.length - 1 : 0);
          }}
          on_edit_text={() => {
            if (!menu_layer) return;
            remember();
            set_menu(null);
            set_selected(menu_layer.id);
            set_editing(menu_layer.id);
          }}
        />
      ) : null}

      {exporting ? <ExportDialog doc={doc} on_close={() => set_exporting(false)} /> : null}

      <input
        ref={file_ref}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          const done = file_cb.current;
          file_cb.current = null;
          if (file && done) done(file);
        }}
      />
    </div>
  );
}

/** держит противоположный край на месте с учётом поворота; ось с нулём остаётся по центру */
function place(origin: design_layer, sx: number, sy: number, w: number, h: number) {
  const rad = (origin.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cx = origin.x + origin.w / 2;
  const cy = origin.y + origin.h / 2;
  const ax = (-sx * origin.w) / 2;
  const ay = (-sy * origin.h) / 2;
  const awx = cx + ax * cos - ay * sin;
  const awy = cy + ax * sin + ay * cos;
  const ox = (sx * w) / 2;
  const oy = (sy * h) / 2;
  return { x: awx + ox * cos - oy * sin - w / 2, y: awy + ox * sin + oy * cos - h / 2 };
}

function snap(layer: design_layer, doc: design_doc, threshold: number) {
  const xs = [0, doc.w / 2, doc.w];
  const ys = [0, doc.h / 2, doc.h];
  for (const other of doc.layers) {
    if (other.id === layer.id || other.hidden) continue;
    xs.push(other.x, other.x + other.w / 2, other.x + other.w);
    ys.push(other.y, other.y + other.h / 2, other.y + other.h);
  }
  const x = snap_axis(layer.x, layer.w, xs, threshold);
  const y = snap_axis(layer.y, layer.h, ys, threshold);
  return { x: x.value, y: y.value, v: x.guide, h: y.guide };
}

function snap_axis(pos: number, size: number, guides: number[], threshold: number) {
  let best = { value: pos, guide: null as number | null, dist: threshold };
  for (const edge of [0, size / 2, size]) {
    for (const guide of guides) {
      const dist = Math.abs(pos + edge - guide);
      if (dist < best.dist) best = { value: guide - edge, guide, dist };
    }
  }
  return best;
}

function LayerView({
  layer,
  zoom,
  font_tick,
  editing,
  on_pointer_down,
  on_context,
  on_double,
}: {
  layer: design_layer;
  zoom: number;
  font_tick: number;
  editing: boolean;
  on_pointer_down: (e: React.PointerEvent) => void;
  on_context: (e: React.MouseEvent) => void;
  on_double: () => void;
}) {
  return (
    <div
      data-layer
      className={`absolute touch-none select-none ${layer.locked ? 'pointer-events-none' : ''}`}
      style={{
        left: layer.x,
        top: layer.y,
        width: layer.w,
        height: layer.h,
        opacity: layer.opacity,
        transform: `rotate(${layer.rotation}deg) scale(${layer.flip_x ? -1 : 1}, ${layer.flip_y ? -1 : 1})`,
        visibility: editing ? 'hidden' : undefined,
      }}
      onPointerDown={on_pointer_down}
      onContextMenu={on_context}
      onDoubleClick={(e) => {
        e.stopPropagation();
        on_double();
      }}
    >
      {layer.kind === 'image' ? (
        <BlobImage id={layer.blob} />
      ) : layer.kind === 'shape' ? (
        <ShapeCanvas layer={layer} zoom={zoom} />
      ) : layer.kind === 'qr' ? (
        <QrImage text={layer.text} color={layer.color} bg={layer.qr_bg ?? '#FFFFFF'} />
      ) : is_holiday_logo(layer) ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={layer.logo_variant === 'holiday_gif' ? HOLIDAY_LOGO_GIF : HOLIDAY_LOGO_PNG}
          alt=""
          draggable={false}
          className="pointer-events-none h-full w-full select-none object-contain"
        />
      ) : (
        <TextCanvas layer={layer} zoom={zoom} font_tick={font_tick} />
      )}
    </div>
  );
}

function ShapeCanvas({ layer, zoom }: { layer: design_layer; zoom: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [pattern_img, set_pattern_img] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    if (layer.shape_fill !== 'pattern' || !layer.blob) {
      set_pattern_img(null);
      return;
    }
    let live = true;
    void blob_url(layer.blob).then((url) => {
      if (!live || !url) return;
      const img = new Image();
      img.onload = () => {
        if (live) set_pattern_img(img);
      };
      img.src = url;
    });
    return () => {
      live = false;
    };
  }, [layer.shape_fill, layer.blob]);

  const pad = shape_pad(layer);

  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const scale = Math.max(0.25, Math.min(2, zoom * dpr));
    const total_w = layer.w + pad * 2;
    const total_h = layer.h + pad * 2;
    canvas.width = Math.max(1, Math.round(total_w * scale));
    canvas.height = Math.max(1, Math.round(total_h * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, total_w, total_h);
    ctx.translate(pad, pad);
    draw_shape(ctx, layer, pattern_img);
  }, [layer, zoom, pad, pattern_img]);

  return (
    <canvas
      ref={ref}
      className="pointer-events-none absolute select-none"
      style={{ left: -pad, top: -pad, width: layer.w + pad * 2, height: layer.h + pad * 2 }}
    />
  );
}

function BlobImage({ id }: { id: string }) {
  const [src, set_src] = useState('');
  useEffect(() => {
    let live = true;
    void blob_url(id).then((url) => {
      if (live) set_src(url);
    });
    return () => {
      live = false;
    };
  }, [id]);
  if (!src) return <div className="h-full w-full bg-black/5" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" draggable={false} className="block h-full w-full" style={{ objectFit: 'fill' }} />;
}

function QrImage({ text, color, bg }: { text: string; color: string; bg: string }) {
  const [src, set_src] = useState('');
  useEffect(() => {
    let live = true;
    void QRCode.toDataURL(text || 'https://yomoyo.su', {
      margin: 1,
      width: 512,
      color: { dark: color || '#20181B', light: bg || '#FFFFFF' },
    })
      .then((url) => {
        if (live) set_src(url);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [text, color, bg]);
  if (!src) return <div className="h-full w-full bg-black/5" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" draggable={false} className="pointer-events-none block h-full w-full select-none object-contain" />;
}

function TextCanvas({ layer, zoom, font_tick }: { layer: design_layer; zoom: number; font_tick: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [pattern_img, set_pattern_img] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    if (layer.shape_fill !== 'pattern' || !layer.blob) {
      set_pattern_img(null);
      return;
    }
    let live = true;
    void blob_url(layer.blob).then((url) => {
      if (!live || !url) return;
      const img = new Image();
      img.onload = () => {
        if (live) set_pattern_img(img);
      };
      img.src = url;
    });
    return () => {
      live = false;
    };
  }, [layer.shape_fill, layer.blob]);

  const pad = Math.max(Math.ceil(layer.size * 0.6), shape_pad(layer));
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const k = Math.max(0.1, Math.min(3, zoom * (window.devicePixelRatio || 1)));
    canvas.width = Math.ceil((layer.w + pad * 2) * k);
    canvas.height = Math.ceil((layer.h + pad * 2) * k);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(k, 0, 0, k, pad * k, pad * k);
    ctx.clearRect(-pad, -pad, layer.w + pad * 2, layer.h + pad * 2);
    draw_text(ctx, layer, pattern_img);
  }, [layer, zoom, font_tick, pad, pattern_img]);
  return (
    <canvas
      ref={ref}
      className="pointer-events-none absolute"
      style={{ left: -pad, top: -pad, width: layer.w + pad * 2, height: layer.h + pad * 2 }}
    />
  );
}

function TextEditor({
  layer,
  on_text,
  on_done,
}: {
  layer: design_layer;
  on_text: (text: string) => void;
  on_done: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.select();
  }, []);
  const box = layer.text_mode === 'box';
  return (
    <textarea
      ref={ref}
      value={layer.text}
      spellCheck={false}
      onChange={(e) => on_text(e.target.value)}
      onBlur={on_done}
      onKeyDown={(e) => {
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute resize-none overflow-hidden border-0 bg-transparent p-0 outline-none"
      style={{
        left: layer.x,
        top: layer.y,
        width: box ? layer.w : layer.w + layer.size,
        height: layer.h + layer.size,
        transform: `rotate(${layer.rotation}deg)`,
        transformOrigin: `${layer.w / 2}px ${layer.h / 2}px`,
        fontFamily: font_stack(layer.font),
        WebkitTextStroke: layer.font === 'Comic CAT' ? '0.035em currentColor' : undefined,
        paintOrder: layer.font === 'Comic CAT' ? 'stroke fill' : undefined,
        fontWeight: layer.weight,
        fontSize: layer.size,
        lineHeight: layer.line_height,
        letterSpacing: `${layer.tracking / 1000}em`,
        color: layer.color,
        caretColor: '#0039A6',
        textAlign: layer.align,
        whiteSpace: box ? 'pre-wrap' : 'pre',
        overflowWrap: box ? 'anywhere' : 'normal',
        outline: '1px dashed rgba(0,57,166,0.6)',
      }}
    />
  );
}

function Selection({
  layer,
  zoom,
  editing,
  on_resize,
  on_rotate,
  on_remove,
  on_duplicate,
  on_flip,
}: {
  layer: design_layer;
  zoom: number;
  editing: boolean;
  on_resize: (e: React.PointerEvent, which: handle) => void;
  on_rotate: (e: React.PointerEvent) => void;
  on_remove: () => void;
  on_duplicate: () => void;
  on_flip: (axis: 'x' | 'y') => void;
}) {
  const w = layer.w * zoom;
  const h = layer.h * zoom;
  const handles: handle[] =
    layer.kind === 'image' || layer.kind === 'shape'
      ? ['nw', 'ne', 'sw', 'se', 'n', 's', 'e', 'w']
      : layer.kind === 'text'
        ? ['nw', 'ne', 'sw', 'se', 'e', 'w']
        : ['nw', 'ne', 'sw', 'se'];
  return (
    <div
      className="pointer-events-none absolute"
      style={{
        left: layer.x * zoom,
        top: layer.y * zoom,
        width: w,
        height: h,
        transform: `rotate(${layer.rotation}deg)`,
        outline: '1.5px solid #0039A6',
      }}
    >
      {editing || layer.locked ? null : (
        <>
          <div className="absolute left-1/2 top-0 h-6 w-px -translate-x-1/2 -translate-y-full bg-[#0039A6]" />
          <div
            onPointerDown={on_rotate}
            title="поворот, shift — по 15°"
            className="pointer-events-auto absolute left-1/2 h-4 w-4 -translate-x-1/2 cursor-grab rounded-full border-[1.5px] border-[#0039A6] bg-white"
            style={{ top: -32 }}
          />
          {handles.map((which) => {
            const left = which.includes('w') ? 0 : which.includes('e') ? w : w / 2;
            const top = which.includes('n') ? 0 : which.includes('s') ? h : h / 2;
            const side = which.length === 1;
            return (
              <div
                key={which}
                onPointerDown={(e) => on_resize(e, which)}
                className="pointer-events-auto absolute border-[1.5px] border-[#0039A6] bg-white"
                style={{
                  left,
                  top,
                  width: side && (which === 'e' || which === 'w') ? 6 : side ? 14 : 10,
                  height: side && (which === 'n' || which === 's') ? 6 : side ? 14 : 10,
                  transform: 'translate(-50%, -50%)',
                  cursor: cursor_for(which, layer.rotation),
                }}
              />
            );
          })}
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={on_remove}
            title="удалить"
            className="pointer-events-auto absolute flex h-5 w-5 items-center justify-center rounded-full bg-[#c24141] text-[11px] leading-none text-white"
            style={{ left: w + 8, top: -22 }}
          >
            ✕
          </button>
          <div
            className="pointer-events-auto absolute left-1/2 flex -translate-x-1/2 gap-px bg-[#0039A6] p-px text-[11px] text-[#0039A6] shadow"
            style={{ top: h + 12 }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button type="button" onClick={on_duplicate} className="bg-white px-2 py-1" title="дублировать · ⌘D">
              дубль
            </button>
            <button type="button" onClick={() => on_flip('x')} className="bg-white px-2 py-1" title="отразить по горизонтали">
              ⇋
            </button>
            <button type="button" onClick={() => on_flip('y')} className="bg-white px-2 py-1" title="отразить по вертикали">
              ⇵
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function cursor_for(which: handle, rotation: number) {
  const angles: Record<handle, number> = { n: 0, ne: 45, e: 90, se: 135, s: 180, sw: 225, w: 270, nw: 315 };
  const a = (((angles[which] + rotation) % 180) + 180) % 180;
  if (a < 22.5 || a >= 157.5) return 'ns-resize';
  if (a < 67.5) return 'nesw-resize';
  if (a < 112.5) return 'ew-resize';
  return 'nwse-resize';
}

function LayersPanel({
  doc,
  selected,
  on_select,
  on_toggle,
  on_rename,
  on_move,
  on_bg,
}: {
  doc: design_doc;
  selected: string | null;
  on_select: (id: string) => void;
  on_toggle: (id: string, key: 'hidden' | 'locked') => void;
  on_rename: (id: string, name: string) => void;
  on_move: (id: string, to: number) => void;
  on_bg: (e: React.MouseEvent) => void;
}) {
  const [renaming, set_renaming] = useState<string | null>(null);
  const [drag, set_drag] = useState<string | null>(null);
  const [over, set_over] = useState<number | null>(null);
  const rows = [...doc.layers].reverse();
  return (
    <aside className="flex w-60 shrink-0 flex-col border-l border-black/10 bg-white text-sm">
      <p className="px-3 pt-3 pb-2 text-[11px] uppercase tracking-wide text-neutral-500">слои</p>
      <div className="min-h-0 flex-1 overflow-auto">
        {rows.length ? null : <p className="px-3 text-[11px] text-neutral-400">правая кнопка по холсту — добавить</p>}
        {rows.map((layer, row) => {
          const index = doc.layers.length - 1 - row;
          return (
            <div
              key={layer.id}
              draggable={renaming !== layer.id}
              onDragStart={(e) => {
                set_drag(layer.id);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => {
                if (!drag) return;
                e.preventDefault();
                set_over(index);
              }}
              onDragEnd={() => {
                set_drag(null);
                set_over(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (drag) on_move(drag, index);
                set_drag(null);
                set_over(null);
              }}
              onClick={() => on_select(layer.id)}
              className={`flex cursor-default items-center gap-2 border-t px-3 py-1.5 ${
                over === index && drag !== layer.id ? 'border-[#0039A6]' : 'border-transparent'
              } ${selected === layer.id ? 'bg-[#0039A6]/10' : 'hover:bg-neutral-50'} ${layer.hidden ? 'opacity-40' : ''}`}
            >
              <span className="w-4 shrink-0 text-center text-[11px] text-neutral-500">
                {layer.kind === 'image'
                  ? '▣'
                  : layer.kind === 'logo'
                    ? 'Y'
                    : layer.kind === 'qr'
                      ? '⊞'
                      : layer.kind === 'shape'
                        ? (SHAPES.find((s) => s.id === layer.shape)?.icon ?? '●')
                        : 'T'}
              </span>
              {renaming === layer.id ? (
                <input
                  autoFocus
                  defaultValue={layer_label(layer)}
                  onClick={(e) => e.stopPropagation()}
                  onBlur={(e) => {
                    on_rename(layer.id, e.target.value.trim());
                    set_renaming(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    if (e.key === 'Escape') set_renaming(null);
                  }}
                  className="min-w-0 flex-1 border border-neutral-300 px-1"
                />
              ) : (
                <span className="min-w-0 flex-1 truncate" onDoubleClick={() => set_renaming(layer.id)}>
                  {layer_label(layer)}
                </span>
              )}
              <button
                type="button"
                title={layer.hidden ? 'показать' : 'скрыть'}
                onClick={(e) => {
                  e.stopPropagation();
                  on_toggle(layer.id, 'hidden');
                }}
                className="text-[11px] text-neutral-500"
              >
                {layer.hidden ? '◌' : '●'}
              </button>
              <button
                type="button"
                title={layer.locked ? 'открепить' : 'закрепить'}
                onClick={(e) => {
                  e.stopPropagation();
                  on_toggle(layer.id, 'locked');
                }}
                className={`text-[11px] ${layer.locked ? 'text-[#20181b]' : 'text-neutral-300'}`}
              >
                {layer.locked ? '🔒' : '🔓'}
              </button>
            </div>
          );
        })}
      </div>
      <button
        type="button"
        onClick={on_bg}
        className="flex items-center gap-2 border-t border-black/10 px-3 py-2 text-left hover:bg-neutral-50"
      >
        <span className="h-4 w-4 shrink-0 border border-black/10" style={{ background: css_background(doc.bg) }} />
        фон
      </button>
    </aside>
  );
}

function ContextMenu({
  menu,
  doc,
  layer,
  on_close,
  on_remember,
  on_patch,
  on_patch_bg,
  on_font,
  on_add_text,
  on_add_logo,
  on_add_qr,
  on_add_shape,
  on_add_image,
  on_replace,
  on_upload_pattern,
  on_duplicate,
  on_remove,
  on_order,
  on_edit_text,
}: {
  menu: menu_state;
  doc: design_doc;
  layer: design_layer | null;
  on_close: () => void;
  on_remember: () => void;
  on_patch: (partial: Partial<design_layer>) => void;
  on_patch_bg: (partial: Partial<design_bg>) => void;
  on_font: (family: string, weight: number) => void;
  on_add_text: () => void;
  on_add_logo: () => void;
  on_add_qr: () => void;
  on_add_shape: (shape: shape_kind) => void;
  on_add_image: () => void;
  on_replace: () => void;
  on_upload_pattern: () => void;
  on_duplicate: () => void;
  on_remove: () => void;
  on_order: (dir: number) => void;
  on_edit_text: () => void;
}) {
  const remembered = useRef(false);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, set_pos] = useState({ left: menu.x, top: menu.y });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const left = Math.max(8, Math.min(menu.x, window.innerWidth - el.offsetWidth - 8));
    const top = Math.max(8, Math.min(menu.y, window.innerHeight - el.offsetHeight - 8));
    set_pos({ left, top });
  }, [menu.x, menu.y, layer?.kind]);

  function once() {
    if (remembered.current) return;
    on_remember();
    remembered.current = true;
  }
  const edit = (partial: Partial<design_layer>) => {
    once();
    on_patch(partial);
  };
  const edit_bg = (partial: Partial<design_bg>) => {
    once();
    on_patch_bg(partial);
  };

  const text_like = layer && (layer.kind === 'text' || layer.kind === 'logo');
  const weights = layer ? FONTS.find((item) => item.family === layer.font)?.weights ?? [400, 700] : [];

  return (
    <>
      <div
        className="fixed inset-0 z-[70]"
        onPointerDown={on_close}
        onContextMenu={(e) => {
          e.preventDefault();
          on_close();
        }}
      />
      <div
        ref={ref}
        className="fixed z-[80] flex max-h-[calc(100dvh-16px)] w-[280px] flex-col gap-3 overflow-auto bg-white p-3 text-sm text-[#20181b] shadow-xl"
        style={pos}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className="flex items-center justify-between">
          <p className="font-heading-soft">{layer ? layer_label(layer) : 'холст'}</p>
          <button type="button" onClick={on_close} className="text-[11px] text-neutral-400">
            закрыть
          </button>
        </div>

        {!layer ? (
          <>
            <div className="grid grid-cols-2 gap-1">
              <MenuButton label="текст" onClick={on_add_text} />
              <MenuButton label="картинка" onClick={on_add_image} />
              <MenuButton label="логотип" onClick={on_add_logo} />
              <MenuButton label="QR" onClick={on_add_qr} />
            </div>
            <Section title="фигура">
              <div className="grid grid-cols-3 gap-1">
                {SHAPES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => on_add_shape(s.id)}
                    title={s.label}
                    className="flex items-center justify-center gap-1 bg-neutral-100 px-1.5 py-1.5 text-[11px] text-[#20181b] hover:bg-neutral-200"
                  >
                    <span>{s.icon}</span>
                    <span className="truncate">{s.label}</span>
                  </button>
                ))}
              </div>
            </Section>
            <Section title="фон">
              <Segmented
                value={doc.bg.kind}
                options={[
                  ['solid', 'цвет'],
                  ['linear', 'линейный'],
                  ['radial', 'радиальный'],
                ]}
                onChange={(kind) => edit_bg({ kind })}
              />
              <ColorRow label={doc.bg.kind === 'solid' ? 'цвет' : 'первый цвет'} value={doc.bg.a} onChange={(a) => edit_bg({ a })} />
              {doc.bg.kind !== 'solid' ? (
                <>
                  <ColorRow label="второй цвет" value={doc.bg.b} onChange={(b) => edit_bg({ b })} />
                  <button
                    type="button"
                    className="self-start text-[11px] text-neutral-500"
                    onClick={() => edit_bg({ a: doc.bg.b, b: doc.bg.a })}
                  >
                    поменять местами
                  </button>
                </>
              ) : null}
              {doc.bg.kind === 'linear' ? (
                <Slider label="угол" value={doc.bg.angle} min={0} max={360} step={5} suffix="°" onChange={(angle) => edit_bg({ angle })} />
              ) : null}
            </Section>
            <Section title="виньетка">
              <Slider
                label="сила"
                value={Math.round(doc.bg.vignette * 100)}
                min={0}
                max={100}
                suffix="%"
                onChange={(v) => edit_bg({ vignette: v / 100 })}
              />
              {doc.bg.vignette ? (
                <ColorRow label="цвет" value={doc.bg.vignette_color} onChange={(vignette_color) => edit_bg({ vignette_color })} />
              ) : null}
            </Section>
          </>
        ) : null}

        {layer?.kind === 'text' ? (
          <>
            <MenuButton label="редактировать текст" onClick={on_edit_text} />
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-neutral-500">шрифт</span>
              <select
                value={layer.font}
                onChange={(e) => {
                  once();
                  on_font(e.target.value, layer.weight);
                }}
                className="border border-neutral-200 px-2 py-1.5"
                style={{ fontFamily: font_stack(layer.font) }}
              >
                {FONTS.map((item) => (
                  <option key={item.family} value={item.family} style={{ fontFamily: font_stack(item.family) }}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap gap-1">
              {weights.map((weight) => (
                <button
                  key={weight}
                  type="button"
                  onClick={() => {
                    once();
                    on_font(layer.font, weight);
                  }}
                  className={`min-w-10 flex-1 py-1 text-xs ${layer.weight === weight ? 'bg-[#20181b] text-white' : 'bg-neutral-100'}`}
                  style={{ fontFamily: font_stack(layer.font), fontWeight: weight }}
                >
                  {weight}
                </button>
              ))}
            </div>
          </>
        ) : null}

        {layer?.kind === 'shape' ? (
          <Section title="фигура">
            <div className="grid grid-cols-3 gap-1">
              {SHAPES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => edit({ shape: s.id })}
                  title={s.label}
                  className={`flex items-center justify-center gap-1 px-1.5 py-1 text-[11px] ${
                    (layer.shape ?? 'circle') === s.id
                      ? 'bg-[#20181b] text-white'
                      : 'bg-neutral-100 text-[#20181b] hover:bg-neutral-200'
                  }`}
                >
                  <span>{s.icon}</span>
                  <span className="truncate">{s.label}</span>
                </button>
              ))}
            </div>
            {(layer.shape ?? 'circle') === 'rect' ? (
              <Slider
                label="скругление"
                value={Math.round(layer.shape_radius ?? 0)}
                min={0}
                max={Math.round(Math.min(layer.w, layer.h) / 2)}
                suffix="px"
                onChange={(shape_radius) => edit({ shape_radius })}
              />
            ) : null}
          </Section>
        ) : null}

        {layer && (layer.kind === 'shape' || layer.kind === 'text' || (layer.kind === 'logo' && !is_holiday_logo(layer))) ? (
          <>
            <Section title="заливка">
              <Segmented<shape_fill_kind>
                value={layer.shape_fill ?? 'solid'}
                options={[
                  ['none', 'нет'],
                  ['solid', 'цвет'],
                  ['linear', 'лин.'],
                  ['radial', 'рад.'],
                  ['pattern', 'паттерн'],
                ]}
                onChange={(shape_fill) => edit({ shape_fill })}
              />
              {(layer.shape_fill ?? 'solid') === 'solid' ? (
                <ColorRow label="цвет" value={layer.color} onChange={(color) => edit({ color })} />
              ) : null}
              {layer.shape_fill === 'linear' || layer.shape_fill === 'radial' ? (
                <>
                  <ColorRow label="первый цвет" value={layer.color} onChange={(color) => edit({ color })} />
                  <ColorRow
                    label="второй цвет"
                    value={layer.shape_fill_b || '#F04E45'}
                    onChange={(shape_fill_b) => edit({ shape_fill_b })}
                  />
                  <button
                    type="button"
                    className="self-start text-[11px] text-neutral-500"
                    onClick={() => edit({ color: layer.shape_fill_b || '#F04E45', shape_fill_b: layer.color })}
                  >
                    поменять местами
                  </button>
                  {layer.shape_fill === 'linear' ? (
                    <Slider
                      label="угол"
                      value={layer.shape_fill_angle ?? 180}
                      min={0}
                      max={360}
                      step={5}
                      suffix="°"
                      onChange={(shape_fill_angle) => edit({ shape_fill_angle })}
                    />
                  ) : null}
                </>
              ) : null}
              {layer.shape_fill === 'pattern' ? (
                <>
                  <MenuButton label={layer.blob ? 'заменить паттерн' : 'загрузить паттерн'} onClick={on_upload_pattern} />
                  <Slider
                    label="масштаб"
                    value={Math.round((layer.shape_pattern_scale ?? 1) * 100)}
                    min={10}
                    max={300}
                    step={5}
                    suffix="%"
                    onChange={(v) => edit({ shape_pattern_scale: v / 100 })}
                  />
                </>
              ) : null}
            </Section>

            <Section title="обводка">
              <Slider
                label={layer?.kind === 'text' ? 'толщина (снаружи)' : 'толщина'}
                value={Math.round(layer.shape_stroke_width ?? 0)}
                min={0}
                max={100}
                suffix="px"
                onChange={(shape_stroke_width) => edit({ shape_stroke_width })}
              />
              {(layer.shape_stroke_width ?? 0) > 0 ? (
                <ColorRow
                  label="цвет обводки"
                  value={layer.shape_stroke_color || '#20181B'}
                  onChange={(shape_stroke_color) => edit({ shape_stroke_color })}
                />
              ) : null}
            </Section>

            <Section title="внешняя тень">
              <label className="flex cursor-pointer items-center justify-between gap-2 text-[11px] text-neutral-600">
                <span>включить</span>
                <input
                  type="checkbox"
                  checked={Boolean(layer.shape_shadow_on)}
                  onChange={(e) => edit({ shape_shadow_on: e.target.checked })}
                  className="accent-[#20181b]"
                />
              </label>
              {layer.shape_shadow_on ? (
                <>
                  <ColorRow
                    label="цвет"
                    value={layer.shape_shadow_color || '#000000'}
                    onChange={(shape_shadow_color) => edit({ shape_shadow_color })}
                  />
                  <Slider
                    label="сила"
                    value={Math.round((layer.shape_shadow_opacity ?? 0.35) * 100)}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(v) => edit({ shape_shadow_opacity: v / 100 })}
                  />
                  <Slider
                    label="размытие"
                    value={Math.round(layer.shape_shadow_blur ?? 24)}
                    min={0}
                    max={150}
                    suffix="px"
                    onChange={(shape_shadow_blur) => edit({ shape_shadow_blur })}
                  />
                  <Slider
                    label="смещение X"
                    value={Math.round(layer.shape_shadow_x ?? 0)}
                    min={-100}
                    max={100}
                    suffix="px"
                    onChange={(shape_shadow_x) => edit({ shape_shadow_x })}
                  />
                  <Slider
                    label="смещение Y"
                    value={Math.round(layer.shape_shadow_y ?? 12)}
                    min={-100}
                    max={100}
                    suffix="px"
                    onChange={(shape_shadow_y) => edit({ shape_shadow_y })}
                  />
                </>
              ) : null}
            </Section>

            <Section title="внутренняя тень">
              <label className="flex cursor-pointer items-center justify-between gap-2 text-[11px] text-neutral-600">
                <span>включить</span>
                <input
                  type="checkbox"
                  checked={Boolean(layer.shape_inner_shadow_on)}
                  onChange={(e) => edit({ shape_inner_shadow_on: e.target.checked })}
                  className="accent-[#20181b]"
                />
              </label>
              {layer.shape_inner_shadow_on ? (
                <>
                  <ColorRow
                    label="цвет"
                    value={layer.shape_inner_shadow_color || '#000000'}
                    onChange={(shape_inner_shadow_color) => edit({ shape_inner_shadow_color })}
                  />
                  <Slider
                    label="сила"
                    value={Math.round((layer.shape_inner_shadow_opacity ?? 0.35) * 100)}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(v) => edit({ shape_inner_shadow_opacity: v / 100 })}
                  />
                  <Slider
                    label="размытие"
                    value={Math.round(layer.shape_inner_shadow_blur ?? 24)}
                    min={0}
                    max={150}
                    suffix="px"
                    onChange={(shape_inner_shadow_blur) => edit({ shape_inner_shadow_blur })}
                  />
                  <Slider
                    label="смещение X"
                    value={Math.round(layer.shape_inner_shadow_x ?? 0)}
                    min={-100}
                    max={100}
                    suffix="px"
                    onChange={(shape_inner_shadow_x) => edit({ shape_inner_shadow_x })}
                  />
                  <Slider
                    label="смещение Y"
                    value={Math.round(layer.shape_inner_shadow_y ?? 10)}
                    min={-100}
                    max={100}
                    suffix="px"
                    onChange={(shape_inner_shadow_y) => edit({ shape_inner_shadow_y })}
                  />
                </>
              ) : null}
            </Section>
          </>
        ) : null}

        {layer?.kind === 'qr' ? (
          <Section title="QR-код">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-neutral-500">ссылка или текст</span>
              <input
                type="text"
                value={layer.text}
                onChange={(e) => edit({ text: e.target.value })}
                placeholder="https://yomoyo.su"
                className="border border-neutral-200 px-2 py-1 text-xs"
              />
            </label>
            <NumberRow
              label="размер"
              value={Math.round(layer.w)}
              min={32}
              max={4000}
              suffix="px"
              onChange={(side) =>
                edit({ w: side, h: side, x: layer.x + (layer.w - side) / 2, y: layer.y + (layer.h - side) / 2 })
              }
            />
            <ColorRow label="цвет" value={layer.color} onChange={(color) => edit({ color })} />
            <Segmented
              value={layer.qr_bg === '#00000000' ? 'transparent' : 'white'}
              options={[
                ['white', 'белый фон'],
                ['transparent', 'прозрачный'],
              ]}
              onChange={(v) => edit({ qr_bg: v === 'transparent' ? '#00000000' : '#FFFFFF' })}
            />
          </Section>
        ) : null}

        {layer?.kind === 'logo' ? (
          <Section title="вид лого">
            <Segmented<logo_variant>
              value={layer.logo_variant ?? 'default'}
              options={[
                ['default', 'обычный'],
                ['holiday', 'новогодний'],
                ['holiday_gif', 'новогодний GIF'],
              ]}
              onChange={(logo_variant) => {
                if (logo_variant === 'default') {
                  edit({ logo_variant });
                } else {
                  const w = Math.max(layer.w, 240);
                  const h = Math.round(w / HOLIDAY_LOGO_RATIO);
                  edit({ logo_variant, w, h });
                }
              }}
            />
          </Section>
        ) : null}

        {layer && is_holiday_logo(layer) ? (
          <NumberRow
            label="ширина"
            value={Math.round(layer.w)}
            min={24}
            max={4000}
            suffix="px"
            onChange={(w) => {
              const h = w / HOLIDAY_LOGO_RATIO;
              edit({ w, h, x: layer.x + (layer.w - w) / 2, y: layer.y + (layer.h - h) / 2 });
            }}
          />
        ) : null}

        {text_like && !is_holiday_logo(layer) ? (
          <>
            <NumberRow label="размер" value={layer.size} min={4} max={2000} suffix="px" onChange={(size) => edit({ size })} />
            <ColorRow label="цвет" value={layer.color} onChange={(color) => edit({ color })} />
          </>
        ) : null}

        {layer?.kind === 'text' ? (
          <>
            <Slider
              label="межстрочный"
              value={Math.round(layer.line_height * 100) / 100}
              min={0.6}
              max={2.5}
              step={0.05}
              onChange={(line_height) => edit({ line_height })}
            />
            <Slider label="межбуквенный" value={layer.tracking} min={-150} max={800} step={10} onChange={(tracking) => edit({ tracking })} />
            <Segmented
              value={layer.align}
              options={[
                ['left', 'лево'],
                ['center', 'центр'],
                ['right', 'право'],
              ]}
              onChange={(align) => edit({ align })}
            />
            <div className="flex flex-col gap-1">
              <Segmented
                value={layer.text_mode}
                options={[
                  ['line', 'строка'],
                  ['box', 'абзац'],
                ]}
                onChange={(text_mode) => edit({ text_mode })}
              />
              <p className="text-[11px] leading-snug text-neutral-500">
                {layer.text_mode === 'line'
                  ? 'переносы только по Enter. боковая ручка переключит в абзац.'
                  : 'перенос по ширине рамки. ⌥ + пробел — неразрывный пробел.'}
              </p>
            </div>
            <label className="flex cursor-pointer items-center justify-between gap-2 bg-neutral-50 px-2.5 py-2 text-xs">
              <span>показывать на сайте</span>
              <input
                type="checkbox"
                checked={Boolean(layer.site_text)}
                onChange={(e) => edit({ site_text: e.target.checked })}
                className="accent-[#20181b]"
              />
            </label>
          </>
        ) : null}

        {layer?.kind === 'image' ? <MenuButton label="заменить картинку" onClick={on_replace} /> : null}

        {layer ? (
          <>
            <Slider
              label="прозрачность"
              value={Math.round(layer.opacity * 100)}
              min={0}
              max={100}
              suffix="%"
              onChange={(v) => edit({ opacity: v / 100 })}
            />
            <div className="grid grid-cols-2 gap-1">
              <MenuButton label="⇋ отразить" onClick={() => edit({ flip_x: !layer.flip_x })} />
              <MenuButton label="⇵ отразить" onClick={() => edit({ flip_y: !layer.flip_y })} />
              <MenuButton label="на передний план" onClick={() => on_order(1)} />
              <MenuButton label="на задний план" onClick={() => on_order(-1)} />
              <MenuButton label="дублировать" onClick={on_duplicate} />
              <MenuButton label={layer.locked ? 'открепить' : 'закрепить'} onClick={() => edit({ locked: !layer.locked })} />
            </div>
            <button type="button" onClick={on_remove} className="bg-[#c24141]/10 py-1.5 text-[#c24141]">
              удалить
            </button>
          </>
        ) : null}
      </div>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-t border-black/5 pt-2">
      <p className="text-[11px] uppercase tracking-wide text-neutral-500">{title}</p>
      {children}
    </div>
  );
}

function MenuButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="bg-neutral-100 px-2 py-1.5 text-xs hover:bg-neutral-200">
      {label}
    </button>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex gap-1">
      {options.map(([id, label]) => (
        <button
          key={id}
          type="button"
          onClick={() => onChange(id)}
          className={`flex-1 py-1.5 text-xs ${value === id ? 'bg-[#20181b] text-white' : 'bg-neutral-100'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  suffix = '',
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="flex justify-between text-[11px] text-neutral-500">
        <span>{label}</span>
        <span>
          {value}
          {suffix}
        </span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function NumberRow({
  label,
  value,
  min,
  max,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  suffix: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-2">
      <span className="text-[11px] text-neutral-500">{label}</span>
      <span className="flex items-center gap-1">
        <input
          type="number"
          min={min}
          max={max}
          value={Math.round(value * 10) / 10}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (Number.isFinite(next) && next >= min && next <= max) onChange(next);
          }}
          className="w-20 border border-neutral-200 px-2 py-1 text-right"
        />
        <span className="text-[11px] text-neutral-500">{suffix}</span>
      </span>
    </label>
  );
}

function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[11px] text-neutral-500">{label}</span>
      <div className="flex items-center gap-1">
        {SWATCHES.map((swatch) => (
          <button
            key={swatch}
            type="button"
            aria-label={swatch}
            onClick={() => onChange(swatch)}
            className={`h-6 w-6 border ${value.toLowerCase() === swatch.toLowerCase() ? 'border-[#20181b] ring-1 ring-[#20181b]' : 'border-black/10'}`}
            style={{ background: swatch }}
          />
        ))}
        <input
          type="color"
          value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#000000'}
          onChange={(e) => onChange(e.target.value)}
          className="h-6 w-8 cursor-pointer border-0 bg-transparent p-0"
        />
      </div>
    </div>
  );
}

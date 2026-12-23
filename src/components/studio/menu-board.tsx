'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import {
  MENU_ACCENT,
  MENU_CARD,
  MENU_COL_GAP,
  MENU_EXTRA,
  MENU_GAP_MAX,
  MENU_INK,
  MENU_LOGO,
  MENU_MUTED,
  MENU_NOTE,
  MENU_PAD_B,
  MENU_PAD_L,
  MENU_PAD_R,
  MENU_PAD_T,
  MENU_PLATE_SQUARE,
  MENU_SITE,
  MENU_SUGAR,
  MENU_TEXT_DEFAULTS,
  MENU_SCALE_MAX,
  MENU_SCALE_MIN,
  MENU_TITLE_SIZE,
  MENU_TOOLS_ID,
  MENU_WIFI,
  arrange,
  build_basic_qr_preset,
  is_plate,
  block_label,
  clean_layout,
  empty_layout,
  load_saved_menu,
  load_seen,
  menu_big,
  menu_groups,
  menu_texts,
  merge_menu,
  move_block,
  move_item_local,
  place_item,
  sugar_key,
  type board_layout,
  type menu_block,
  type menu_card,
  type menu_group,
  type menu_paint,
  type menu_scales,
  type menu_text_key,
  type menu_texts as menu_text_map,
} from '@/lib/studio/menu-layout';
import ProductDrawerAdmin from '@/components/admin/product-drawer-admin';
import { item_categories, set_item_categories } from '@/lib/menu-item-categories';
import type { menu_store } from '@/lib/menu-store';
import type { menu_item } from '@/lib/types';
import type { studio_format } from '@/lib/studio/model';

type drag_payload =
  | { kind: 'item'; item_id: string; group_id: string; label: string }
  | { kind: 'block'; key: string; label: string };

type drop_target =
  | { kind: 'item'; group_id: string; before: string | null; line: line_box }
  | { kind: 'block'; col: 'left' | 'right'; before: string | null; line: line_box };

type line_box = { x: number; y: number; w: number };

const HOLD_MS = 320;
const no_subscribe = () => () => undefined;

export default function MenuBoard({
  format,
  paint_ref,
}: {
  format: studio_format;
  paint_ref: { current: menu_paint | null };
}) {
  const root_ref = useRef<HTMLDivElement>(null);
  const [store, set_store] = useState<menu_store | null>(null);
  const [saved, set_saved] = useState<unknown>(null);
  const [seen, set_seen] = useState<Set<string>>(() => new Set());
  const [layout, set_layout] = useState<board_layout>(empty_layout);
  const [failed, set_failed] = useState(false);
  const [qr, set_qr] = useState('');
  const [qr2, set_qr2] = useState('');
  const [k, set_k] = useState(1);
  const [drag, set_drag] = useState<drag_payload | null>(null);
  const [drop, set_drop] = useState<drop_target | null>(null);
  const [ghost, set_ghost] = useState<{ x: number; y: number } | null>(null);
  const [toast, set_toast] = useState('');
  const [linked, set_linked] = useState(false);
  const [asking, set_asking] = useState(false);
  const [editing_item_id, set_editing_item_id] = useState<string | null>(null);
  const tools = useSyncExternalStore(
    no_subscribe,
    () => document.getElementById(MENU_TOOLS_ID),
    () => null,
  );
  const drop_ref = useRef<drop_target | null>(null);
  const save_timer = useRef<number | undefined>(undefined);
  const toast_timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    let live = true;
    Promise.all([
      load_saved_menu(),
      fetch('/api/menu').then((res) => (res.ok ? res.json() : Promise.reject(new Error('меню')))),
      fetch('/api/admin/menu-board', { credentials: 'same-origin' })
        .then((res) => (res.ok ? res.json() : { layout: null }))
        .catch(() => ({ layout: null })),
    ])
      .then(([saved_groups, data, board]: [unknown, { store?: menu_store }, { layout?: unknown }]) => {
        if (!live) return;
        set_seen(load_seen());
        set_saved(saved_groups);
        set_store(data.store ?? null);
        set_layout(clean_layout(board.layout));
      })
      .catch(() => {
        if (live) set_failed(true);
      });
    return () => {
      live = false;
    };
  }, []);

  const note_url = layout.texts?.note_url?.trim() || MENU_SITE;
  const qr2_url = layout.texts?.qr2_url?.trim() || MENU_TEXT_DEFAULTS.qr2_url;

  useEffect(() => {
    let live = true;
    QRCode.toDataURL(note_url, {
      margin: 0,
      width: 512,
      color: { dark: '#20181B', light: '#FFFFFF' },
    })
      .then((url) => {
        if (live) set_qr(url);
      })
      .catch(() => {
        if (live) set_qr('');
      });
    return () => {
      live = false;
    };
  }, [note_url]);

  useEffect(() => {
    let live = true;
    QRCode.toDataURL(qr2_url, {
      margin: 0,
      width: 512,
      color: { dark: '#20181B', light: '#FFFFFF' },
    })
      .then((url) => {
        if (live) set_qr2(url);
      })
      .catch(() => {
        if (live) set_qr2('');
      });
    return () => {
      live = false;
    };
  }, [qr2_url]);

  const groups = useMemo<menu_group[] | null>(
    () => (store ? merge_menu(saved, menu_groups(store), seen) : null),
    [store, saved, seen],
  );
  const editing_item = useMemo(
    () => store?.items.find((item) => item.id === editing_item_id) ?? null,
    [store, editing_item_id],
  );
  const columns = useMemo(() => (groups ? arrange(groups, layout) : { left: [], right: [], hidden: [] }), [groups, layout]);
  const texts = useMemo(() => menu_texts(layout), [layout]);
  const price2_sample = useMemo(() => {
    const item = groups?.flatMap((group) => group.items).find((row) => row.price2.trim().startsWith('+'));
    const base = Number(item?.price.replace(/[^\d]/g, ''));
    const extra = Number(item?.price2.replace(/[^\d]/g, ''));
    if (!item || !base) return { add: 'плюсом', full: 'полной ценой' };
    return { add: `плюсом ${item.price2}`, full: `ценой ${base + extra}₽` };
  }, [groups]);

  useLayoutEffect(() => {
    const inner = document.getElementById('menu-sheet-fit');
    const box = document.getElementById('menu-sheet-body');
    if (!inner || !box || !groups?.length) return;
    let lo = 0.22;
    let hi = 1.15;
    let best = 0.22;
    for (let step = 0; step < 16; step += 1) {
      const mid = (lo + hi) / 2;
      inner.style.setProperty('--menu-k', String(mid));
      if (inner.scrollHeight <= box.clientHeight + 1) {
        best = mid;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    inner.style.setProperty('--menu-k', String(best));
    set_k(Number(best.toFixed(3)));
  }, [
    columns,
    groups,
    texts,
    format.w,
    format.h,
    layout.head_gap,
    layout.block_gap,
    layout.logo_scale,
    layout.title_scale,
    layout.item_scale,
    layout.plate_scale,
  ]);

  paint_ref.current = {
    k,
    left: columns.left,
    right: columns.right,
      qr,
      qr2,
      texts,
    head_gap: layout.head_gap,
    block_gap: layout.block_gap,
    scales: {
      logo_scale: layout.logo_scale,
      title_scale: layout.title_scale,
      item_scale: layout.item_scale,
      plate_scale: layout.plate_scale,
      qr_scale: layout.qr_scale ?? 100,
    },
  };

  const say = useCallback((text: string) => {
    set_toast(text);
    window.clearTimeout(toast_timer.current);
    toast_timer.current = window.setTimeout(() => set_toast(''), 2600);
  }, []);

  async function save_menu_item(next_item: menu_item) {
    if (!store) return;
    const prev_store = store;
    const prev_saved = saved;
    const next_store = {
      ...store,
      items: store.items.map((row) => (row.id === next_item.id ? next_item : row)),
    };
    const next_saved = strip_saved_item(saved, next_item.id);
    set_store(next_store);
    set_saved(next_saved);
    try {
      const res = await fetch('/api/admin/menu', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          version: store.version,
          categories: store.categories,
          items: [next_item],
          removed_item_ids: [],
          category_heading_styles: store.category_heading_styles ?? {},
          partial: true,
        }),
      });
      if (!res.ok) throw new Error(String(res.status));
      await persist_saved_menu(next_saved);
      say(`«${next_item.name}» сохранил`);
    } catch {
      set_store(prev_store);
      set_saved(prev_saved);
      say('не сохранилось, вернул как было');
    }
  }

  const commit_layout = useCallback((next: board_layout) => {
    set_layout(next);
    window.clearTimeout(save_timer.current);
    save_timer.current = window.setTimeout(() => {
      void fetch('/api/admin/menu-board', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ layout: next }),
      }).catch(() => undefined);
    }, 400);
  }, []);

  function edit_text(key: menu_text_key, value: string) {
    const text = value.replace(/\s+/g, ' ').trim().slice(0, 80);
    const next = { ...layout.texts };
    if (!text || text === MENU_TEXT_DEFAULTS[key]) delete next[key];
    else next[key] = text;
    commit_layout({ ...layout, texts: next });
  }

  async function move_category(item_id: string, from: string, to: string) {
    if (!store) return false;
    const item = store.items.find((row) => row.id === item_id);
    if (!item) return false;
    const next_item = set_item_categories(item, [...item_categories(item).filter((c) => c !== from), to]);
    const prev = store;
    set_store({ ...store, items: store.items.map((row) => (row.id === item_id ? next_item : row)) });
    try {
      const res = await fetch('/api/admin/menu', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          version: store.version,
          categories: store.categories,
          items: [next_item],
          removed_item_ids: [],
          category_heading_styles: store.category_heading_styles ?? {},
          partial: true,
        }),
      });
      if (!res.ok) throw new Error(String(res.status));
      say(`«${item.name}» теперь в «${to}» и на сайте`);
      return true;
    } catch {
      set_store(prev);
      say('не сохранилось на сайте, позиция вернулась');
      return false;
    }
  }

  function can_cross(item_id: string, from: string, to: string) {
    if (from === to || !linked) return true;
    if (!store) return false;
    return (
      store.categories.includes(from) &&
      store.categories.includes(to) &&
      store.items.some((row) => row.id === item_id)
    );
  }

  function local_line(rect: DOMRect, edge: 'top' | 'bottom'): line_box | null {
    const root = root_ref.current;
    if (!root) return null;
    const box = root.getBoundingClientRect();
    const scale = box.width / format.w;
    return {
      x: (rect.left - box.left) / scale,
      y: ((edge === 'top' ? rect.top : rect.bottom) - box.top) / scale,
      w: rect.width / scale,
    };
  }

  function find_target(x: number, y: number, payload: drag_payload): drop_target | null {
    const hits = document.elementsFromPoint(x, y).filter((el): el is HTMLElement => el instanceof HTMLElement);
    if (payload.kind === 'item') {
      const row = hits.map((el) => el.closest<HTMLElement>('[data-drop-item]')).find(Boolean);
      if (row) {
        const group_id = row.dataset.groupId || '';
        if (!can_cross(payload.item_id, payload.group_id, group_id)) return null;
        const rect = row.getBoundingClientRect();
        const after = y > rect.top + rect.height / 2;
        const next = after ? (row.nextElementSibling as HTMLElement | null)?.dataset.dropItem ?? null : row.dataset.dropItem || null;
        const line = local_line(rect, after ? 'bottom' : 'top');
        return line ? { kind: 'item', group_id, before: next, line } : null;
      }
      const list = hits.map((el) => el.closest<HTMLElement>('[data-drop-group]')).find(Boolean);
      if (list) {
        const group_id = list.dataset.dropGroup || '';
        if (!can_cross(payload.item_id, payload.group_id, group_id)) return null;
        const line = local_line(list.getBoundingClientRect(), 'bottom');
        return line ? { kind: 'item', group_id, before: null, line } : null;
      }
      return null;
    }
    const block = hits.map((el) => el.closest<HTMLElement>('[data-block-key]')).find(Boolean);
    if (block) {
      const col = block.dataset.col === 'right' ? 'right' : 'left';
      const rect = block.getBoundingClientRect();
      const after = y > rect.top + rect.height / 2;
      const next = after ? (block.nextElementSibling as HTMLElement | null)?.dataset.blockKey ?? null : block.dataset.blockKey || null;
      const line = local_line(rect, after ? 'bottom' : 'top');
      return line ? { kind: 'block', col, before: next, line } : null;
    }
    const column = hits.map((el) => el.closest<HTMLElement>('[data-col]')).find(Boolean);
    if (column) {
      const col = column.dataset.col === 'right' ? 'right' : 'left';
      const last = column.lastElementChild as HTMLElement | null;
      const line = local_line((last ?? column).getBoundingClientRect(), last ? 'bottom' : 'top');
      return line ? { kind: 'block', col, before: null, line } : null;
    }
    return null;
  }

  function finish(payload: drag_payload, target: drop_target | null) {
    if (!target || !groups) return;
    if (payload.kind === 'block' && target.kind === 'block') {
      if (target.before === payload.key) return;
      commit_layout(move_block(layout, columns, payload.key, target.col, target.before));
      return;
    }
    if (payload.kind === 'item' && target.kind === 'item') {
      const shown = [...columns.left, ...columns.right].flatMap((block) => (block.kind === 'group' ? [block.group] : []));
      const into = shown.find((group) => group.id === target.group_id);
      if (!into) return;
      const items = { ...layout.items };
      items[target.group_id] = place_item(
        into.items.map((item) => item.id),
        payload.item_id,
        target.before,
      );
      if (payload.group_id === target.group_id) {
        commit_layout({ ...layout, items });
        return;
      }
      const from = shown.find((group) => group.id === payload.group_id);
      if (from) items[payload.group_id] = from.items.map((item) => item.id).filter((id) => id !== payload.item_id);
      if (linked) {
        void move_category(payload.item_id, payload.group_id, target.group_id);
        commit_layout({ ...layout, items });
        return;
      }
      commit_layout({
        ...layout,
        items,
        moves: move_item_local(layout.moves, payload.item_id, payload.group_id, target.group_id),
      });
      say(`«${payload.label}» теперь в «${into.title}» — только на листе`);
    }
  }

  function hide_block(key: string) {
    commit_layout({ ...layout, hidden: [...layout.hidden.filter((row) => row !== key), key] });
  }

  function show_block(key: string) {
    commit_layout({ ...layout, hidden: layout.hidden.filter((row) => row !== key) });
  }

  function begin(event: React.PointerEvent, payload: drag_payload) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.stopPropagation();
    const touch = event.pointerType !== 'mouse';
    const start_x = event.clientX;
    const start_y = event.clientY;
    let active = false;
    let hold: number | undefined;
    const prev_select = document.body.style.userSelect;

    const block_scroll = (e: TouchEvent) => {
      if (active) e.preventDefault();
    };

    const activate = (x: number, y: number) => {
      active = true;
      document.body.style.userSelect = 'none';
      set_drag(payload);
      set_ghost({ x, y });
    };

    const move = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - start_x, e.clientY - start_y);
      if (!active) {
        if (touch) {
          if (dist > 8) cleanup();
          return;
        }
        if (dist < 5) return;
        activate(e.clientX, e.clientY);
      }
      set_ghost({ x: e.clientX, y: e.clientY });
      const target = find_target(e.clientX, e.clientY, payload);
      drop_ref.current = target;
      set_drop(target);
    };

    const up = () => {
      const target = drop_ref.current;
      const was_active = active;
      cleanup();
      if (was_active) finish(payload, target);
    };

    function cleanup() {
      window.clearTimeout(hold);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('touchmove', block_scroll);
      document.body.style.userSelect = prev_select;
      active = false;
      drop_ref.current = null;
      set_drag(null);
      set_drop(null);
      set_ghost(null);
    }

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('touchmove', block_scroll, { passive: false });
    if (touch) hold = window.setTimeout(() => activate(start_x, start_y), HOLD_MS);
  }

  const dragging_key = drag?.kind === 'block' ? drag.key : null;
  const dragging_item = drag?.kind === 'item' ? `${drag.group_id}::${drag.item_id}` : null;

  return (
    <div
      ref={root_ref}
      className="absolute inset-0 select-none bg-white text-[#20181b]"
      style={{ fontFamily: 'Nunito, system-ui, sans-serif' }}
    >
      <div
        id="menu-sheet-body"
        className="absolute overflow-hidden"
        style={{ top: MENU_PAD_T, left: MENU_PAD_L, right: MENU_PAD_R, bottom: MENU_PAD_B }}
      >
        {failed ? (
          <p className="text-sm text-[#8b8689]">меню не загрузилось</p>
        ) : !groups ? (
          <p className="text-sm text-[#8b8689]">собираю меню…</p>
        ) : !groups.length ? (
          <p className="text-sm text-[#8b8689]">в меню нет позиций</p>
        ) : (
          <div
            id="menu-sheet-fit"
            className="flex items-start"
            style={{ gap: MENU_COL_GAP, ['--menu-k' as string]: k }}
          >
            {(['left', 'right'] as const).map((col) => (
              <div
                key={col}
                data-col={col}
                className="flex min-w-0 flex-1 flex-col self-stretch"
                style={{ gap: sk(layout.block_gap) }}
              >
                {columns[col].map((block) => (
                  <div
                    key={block.key}
                    data-block-key={block.key}
                    data-col={col}
                    className="group/blk relative"
                    style={{ opacity: dragging_key === block.key ? 0.35 : 1 }}
                  >
                    {drag ? null : (
                      <button
                        type="button"
                        title="скрыть с листа (сайт не меняется)"
                        className="absolute right-0 top-0 z-20 flex items-center justify-center rounded-full bg-[#20181b] text-white opacity-0 transition-opacity group-hover/blk:opacity-100 [@media(hover:none)]:opacity-60"
                        style={{ width: sz(44), height: sz(44), fontSize: sz(28), lineHeight: 1 }}
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={() => hide_block(block.key)}
                      >
                        ×
                      </button>
                    )}
                    <Block
                      block={block}
                      qr={qr}
                      qr2={qr2}
                      texts={texts}
                      on_text={edit_text}
                      head_gap={layout.head_gap}
                      scales={layout}
                      dragging_item={dragging_item}
                      on_edit={(item_id) => set_editing_item_id(item_id)}
                      on_block={(event) =>
                        begin(event, { kind: 'block', key: block.key, label: block_label(block, texts) })
                      }
                      on_item={(event, group, item) =>
                        begin(event, { kind: 'item', item_id: item.id, group_id: group.id, label: item.name })
                      }
                    />
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>

      {drop ? (
        <div
          className="pointer-events-none absolute z-50 rounded-full"
          style={{
            left: drop.line.x,
            top: drop.line.y - 4,
            width: drop.line.w,
            height: 8,
            background: MENU_ACCENT,
          }}
        />
      ) : null}

      {toast ? (
        <div className="pointer-events-none absolute right-6 top-4 z-50 rounded-full bg-[#20181b] px-5 py-2.5 text-[22px] text-white">
          {toast}
        </div>
      ) : null}

      {tools
        ? createPortal(
            <div className="flex flex-wrap items-center gap-1 pb-2">
              <div className="flex shrink-0 bg-neutral-100 p-0.5 text-sm">
                <button
                  type="button"
                  onClick={() => set_linked(false)}
                  className={`px-3 py-1 ${linked ? 'text-neutral-600' : 'bg-white text-[#20181b] shadow-sm'}`}
                >
                  только лист
                </button>
                <button
                  type="button"
                  onClick={() => (linked ? null : set_asking(true))}
                  className={`px-3 py-1 ${linked ? 'bg-[#c24141] text-white' : 'text-neutral-600'}`}
                >
                  связано с сайтом
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!groups) return;
                  commit_layout(build_basic_qr_preset(groups, layout));
                  set_toast('шаблон применён: базовое + комбо + 2 QR');
                }}
                className="shrink-0 bg-[#20181b] px-3 py-1.5 text-sm text-white hover:bg-neutral-800"
              >
                шаблон: базовое + комбо + 2 QR
              </button>
              <div className="flex shrink-0 items-center bg-neutral-100 p-0.5 text-sm">
                <span className="px-2 text-neutral-500">цена 650 мл:</span>
                <button
                  type="button"
                  title="доплата к цене 500 мл"
                  onClick={() => commit_layout({ ...layout, price2: 'add' })}
                  className={`px-3 py-1 ${layout.price2 === 'add' ? 'bg-white text-[#20181b] shadow-sm' : 'text-neutral-600'}`}
                >
                  {price2_sample.add}
                </button>
                <button
                  type="button"
                  title="полная цена большого напитка"
                  onClick={() => commit_layout({ ...layout, price2: 'full' })}
                  className={`px-3 py-1 ${layout.price2 === 'full' ? 'bg-white text-[#20181b] shadow-sm' : 'text-neutral-600'}`}
                >
                  {price2_sample.full}
                </button>
              </div>
              <Stepper
                label="под заголовком"
                value={layout.head_gap}
                max={MENU_GAP_MAX}
                on_change={(head_gap) => commit_layout({ ...layout, head_gap })}
              />
              <Stepper
                label="между категориями"
                value={layout.block_gap}
                max={MENU_GAP_MAX}
                on_change={(block_gap) => commit_layout({ ...layout, block_gap })}
              />
              {(
                [
                  ['logo_scale', 'логотип'],
                  ['title_scale', 'заголовки'],
                  ['item_scale', 'карточки'],
                  ['plate_scale', 'плашки'],
                  ['qr_scale', 'QR'],
                ] as const
              ).map(([key, label]) => (
                <Stepper
                  key={key}
                  label={label}
                  value={layout[key] ?? 100}
                  min={MENU_SCALE_MIN}
                  max={MENU_SCALE_MAX}
                  step={10}
                  unit="%"
                  on_change={(value) => commit_layout({ ...layout, [key]: value })}
                />
              ))}
              {Object.keys(layout.moves).length ? (
                <button
                  type="button"
                  title="напитки вернутся в свои категории с сайта"
                  onClick={() => commit_layout({ ...layout, moves: {} })}
                  className="bg-neutral-100 px-2.5 py-1 text-sm text-neutral-700 hover:bg-neutral-200"
                >
                  категории как на сайте ↺
                </button>
              ) : null}
              {columns.hidden.length ? (
                <div className="flex flex-wrap items-center gap-1 text-sm">
                  <span className="px-1 text-neutral-500">скрыто:</span>
                  {columns.hidden.map((block) => (
                    <button
                      key={block.key}
                      type="button"
                      title="вернуть на лист"
                      onClick={() => show_block(block.key)}
                      className="bg-neutral-100 px-2.5 py-1 text-neutral-700 hover:bg-neutral-200"
                    >
                      {block_label(block, texts)} ↺
                    </button>
                  ))}
                </div>
              ) : null}
            </div>,
            tools,
          )
        : null}

      {asking && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="fixed inset-0 z-[300] flex items-center justify-center bg-black/40 p-4"
              onPointerDown={() => set_asking(false)}
            >
              <div
                className="w-full max-w-sm bg-white p-5 text-[#20181b] shadow-xl"
                onPointerDown={(event) => event.stopPropagation()}
              >
                <p className="text-lg font-semibold">точно связать с сайтом?</p>
                <p className="mt-2 text-sm leading-snug text-neutral-600">
                  перенос напитка в другую категорию сразу поменяет меню на сайте. скрытие и порядок
                  на листе сайт не трогают.
                </p>
                <div className="mt-5 flex justify-end gap-2">
                  <button type="button" onClick={() => set_asking(false)} className="bg-neutral-100 px-4 py-2 text-sm">
                    отмена
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      set_linked(true);
                      set_asking(false);
                    }}
                    className="bg-[#c24141] px-4 py-2 text-sm text-white"
                  >
                    да, связать
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}

      {drag && ghost && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="pointer-events-none fixed z-[200] rounded-full bg-[#20181b] px-3 py-1.5 text-xs font-semibold text-white shadow-lg"
              style={{ left: ghost.x + 14, top: ghost.y + 14 }}
            >
              {drag.label}
            </div>,
            document.body,
          )
        : null}
      <ProductDrawerAdmin
        item={editing_item}
        open={Boolean(editing_item)}
        on_close={() => set_editing_item_id(null)}
        on_save={(item) => void save_menu_item(item)}
      />
    </div>
  );
}

function Stepper({
  label,
  value,
  min = 0,
  max,
  step = 4,
  unit = '',
  on_change,
}: {
  label: string;
  value: number;
  min?: number;
  max: number;
  step?: number;
  unit?: string;
  on_change: (value: number) => void;
}) {
  const move = (delta: number) => on_change(Math.min(max, Math.max(min, value + delta)));
  return (
    <div className="flex shrink-0 items-center bg-neutral-100 p-0.5 text-sm">
      <span className="px-2 text-neutral-500">{label}:</span>
      <button
        type="button"
        disabled={value <= min}
        onClick={() => move(-step)}
        className="px-2.5 py-1 text-neutral-700 hover:bg-white disabled:opacity-30"
      >
        −
      </button>
      <span className="min-w-[2.8em] text-center tabular-nums text-[#20181b]">
        {value}
        {unit}
      </span>
      <button
        type="button"
        disabled={value >= max}
        onClick={() => move(step)}
        className="px-2.5 py-1 text-neutral-700 hover:bg-white disabled:opacity-30"
      >
        +
      </button>
    </div>
  );
}

type text_props = {
  texts: menu_text_map;
  on_text: (key: menu_text_key, value: string) => void;
};

function Block({
  block,
  qr,
  qr2,
  texts,
  on_text,
  head_gap,
  scales,
  dragging_item,
  on_edit,
  on_block,
  on_item,
}: text_props & {
  block: menu_block;
  qr: string;
  qr2: string;
  head_gap: number;
  scales: menu_scales;
  dragging_item: string | null;
  on_edit: (item_id: string) => void;
  on_block: (event: React.PointerEvent) => void;
  on_item: (event: React.PointerEvent, group: menu_group, item: menu_card) => void;
}) {
  if (block.kind === 'group') {
    return (
      <GroupBlock
        group={block.group}
        head_gap={head_gap}
        scales={scales}
        dragging_item={dragging_item}
        on_edit={on_edit}
        on_head={on_block}
        on_item={on_item}
      />
    );
  }
  const scale =
    block.kind === 'logo'
      ? scales.logo_scale
      : block.kind === 'options'
        ? scales.title_scale
        : is_plate(block.kind)
          ? scales.plate_scale
          : 100;
  return (
    <div className="cursor-grab" style={scale_var(scale)} onPointerDown={on_block}>
      {block.kind === 'logo' ? <LogoBlock texts={texts} on_text={on_text} /> : null}
      {block.kind === 'options' ? (
        <Editable
          texts={texts}
          on_text={on_text}
          id="options_title"
          className="block font-heading-soft uppercase leading-[1.05]"
          style={{ fontSize: sz(MENU_TITLE_SIZE), fontWeight: 700 }}
        />
      ) : null}
      {block.kind === 'sugar' ? <SugarBlock texts={texts} on_text={on_text} /> : null}
      {block.kind === 'extra' ? <ExtraBlock texts={texts} on_text={on_text} /> : null}
      {block.kind === 'cheese' ? <CheeseBlock texts={texts} on_text={on_text} /> : null}
      {block.kind === 'wifi' ? <WifiBlock texts={texts} on_text={on_text} /> : null}
      {block.kind === 'note' ? <NoteBlock qr={qr} prefix="note" qr_scale={scales.qr_scale} texts={texts} on_text={on_text} /> : null}
      {block.kind === 'qr2' ? <NoteBlock qr={qr2} prefix="qr2" qr_scale={scales.qr_scale} texts={texts} on_text={on_text} /> : null}
    </div>
  );
}

function Editable({
  id,
  texts,
  on_text,
  className = '',
  style,
}: text_props & { id: menu_text_key; className?: string; style?: React.CSSProperties }) {
  const ref = useRef<HTMLSpanElement>(null);
  const live = useRef(false);
  const [editing, set_editing] = useState(false);
  const value = texts[id];

  function finish(save: boolean) {
    const el = ref.current;
    if (!el || !live.current) return;
    live.current = false;
    const text = el.textContent || '';
    el.textContent = '';
    set_editing(false);
    if (save) on_text(id, text);
    el.blur();
  }

  useEffect(() => {
    const el = ref.current;
    if (!editing || !el) return;
    el.textContent = value;
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }, [editing, value]);

  return (
    <span
      ref={ref}
      className={`${className} ${editing ? 'cursor-text select-text rounded-[0.2em] outline-none ring-2 ring-[#FF6B6B]' : 'hover:opacity-70'}`}
      style={style}
      contentEditable={editing}
      suppressContentEditableWarning
      title={editing ? undefined : 'двойной клик — поменять текст'}
      onDoubleClick={(event) => {
        event.stopPropagation();
        if (live.current) return;
        live.current = true;
        set_editing(true);
      }}
      onPointerDown={editing ? (event) => event.stopPropagation() : undefined}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === 'Escape') {
          event.preventDefault();
          finish(event.key === 'Enter');
        }
      }}
      onBlur={() => finish(true)}
    >
      {editing ? null : value}
    </span>
  );
}

function GroupBlock({
  group,
  head_gap,
  scales,
  dragging_item,
  on_edit,
  on_head,
  on_item,
}: {
  group: menu_group;
  head_gap: number;
  scales: menu_scales;
  dragging_item: string | null;
  on_edit: (item_id: string) => void;
  on_head: (event: React.PointerEvent) => void;
  on_item: (event: React.PointerEvent, group: menu_group, item: menu_card) => void;
}) {
  const big = menu_big(group);
  return (
    <section className="flex w-full flex-col">
      <h3
        className="m-0 cursor-grab font-heading-soft uppercase leading-[1.05]"
        style={{
          ...scale_var(scales.title_scale),
          fontSize: sz(MENU_TITLE_SIZE),
          fontWeight: 700,
          marginBottom: sk(head_gap + (big ? 8 : 0)),
        }}
        onPointerDown={on_head}
      >
        {group.title}
      </h3>
      <div
        data-drop-group={group.id}
        className="flex flex-col"
        style={{ ...scale_var(scales.item_scale), gap: sz(big ? 36 : 40) }}
      >
        {group.items.map((item) => (
          <div
            key={item.id}
            data-drop-item={item.id}
            data-group-id={group.id}
            className="group/item relative cursor-grab"
            style={{ opacity: dragging_item === `${group.id}::${item.id}` ? 0.35 : 1 }}
            onPointerDown={(event) => on_item(event, group, item)}
            onDoubleClick={(event) => {
              event.stopPropagation();
              on_edit(item.id);
            }}
          >
            <button
              type="button"
              aria-label={`редактировать «${item.name}»`}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                on_edit(item.id);
              }}
              className="absolute right-0 top-0 z-20 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-sm text-neutral-700 shadow-[0_2px_8px_rgba(0,0,0,0.12)] opacity-0 transition-opacity group-hover/item:opacity-100 [@media(hover:none)]:opacity-100"
            >
              ✎
            </button>
            <Item item={item} big={big} />
          </div>
        ))}
      </div>
    </section>
  );
}

function LogoBlock(props: text_props) {
  return (
    <div className="flex items-center" style={{ height: sz(MENU_LOGO.h) }}>
      <Editable
        {...props}
        id="logo"
        className="leading-none"
        style={{
          fontFamily: 'Fredoka, system-ui, sans-serif',
          fontWeight: 600,
          fontSize: sz(MENU_LOGO.size),
          color: MENU_ACCENT,
          letterSpacing: '0.02em',
        }}
      />
    </div>
  );
}

const plate_style = (h: number): React.CSSProperties => ({
  height: sz(h),
  padding: sz(MENU_CARD.pad),
  borderRadius: sz(MENU_CARD.radius),
  border: `${sz(MENU_CARD.border)} solid ${MENU_INK}`,
});

function SugarBlock(props: text_props) {
  const top = MENU_SUGAR.levels[MENU_SUGAR.levels.length - 1];
  return (
    <div className="flex flex-col justify-between" style={{ height: sz(MENU_SUGAR.h), padding: `${sz(8)} 0` }}>
      <Editable
        {...props}
        id="sugar_title"
        className="self-start uppercase leading-none"
        style={{ fontSize: sz(MENU_CARD.title), fontWeight: 800 }}
      />
      <div
        className="grid items-start"
        style={{ gridTemplateColumns: `repeat(${MENU_SUGAR.levels.length}, minmax(0, 1fr))` }}
      >
        {MENU_SUGAR.levels.map((level) => (
          <div key={level} className="flex flex-col items-center" style={{ gap: sz(10) }}>
            <span
              className="relative flex items-center justify-center overflow-hidden rounded-full"
              style={{
                width: sz(MENU_SUGAR.dot),
                height: sz(MENU_SUGAR.dot),
                border: `${sz(MENU_CARD.border)} solid ${MENU_INK}`,
              }}
            >
              <span
                className="absolute inset-x-0 bottom-0 block"
                style={{ height: `${Math.min(level, 100)}%`, background: MENU_INK }}
              />
              {level > 100 ? (
                <span className="relative leading-none text-white" style={{ fontSize: sz(34), fontWeight: 800 }}>
                  +
                </span>
              ) : null}
            </span>
            <Editable
              {...props}
              id={sugar_key(level)}
              className="leading-none"
              style={{ fontSize: sz(MENU_SUGAR.label), fontWeight: 600 }}
            />
            {level === top ? (
              <Editable
                {...props}
                id="sugar_150_price"
                className="leading-none"
                style={{ fontSize: sz(MENU_SUGAR.extra), fontWeight: 700, color: MENU_ACCENT, marginTop: sz(-4) }}
              />
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

const square_plate_style = () => ({
  ...plate_style(MENU_PLATE_SQUARE),
  width: sz(MENU_PLATE_SQUARE),
});

function ExtraBlock(props: text_props) {
  return (
    <div className="flex flex-col items-start justify-between" style={square_plate_style()}>
      <Editable
        {...props}
        id="extra_title"
        className="uppercase leading-tight"
        style={{ fontSize: sz(MENU_CARD.title), fontWeight: 800 }}
      />
      <Editable
        {...props}
        id="extra_price"
        className="leading-none"
        style={{ fontSize: sz(MENU_EXTRA.price_size), fontWeight: 700 }}
      />
      <Editable
        {...props}
        id="extra_note"
        className="leading-tight"
        style={{ fontSize: sz(MENU_EXTRA.note_size), color: MENU_MUTED }}
      />
    </div>
  );
}

function CheeseBlock(props: text_props) {
  return (
    <div className="flex flex-col items-start justify-between" style={square_plate_style()}>
      <Editable
        {...props}
        id="cheese_title"
        className="uppercase leading-tight"
        style={{ fontSize: sz(MENU_CARD.title), fontWeight: 800 }}
      />
      <Editable
        {...props}
        id="cheese_price"
        className="leading-none"
        style={{ fontSize: sz(MENU_EXTRA.price_size), fontWeight: 700 }}
      />
      <Editable
        {...props}
        id="cheese_note"
        className="leading-tight"
        style={{ fontSize: sz(MENU_EXTRA.note_size), color: MENU_MUTED }}
      />
    </div>
  );
}

function WifiBlock(props: text_props) {
  return (
    <div className="flex flex-col items-start justify-between" style={square_plate_style()}>
      <Editable
        {...props}
        id="wifi_title"
        className="uppercase leading-tight"
        style={{ fontSize: sz(MENU_CARD.title), fontWeight: 800 }}
      />
      <svg
        viewBox="0 0 100 100"
        fill="none"
        stroke={MENU_INK}
        strokeWidth="10"
        strokeLinecap="round"
        aria-hidden
        className="shrink-0"
        style={{ width: sz(MENU_WIFI.icon), height: sz(MENU_WIFI.icon) }}
      >
        {[28, 52, 76].map((r) => (
          <path key={r} d={`M${50 - r * 0.7071} ${86 - r * 0.7071}A${r} ${r} 0 0 1 ${50 + r * 0.7071} ${86 - r * 0.7071}`} />
        ))}
        <circle cx="50" cy="86" r="8" fill={MENU_INK} stroke="none" />
      </svg>
      <Editable
        {...props}
        id="wifi_note"
        className="leading-tight"
        style={{ fontSize: sz(MENU_WIFI.note_size), color: MENU_MUTED }}
      />
    </div>
  );
}

function NoteBlock({
  qr,
  prefix,
  qr_scale,
  ...props
}: text_props & { qr: string; prefix: 'note' | 'qr2'; qr_scale: number }) {
  const title_id = `${prefix}_title` as menu_text_key;
  const body_id = `${prefix}_body` as menu_text_key;
  const site_id = `${prefix}_site` as menu_text_key;
  const qr_size = (MENU_NOTE.qr * qr_scale) / 100;
  return (
    <div className="flex flex-col items-center text-center" style={{ gap: sz(14) }}>
      {qr ? (
        <img
          src={qr}
          alt=""
          draggable={false}
          className="block shrink-0"
          style={{ width: sz(qr_size), height: sz(qr_size) }}
        />
      ) : (
        <div className="shrink-0" style={{ width: sz(qr_size), height: sz(qr_size) }} />
      )}
      <div className="flex min-w-0 flex-col items-center" style={{ gap: sz(6) }}>
        <Editable
          {...props}
          id={title_id}
          className="leading-tight"
          style={{ fontSize: sz(MENU_NOTE.title_size), fontWeight: 700 }}
        />
        <Editable
          {...props}
          id={body_id}
          className="leading-tight"
          style={{ fontSize: sz(MENU_NOTE.body_size), color: MENU_MUTED }}
        />
        <Editable
          {...props}
          id={site_id}
          className="leading-tight"
          style={{ fontSize: sz(MENU_NOTE.site_size), color: MENU_MUTED }}
        />
      </div>
    </div>
  );
}

function Item({ item, big }: { item: menu_card; big: boolean }) {
  const photo = big ? 260 : 164;
  return (
    <div className={big ? 'flex w-full flex-col items-start' : 'flex w-full flex-nowrap items-start'} style={{ gap: sz(big ? 12 : 16) }}>
      <div className="relative shrink-0" style={{ width: sz(photo), height: sz(photo) }}>
        {item.image ? (
          <img src={item.image} alt="" draggable={false} className="relative z-10 h-full w-full object-contain" />
        ) : null}
      </div>
      <div className={`flex min-w-0 flex-1 flex-col justify-start pt-0.5 ${big ? 'w-full' : ''}`}>
        {item.limited ? (
          <div
            className="z-10 mb-3 self-start bg-[#20181b] px-3 py-1.5 font-extrabold uppercase leading-none tracking-widest text-white"
            style={{ fontSize: sz(21) }}
          >
            Limited
          </div>
        ) : null}
        <div className="flex w-full items-start" style={{ gap: sz(big ? 16 : 14) }}>
          <div className="min-w-0 flex-1">
            <div className="uppercase leading-[1.08]" style={{ fontSize: sz(big ? 52 : 36), fontWeight: 400 }}>
              {item.name}
              {item.cold || item.hot ? (
                <span className="ml-2 inline-flex items-center gap-[5px] align-middle">
                  {item.cold ? <Mark kind="cold" big={big} /> : null}
                  {item.hot ? <Mark kind="hot" big={big} /> : null}
                </span>
              ) : null}
            </div>
            {item.desc ? (
              <p className="relative z-10 mt-1.5 line-clamp-2 leading-[1.25] opacity-60" style={{ fontSize: sz(big ? 24 : 18), fontWeight: 400 }}>
                {item.desc}
              </p>
            ) : null}
          </div>
          {item.combo ? (
            <div className="flex shrink-0 items-baseline gap-[10px] pt-0.5">
              <div style={{ fontSize: sz(big ? 48 : 36), fontWeight: 500 }}>{item.price}</div>
              <div className="opacity-55" style={{ fontSize: sz(big ? 20 : 17), fontWeight: 400 }}>
                {item.weight}
              </div>
            </div>
          ) : (
            <div className="flex w-max shrink-0 flex-col pt-0.5" style={{ gap: sz(8) }}>
              <Volume price={item.price} weight={item.weight} big={big} />
              {item.price2 ? <Volume price={item.price2} weight={item.weight2 || '650 мл'} big={big} /> : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Volume({ price, weight, big }: { price: string; weight: string; big: boolean }) {
  return (
    <div className="flex flex-col leading-none">
      <div style={{ fontSize: sz(big ? 48 : 36), fontWeight: 500 }}>{price}</div>
      <div className="mt-0.5 opacity-50" style={{ fontSize: sz(big ? 20 : 17), fontWeight: 400 }}>
        {weight}
      </div>
    </div>
  );
}

function Mark({ kind, big }: { kind: 'cold' | 'hot'; big: boolean }) {
  const color = kind === 'cold' ? '#0ea5e9' : '#f43f5e';
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      style={{ width: sz(big ? 28 : 22), height: sz(big ? 28 : 22) }}
    >
      {kind === 'cold' ? (
        <path d="M12 2v20M4.2 7.2l15.6 9.6M19.8 7.2 4.2 16.8M8 4.2 12 7l4-2.8M8 19.8 12 17l4 2.8" />
      ) : (
        <path d="M12 3c1.6 3.2 5 5.2 5 9.2a5 5 0 0 1-10 0c0-4 3.4-6 5-9.2z" />
      )}
    </svg>
  );
}

/** размер листа: подгонка × масштаб блока (--menu-s ставит обёртка) */
function sz(px: number) {
  return `calc(${px}px * var(--menu-k) * var(--menu-s, 1))`;
}

/** размер без масштаба блока — отступы между частями */
function sk(px: number) {
  return `calc(${px}px * var(--menu-k))`;
}

function scale_var(percent: number): React.CSSProperties {
  return { ['--menu-s' as string]: percent / 100 };
}

function strip_saved_item(raw: unknown, item_id: string): unknown {
  if (!Array.isArray(raw)) return raw;
  return raw.map((group) => {
    if (!group || typeof group !== 'object') return group;
    const row = group as Record<string, unknown>;
    const items = Array.isArray(row.items)
      ? row.items.filter((item) => !item || typeof item !== 'object' || (item as { id?: string }).id !== item_id)
      : row.items;
    return { ...row, items };
  });
}

function persist_saved_menu(raw: unknown) {
  return new Promise<void>((resolve) => {
    try {
      if (Array.isArray(raw) && raw.length) {
        localStorage.setItem('yomoyo_menu_groups_v3', JSON.stringify(raw));
      } else {
        localStorage.removeItem('yomoyo_menu_groups_v3');
      }
    } catch {
      /* ignore */
    }
    try {
      const request = indexedDB.open('yomoyo_menu', 1);
      request.onerror = () => resolve();
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('menu_board')) db.createObjectStore('menu_board');
      };
      request.onsuccess = () => {
        try {
          const db = request.result;
          const tx = db.transaction('menu_board', 'readwrite');
          const store = tx.objectStore('menu_board');
          if (Array.isArray(raw) && raw.length) store.put(raw, 'groups_v3');
          else store.delete('groups_v3');
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      };
    } catch {
      resolve();
    }
  });
}

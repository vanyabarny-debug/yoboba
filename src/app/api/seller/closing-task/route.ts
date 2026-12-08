import { NextRequest, NextResponse } from 'next/server';
import { create_service_client } from '@/lib/supabase/service';
import { is_supabase_configured } from '@/lib/supabase/config';
import { moscow_today_iso } from '@/lib/order-number';
import { shift_closed_message, shift_is_open } from '@/lib/shift-window';
import { mark_shift_row } from '@/lib/shift-log-server';
import { is_closing_complete, type closing_checklist_item, type closing_task } from '@/lib/closing-checklist';
import {
  checklist_items_for_new_task,
  checklist_needs_refresh,
  enrich_checklist_items,
  template_proof_for_item,
} from '@/lib/checklist-task-enrich';
import { proofs_map_for_task } from '@/lib/checklist-proofs-server';
import { send_push_to_admins } from '@/lib/opening-notify';
import { close_shift_from_closing, get_spot_day_shift } from '@/lib/shifts-server';

/** GET /api/seller/closing-task - одна задача закрытия на точку в день */
export async function GET(request: NextRequest) {
  if (!is_supabase_configured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json(
      { error: 'база данных не настроена' },
      { status: 503 }
    );
  }

  const url = new URL(request.url);
  const seller_id = url.searchParams.get('seller_id');
  const spot_id = url.searchParams.get('spot_id') || null;
  const spot_address = url.searchParams.get('spot_address') || null;
  const shift_date = url.searchParams.get('shift_date') || moscow_today_iso();

  if (!seller_id) {
    return NextResponse.json(
      { error: 'seller_id обязателен' },
      { status: 400 }
    );
  }

  if (!spot_id) {
    return NextResponse.json(
      { error: 'сначала выберите точку' },
      { status: 400 }
    );
  }

  const supabase = create_service_client();

  // Одна задача закрытия на точку + день
  const { data: existing_tasks, error: fetch_error } = await supabase
    .from('closing_tasks')
    .select('*')
    .eq('shift_date', shift_date)
    .eq('spot_id', spot_id)
    .order('created_at', { ascending: false })
    .limit(1);

  if (fetch_error) {
    return NextResponse.json(
      { error: 'не удалось загрузить задачу' },
      { status: 500 }
    );
  }

  const existing_task = existing_tasks?.[0] || null;
  let task_id = existing_task?.id;

  // Если задачи нет — создать
  if (!existing_task) {
    const { data: new_task, error: create_error } = await supabase
      .from('closing_tasks')
      .insert({
        spot_id,
        spot_address: spot_address || null,
        shift_date,
        seller_id,
      })
      .select()
      .single();

    if (create_error || !new_task) {
      return NextResponse.json(
        { error: 'не удалось создать задачу' },
        { status: 500 }
      );
    }

    task_id = new_task.id;

    // Создать дефолтные пункты чек-листа
    const lines = await checklist_items_for_new_task('closing');
    const items = lines.map((text, index) => ({
      closing_task_id: task_id,
      item_order: index + 1,
      item_text: text,
      is_checked: false,
    }));

    await supabase.from('closing_checklist_items').insert(items);
  } else if (spot_address && !existing_task.spot_address) {
    await supabase
      .from('closing_tasks')
      .update({ spot_address })
      .eq('id', task_id);
  }

  // Загрузить задачу с пунктами
  const { data: task_data } = await supabase
    .from('closing_tasks')
    .select('*')
    .eq('id', task_id)
    .single();

  let { data: items_data } = await supabase
    .from('closing_checklist_items')
    .select('*')
    .eq('closing_task_id', task_id)
    .order('item_order');

  if (!task_data?.completed_at) {
    const lines = await checklist_items_for_new_task('closing');
    const current = (items_data || []).map((item: closing_checklist_item) => ({
      is_checked: item.is_checked,
      item_text: item.item_text,
    }));
    if (checklist_needs_refresh(current, lines)) {
      const { error: delete_error } = await supabase
        .from('closing_checklist_items')
        .delete()
        .eq('closing_task_id', task_id);
      if (!delete_error) {
        await supabase.from('closing_checklist_items').insert(
          lines.map((text, index) => ({
            closing_task_id: task_id,
            item_order: index + 1,
            item_text: text,
            is_checked: false,
          }))
        );
        const reloaded = await supabase
          .from('closing_checklist_items')
          .select('*')
          .eq('closing_task_id', task_id)
          .order('item_order');
        items_data = reloaded.data;
      }
    }
  }

  const base_items = (items_data || []).map((item: closing_checklist_item) => ({
    id: item.id,
    item_order: item.item_order,
    item_text: item.item_text,
    is_checked: item.is_checked,
    checked_at: item.checked_at,
    checked_by: item.checked_by,
  }));
  const enriched = await enrich_checklist_items(
    'closing',
    task_id as string,
    task_data?.shift_date || shift_date,
    base_items
  );

  const task: closing_task = {
    id: task_data?.id || '',
    spot_id: task_data?.spot_id || spot_id || '',
    spot_address: task_data?.spot_address || null,
    shift_date: task_data?.shift_date || shift_date,
    seller_id: task_data?.seller_id || seller_id,
    seller_name: task_data?.seller_name || null,
    started_at: task_data?.started_at || null,
    completed_at: task_data?.completed_at || null,
    items: enriched,
  };

  return NextResponse.json({ task });
}

/** PATCH /api/seller/closing-task - обновить пункты чек-листа */
export async function PATCH(request: NextRequest) {
  if (!is_supabase_configured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json(
      { error: 'база данных не настроена' },
      { status: 503 }
    );
  }

  const body = (await request.json()) as {
    task_id: string;
    item_id: string;
    is_checked: boolean;
    seller_id?: string;
    seller_name?: string;
  };

  if (!body.task_id || !body.item_id) {
    return NextResponse.json(
      { error: 'task_id и item_id обязательны' },
      { status: 400 }
    );
  }

  if (body.is_checked && !shift_is_open()) {
    return NextResponse.json({ error: shift_closed_message }, { status: 409 });
  }

  const supabase = create_service_client();

  const { data: item_row } = await supabase
    .from('closing_checklist_items')
    .select('item_order')
    .eq('id', body.item_id)
    .single();

  if (body.is_checked && item_row?.item_order) {
    const proof = await template_proof_for_item('closing', item_row.item_order);
    if (proof !== 'none') {
      const { data: task_row } = await supabase
        .from('closing_tasks')
        .select('shift_date')
        .eq('id', body.task_id)
        .single();
      const shift_date = task_row?.shift_date || moscow_today_iso();
      const proofs = await proofs_map_for_task('closing', body.task_id, shift_date);
      if (!proofs.has(body.item_id)) {
        return NextResponse.json({ error: 'сначала приложите фото или видео' }, { status: 400 });
      }
    }
  }

  const update_data: Partial<Pick<closing_checklist_item, 'is_checked' | 'checked_at' | 'checked_by'>> = {
    is_checked: body.is_checked,
  };

  if (body.is_checked) {
    update_data.checked_at = new Date().toISOString();
    update_data.checked_by = body.seller_name || body.seller_id || null;
  } else {
    update_data.checked_at = null;
    update_data.checked_by = null;
  }

  await supabase
    .from('closing_checklist_items')
    .update(update_data)
    .eq('id', body.item_id);

  // Загрузить обновленную задачу
  const { data: task_data } = await supabase
    .from('closing_tasks')
    .select('*')
    .eq('id', body.task_id)
    .single();

  const { data: items_data } = await supabase
    .from('closing_checklist_items')
    .select('*')
    .eq('closing_task_id', body.task_id)
    .order('item_order');

  const base_items = (items_data || []).map((item: closing_checklist_item) => ({
    id: item.id,
    item_order: item.item_order,
    item_text: item.item_text,
    is_checked: item.is_checked,
    checked_at: item.checked_at,
    checked_by: item.checked_by,
  }));
  const enriched = await enrich_checklist_items(
    'closing',
    body.task_id,
    task_data?.shift_date || moscow_today_iso(),
    base_items
  );

  const task: closing_task = {
    id: task_data?.id || body.task_id,
    spot_id: task_data?.spot_id || '',
    spot_address: task_data?.spot_address || null,
    shift_date: task_data?.shift_date || '',
    seller_id: task_data?.seller_id || null,
    seller_name: task_data?.seller_name || null,
    started_at: task_data?.started_at || null,
    completed_at: task_data?.completed_at || null,
    items: enriched,
  };

  // Проверить, завершен ли чек-лист
  const was_complete = task_data?.completed_at != null;
  const is_complete = is_closing_complete(task);

  let shift: import('@/lib/types').seller_shift_record | null = null;

  if (is_complete && !was_complete) {
    const completed_at = new Date().toISOString();
    // Отметить задачу как завершенную
    await supabase
      .from('closing_tasks')
      .update({
        completed_at,
        seller_id: body.seller_id || task_data?.seller_id,
        seller_name: body.seller_name || task_data?.seller_name,
      })
      .eq('id', body.task_id);

    const spot_id = task_data?.spot_id || task.spot_id;
    if (spot_id) {
      const close_result = await close_shift_from_closing({
        spot_id,
        shift_date: task_data?.shift_date || task.shift_date,
        seller_id: body.seller_id || task_data?.seller_id || undefined,
        seller_name: body.seller_name || task_data?.seller_name || undefined,
      });
      if ('error' in close_result) {
        return NextResponse.json({ error: close_result.error, task }, { status: 409 });
      }
      await mark_shift_row({
        spot_id,
        shift_date: task_data?.shift_date || task.shift_date || moscow_today_iso(),
        ref: 'closing',
        kind: 'closing',
        title: 'закрытие',
        status: 'закрыл',
        seller_name: body.seller_name || task_data?.seller_name || null,
      });
      shift = close_result.shift;
    }

    // Получить всех админов
    const { data: admins } = await supabase
      .from('profiles')
      .select('id, name')
      .eq('role', 'admin');

    // Создать уведомления для админов
    if (admins && admins.length > 0) {
      const notifications = admins.map((admin: { id: string }) => ({
        closing_task_id: body.task_id,
        admin_id: admin.id,
        is_read: false,
      }));

      await supabase
        .from('closing_notifications')
        .insert(notifications);

      // Отправить push-уведомления админам
      await send_push_to_admins({
        title: 'Закрытие завершено',
        body: `${task.spot_address || 'Точка'} — закрытие завершил ${body.seller_name || 'бариста'}`,
        url: '/admin',
        spot_address: task.spot_address,
        completed_at,
      });
    }

    task.completed_at = completed_at;
  }

  return NextResponse.json({ task, shift });
}

/** POST /api/seller/closing-task - начать выполнение закрытия */
export async function POST(request: NextRequest) {
  if (!is_supabase_configured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json(
      { error: 'база данных не настроена' },
      { status: 503 }
    );
  }

  const body = (await request.json()) as {
    task_id: string;
    seller_id: string;
    seller_name: string;
    spot_id?: string;
  };

  if (!body.task_id) {
    return NextResponse.json(
      { error: 'task_id обязателен' },
      { status: 400 }
    );
  }

  const supabase = create_service_client();

  const { data: existing } = await supabase
    .from('closing_tasks')
    .select('id, started_at, completed_at, spot_id')
    .eq('id', body.task_id)
    .single();

  if (existing?.completed_at) {
    return NextResponse.json(
      { error: 'закрытие уже завершено' },
      { status: 409 }
    );
  }

  if (existing?.started_at) {
    return NextResponse.json({ success: true, already_started: true });
  }

  const spot_id = body.spot_id || existing?.spot_id;
  if (spot_id) {
    const day_shift = await get_spot_day_shift(spot_id);
    if (day_shift?.closed_at) {
      return NextResponse.json(
        { error: 'смена уже закрыта' },
        { status: 409 }
      );
    }
    if (!day_shift) {
      return NextResponse.json(
        { error: 'сначала завершите открытие смены' },
        { status: 409 }
      );
    }
  }

  // Отметить начало закрытия — смена закроется только после завершения чек-листа
  await supabase
    .from('closing_tasks')
    .update({
      started_at: new Date().toISOString(),
      seller_id: body.seller_id,
      seller_name: body.seller_name,
    })
    .eq('id', body.task_id);

  return NextResponse.json({ success: true });
}

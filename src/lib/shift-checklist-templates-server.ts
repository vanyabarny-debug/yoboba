import { read_json_store, write_json_store } from '@/lib/data-store';
import {
  default_shift_checklist_bundle,
  parse_shift_checklist_bundle,
  type shift_checklist_bundle,
} from '@/lib/shift-checklist-templates';

const store_key = 'shift-checklist-templates';

const legacy_opening = [
  'Включить термопот и бактерицидную лампу',
  'Залить воду в тапиоковарку и оставить закипать',
  'Залить фильтрованную воду в термопот',
  'Протереть столы и стулья от пыли',
  'Вымыть стёкла',
  'Разложить топпинги по гастроёмкостям',
  'Заварить чай',
  'Проверить запасы: стаканчики, трубочки, крышки',
  'Проконтролировать готовность свежей тапиоки',
  'Запустить кассу и проверить терминал',
  'Протереть полки',
  'Заполнить журнал здоровья и допуска сотрудников',
  'Заполнить журнал учёта температуры',
  'Заполнить журнал учёта работы бактерицидной лампы',
  'Открыть дверь для гостей',
];

const legacy_day = [
  'Следить за уровнем воды в термопоте — доливать фильтрованную воду до отметки по мере работы',
  'Протирать оборудование и инвентарь сразу после использования — не откладывать',
  'При необходимости варить свежую тапиоку и делать заготовки льда',
  'По мере загрязнения мыть полы и рабочие поверхности — поддерживать чистоту в течение всего дня',
  'Следить за мылом и туалетной бумагой в санузле, пополнять при необходимости',
  'Убрать санузел — обязательно за смену, в любом случае',
  'Провести дезинсекцию',
  'Провести дневную уборку (первая из двух за смену)',
  'Заполнить журнал учёта дезинфицирующих средств',
  'Заполнить журнал генеральных уборок',
];

const legacy_closing = [
  'Убрать и промыть оборудование и инвентарь',
  'Промыть термопот',
  'Барная стойка: протереть и убраться (стойка для гостей и касса)',
  'Разложить топпинги и сиропы, убрать сырьё в холодильник',
  'Вымыть полы',
  'Привести в порядок санузел',
  'Выключить бактерицидную лампу, отключить лишнюю технику',
  'Провести дезинсекцию',
  'Занести вечернюю уборку в журнал',
  'Списать остатки тапиоки',
  'Заполнить журнал генеральных уборок',
  'Заполнить журнал учёта дезинфицирующих средств',
  'Заполнить журнал учёта брака и списания',
  'Заполнить журнал учёта температуры',
  'Посчитать кассу, закрыть смену и отправить отчёт',
  'Подготовить мусор: собрать и упаковать в пакеты',
  'Промыть мусорные вёдра',
  'Закрыть дверь для гостей',
  'Вынести мусор',
];

function same_lines(texts: string[], legacy: string[]) {
  return texts.length === legacy.length && texts.every((text, index) => text === legacy[index]);
}

export async function get_shift_checklist_templates(): Promise<shift_checklist_bundle> {
  const raw = await read_json_store<unknown>(store_key, default_shift_checklist_bundle);
  const parsed = parse_shift_checklist_bundle(raw) ?? default_shift_checklist_bundle;
  let next = parsed;
  let changed = false;
  if (same_lines(parsed.opening.items.map((item) => item.text), legacy_opening)) {
    next = { ...next, opening: default_shift_checklist_bundle.opening };
    changed = true;
  }
  if (same_lines(parsed.day.items.map((item) => item.text), legacy_day)) {
    next = { ...next, day: default_shift_checklist_bundle.day };
    changed = true;
  }
  if (same_lines(parsed.closing.items.map((item) => item.text), legacy_closing)) {
    next = { ...next, closing: default_shift_checklist_bundle.closing };
    changed = true;
  }
  if (changed) await write_json_store(store_key, next);
  return next;
}

export async function save_shift_checklist_templates(bundle: shift_checklist_bundle) {
  await write_json_store(store_key, bundle);
}

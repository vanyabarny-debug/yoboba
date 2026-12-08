/** шаблоны задач дня: отдельные карточки на доске, расписание и повторы */

export type day_task_media = {
  id: string;
  kind: 'image' | 'video';
};

export type day_task_block = {
  id: string;
  /** мелкая подпись над текстом */
  kicker: string;
  text: string;
  media: day_task_media | null;
};

/** что бариста должен приложить, чтобы закрыть задачу */
export type day_task_proof = 'none' | 'photo' | 'video' | 'any';

/** как часто задача вылетает на доску */
export type day_task_repeat = 'daily' | 'weekly' | 'every_n_days' | 'monthly' | 'yearly';

export type day_task_schedule = {
  repeat: day_task_repeat;
  /** для every_n_days — через сколько дней (2 = раз в два дня, 3 = раз в три…) */
  every: number;
  /** дни недели 1=пн … 7=вс; для daily/weekly */
  weekdays: number[];
  /** число месяца 1–31 для monthly/yearly */
  month_day: number;
  /** месяц 1–12 для yearly */
  month: number;
  /** якорь YYYY-MM-DD для every_n_days (от этой даты считаем интервал) */
  from: string;
};

export type day_task_template = {
  id: string;
  title: string;
  hint: string;
  /** HH:MM по Москве — когда карточка появляется */
  appear_at: string;
  /** 0 — без таймера */
  expected_minutes: number;
  proof: day_task_proof;
  blocks: day_task_block[];
  schedule: day_task_schedule;
};

export type day_task_proof_record = {
  id: string;
  template_id: string;
  spot_id: string;
  day: string;
  seller_id: string;
  media: day_task_media;
  created_at: string;
};

export const day_task_media_url = (id: string) => `/api/day-task-media/${id}`;

export const weekday_labels: { id: number; label: string }[] = [
  { id: 1, label: 'пн' },
  { id: 2, label: 'вт' },
  { id: 3, label: 'ср' },
  { id: 4, label: 'чт' },
  { id: 5, label: 'пт' },
  { id: 6, label: 'сб' },
  { id: 7, label: 'вс' },
];

export const repeat_options: { id: day_task_repeat; label: string }[] = [
  { id: 'daily', label: 'каждый день' },
  { id: 'weekly', label: 'раз в неделю (дни)' },
  { id: 'every_n_days', label: 'раз в N дней' },
  { id: 'monthly', label: 'раз в месяц' },
  { id: 'yearly', label: 'раз в год' },
];

export function default_schedule(): day_task_schedule {
  return {
    repeat: 'daily',
    every: 1,
    weekdays: [1, 2, 3, 4, 5, 6, 7],
    month_day: 1,
    month: 1,
    from: '2026-01-01',
  };
}

function block(id: string, kicker: string, text: string): day_task_block {
  return { id, kicker, text, media: null };
}

function task(
  id: string,
  title: string,
  appear_at: string,
  minutes: number,
  hint: string,
  pages: day_task_block[],
  schedule: Partial<day_task_schedule> = {}
): day_task_template {
  return {
    id,
    title,
    hint,
    appear_at,
    expected_minutes: minutes,
    proof: 'none',
    blocks: pages,
    schedule: { ...default_schedule(), ...schedule },
  };
}

/**
 * Регламент смены, который не входит в открытие и закрытие.
 * Утро и вечер — отдельные карточки чек-листа.
 * Якорь «раз в N дней» — понедельник 2026-12-07.
 */
export const default_day_tasks: day_task_template[] = [
  task('clean-16', 'уборка 16:00', '16:00', 25, 'полы, столы, полки, дезинсекция', [
    block('clean-16-floors', 'полы', 'Помыть полы'),
    block('clean-16-tables', 'столы и полки', 'Протереть столы и все полки'),
    block('clean-16-pest', 'дезинсекция', 'Провести дезинсекцию'),
    block('clean-16-gear', 'оборудование', 'Протереть оборудование'),
  ]),
  task('windows', 'окна', '12:00', 20, 'каждую среду', [
    block('windows-1', 'среда', 'Помыть окна'),
  ], { repeat: 'weekly', weekdays: [3] }),
  task('facade-1', 'фасад', '12:00', 40, '1-го числа', [
    block('facade-1-step', '1-е число', 'Помыть фасад здания'),
  ], { repeat: 'monthly', month_day: 1 }),
  task('facade-15', 'фасад', '12:00', 40, '15-го числа', [
    block('facade-15-step', '15-е число', 'Помыть фасад здания'),
  ], { repeat: 'monthly', month_day: 15 }),
  task('outlets', 'розетки', '14:00', 15, 'раз в две недели', [
    block('outlets-1', 'раз в 2 недели', 'Протереть и помыть розетки и выключатели'),
  ], { repeat: 'every_n_days', every: 14, from: '2026-12-07' }),
  task('blender', 'блендер', '18:00', 15, 'среда и воскресенье', [
    block('blender-1', 'ср и вс', 'Помыть блендер'),
  ], { repeat: 'weekly', weekdays: [3, 7] }),
  task('tapioca-pot', 'тапиоковарока', '18:00', 20, 'понедельник и пятница', [
    block('tapioca-pot-1', 'пн и пт', 'Помыть тапиоковарку'),
  ], { repeat: 'weekly', weekdays: [1, 5] }),
  task('containers', 'контейнеры', '17:00', 25, 'каждый четверг', [
    block('containers-1', 'четверг', 'Помыть все контейнеры и органайзер'),
  ], { repeat: 'weekly', weekdays: [4] }),
  task('microwave', 'микроволновка', '17:00', 15, 'каждое 25-е число', [
    block('microwave-1', '25-е число', 'Помыть микроволновку'),
  ], { repeat: 'monthly', month_day: 25 }),
  task('dust', 'пыль', '15:00', 15, 'через день', [
    block(
      'dust-1',
      'через день',
      'Пипидастром снять пыль: потолки, углы, паутину, вытяжку, розетки, световые вывески и все светильники'
    ),
  ], { repeat: 'every_n_days', every: 2, from: '2026-12-07' }),
];

const proofs = new Set<day_task_proof>(['none', 'photo', 'video', 'any']);
const repeats = new Set<day_task_repeat>(['daily', 'weekly', 'every_n_days', 'monthly', 'yearly']);

function clean_media(raw: unknown): day_task_media | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const id = typeof rec.id === 'string' ? rec.id.trim() : '';
  const kind = rec.kind === 'video' ? 'video' : rec.kind === 'image' ? 'image' : '';
  if (!/^[a-zA-Z0-9-]{8,80}$/.test(id) || !kind) return null;
  return { id, kind };
}

function parse_schedule(raw: unknown): day_task_schedule {
  const base = default_schedule();
  if (!raw || typeof raw !== 'object') return base;
  const rec = raw as Record<string, unknown>;
  const repeat = repeats.has(rec.repeat as day_task_repeat) ? (rec.repeat as day_task_repeat) : 'daily';
  const every = Math.min(365, Math.max(1, Math.round(Number(rec.every) || 1)));
  const weekdays = Array.isArray(rec.weekdays)
    ? [...new Set(rec.weekdays.map((n) => Number(n)).filter((n) => n >= 1 && n <= 7))].sort((a, b) => a - b)
    : base.weekdays;
  const month_day = Math.min(31, Math.max(1, Math.round(Number(rec.month_day) || 1)));
  const month = Math.min(12, Math.max(1, Math.round(Number(rec.month) || 1)));
  const from =
    typeof rec.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rec.from.trim())
      ? rec.from.trim()
      : base.from;
  return {
    repeat,
    every,
    weekdays: weekdays.length ? weekdays : base.weekdays,
    month_day,
    month,
    from,
  };
}

/** ISO weekday 1=пн … 7=вс для календарной даты YYYY-MM-DD (как в Москве) */
export function iso_weekday_from_day(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  const wd = utc.getUTCDay(); // 0=вс
  return wd === 0 ? 7 : wd;
}

function days_between(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.floor((b - a) / 86_400_000);
}

/** активна ли задача в этот календарный день (Москва YYYY-MM-DD) */
export function is_template_active_on(schedule: day_task_schedule, day: string): boolean {
  const wd = iso_weekday_from_day(day);
  const day_num = Number(day.slice(8, 10));
  const month_num = Number(day.slice(5, 7));
  switch (schedule.repeat) {
    case 'daily':
      return schedule.weekdays.includes(wd);
    case 'weekly':
      return schedule.weekdays.includes(wd);
    case 'every_n_days': {
      const diff = days_between(schedule.from || day, day);
      return diff >= 0 && diff % Math.max(1, schedule.every) === 0;
    }
    case 'monthly':
      return day_num === schedule.month_day;
    case 'yearly': {
      if (month_num !== schedule.month || day_num !== schedule.month_day) return false;
      const every = Math.max(1, schedule.every || 1);
      if (every <= 1) return true;
      const year = Number(day.slice(0, 4));
      const from_year = Number((schedule.from || day).slice(0, 4));
      return year >= from_year && (year - from_year) % every === 0;
    }
    default:
      return true;
  }
}

export function schedule_summary(schedule: day_task_schedule): string {
  if (schedule.repeat === 'daily') {
    if (schedule.weekdays.length === 7) return 'каждый день';
    return `ежедневно: ${schedule.weekdays.map((d) => weekday_labels.find((w) => w.id === d)?.label).join(', ')}`;
  }
  if (schedule.repeat === 'weekly') {
    return `раз в неделю: ${schedule.weekdays.map((d) => weekday_labels.find((w) => w.id === d)?.label).join(', ') || '—'}`;
  }
  if (schedule.repeat === 'every_n_days') {
    return `раз в ${schedule.every} дн. с ${schedule.from}`;
  }
  if (schedule.repeat === 'monthly') return `${schedule.month_day}-го числа каждого месяца`;
  const stamp = `${schedule.month_day}.${String(schedule.month).padStart(2, '0')}`;
  if ((schedule.every || 1) <= 1) return `${stamp} каждый год`;
  return `${stamp} раз в ${schedule.every} лет`;
}

export function parse_day_tasks(raw: unknown): day_task_template[] | null {
  if (!Array.isArray(raw) || raw.length > 40) return null;
  const tasks: day_task_template[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') return null;
    const rec = row as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id.trim() : '';
    const title = typeof rec.title === 'string' ? rec.title.trim() : '';
    const hint = typeof rec.hint === 'string' ? rec.hint.trim() : '';
    const appear_at = typeof rec.appear_at === 'string' ? rec.appear_at.trim() : '';
    const minutes = Number(rec.expected_minutes);
    const proof = rec.proof as day_task_proof;
    if (!/^[a-zA-Z0-9-]{2,80}$/.test(id)) return null;
    if (!title || title.length > 80) return null;
    if (hint.length > 160) return null;
    if (!/^\d{2}:\d{2}$/.test(appear_at)) return null;
    const [hh, mm] = appear_at.split(':').map((n) => Number(n));
    if (hh > 23 || mm > 59) return null;
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > 240) return null;
    if (!proofs.has(proof)) return null;
    if (!Array.isArray(rec.blocks) || rec.blocks.length < 1 || rec.blocks.length > 12) return null;
    const blocks: day_task_block[] = [];
    for (const item of rec.blocks) {
      if (!item || typeof item !== 'object') return null;
      const b = item as Record<string, unknown>;
      const bid = typeof b.id === 'string' ? b.id.trim() : '';
      const kicker = typeof b.kicker === 'string' ? b.kicker.trim() : '';
      const text = typeof b.text === 'string' ? b.text.trim() : '';
      const media = clean_media(b.media);
      if (!/^[a-zA-Z0-9-]{2,80}$/.test(bid)) return null;
      if (kicker.length > 40) return null;
      if (text.length > 2000) return null;
      if (!text && !media) return null;
      blocks.push({ id: bid, kicker, text, media });
    }
    tasks.push({
      id,
      title,
      hint,
      appear_at,
      expected_minutes: minutes,
      proof,
      blocks,
      schedule: parse_schedule(rec.schedule),
    });
  }
  const ids = new Set(tasks.map((t) => t.id));
  if (ids.size !== tasks.length) return null;
  return tasks;
}

import type { day_task, day_task_phase } from '@/lib/seller-day-tasks';

export async function pull_day_progress(spot_id: string, day: string): Promise<day_task_remote[] | null> {
  try {
    const params = new URLSearchParams({ spot_id, day });
    const res = await fetch(`/api/seller/day-task-progress?${params}`, {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { tasks?: unknown };
    return parse_remote_rows(body.tasks);
  } catch {
    return null;
  }
}

export async function push_day_progress(spot_id: string, tasks: day_task[], day: string) {
  try {
    await fetch('/api/seller/day-task-progress', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ spot_id, day, tasks: progress_from_tasks(tasks) }),
    });
  } catch {
    /* следующий опрос допишет прогресс */
  }
}

/** общий прогресс задач дня точки — один на смену, не на браузер */
export type day_task_remote = {
  template_id: string;
  phase: day_task_phase;
  elapsed_ms: number;
  run_started_at: number | null;
  appeared_at: string | null;
  done_at: string | null;
  outcome?: 'done' | 'missed';
};

const phase_rank: Record<day_task_phase, number> = {
  pending: 0,
  seen: 1,
  paused: 2,
  running: 2,
  done: 3,
};

function normalize_phase(raw: string | undefined): day_task_phase {
  if (raw === 'done') return 'done';
  if (raw === 'running' || raw === 'in_progress') return 'running';
  if (raw === 'paused' || raw === 'stopped') return 'paused';
  if (raw === 'seen') return 'seen';
  return 'pending';
}

export function progress_from_tasks(tasks: day_task[]): day_task_remote[] {
  return tasks.map((task) => ({
    template_id: task.template_id,
    phase: task.phase,
    elapsed_ms: task.elapsed_ms || 0,
    run_started_at: task.phase === 'running' ? task.run_started_at : null,
    appeared_at: task.appeared_at,
    done_at: task.done_at,
    ...(task.outcome ? { outcome: task.outcome } : {}),
  }));
}

function same_row(a: day_task_remote, b: day_task_remote) {
  return (
    a.phase === b.phase &&
    a.outcome === b.outcome &&
    a.done_at === b.done_at &&
    a.appeared_at === b.appeared_at &&
    Math.abs((a.elapsed_ms || 0) - (b.elapsed_ms || 0)) < 1500
  );
}

/** «готово» не откатывается более ранней фазой с другого устройства */
export function prefer_progress(a: day_task_remote, b: day_task_remote): day_task_remote {
  const rank_a = phase_rank[a.phase];
  const rank_b = phase_rank[b.phase];
  if (rank_a !== rank_b) return rank_a > rank_b ? a : b;
  if (a.outcome === 'done' && b.outcome === 'missed') return a;
  if (b.outcome === 'done' && a.outcome === 'missed') return b;
  if ((b.elapsed_ms || 0) > (a.elapsed_ms || 0)) return b;
  if (b.done_at && !a.done_at) return b;
  return a;
}

export function merge_progress_rows(current: day_task_remote[], incoming: day_task_remote[]) {
  const by = new Map(current.map((row) => [row.template_id, row]));
  for (const row of incoming) {
    const prev = by.get(row.template_id);
    by.set(row.template_id, prev ? prefer_progress(prev, row) : row);
  }
  return [...by.values()];
}

export function merge_remote_progress(tasks: day_task[], remote: day_task_remote[]) {
  const by = new Map(remote.map((row) => [row.template_id, row]));
  let ahead = false;
  const next = tasks.map((task) => {
    const local = progress_from_tasks([task])[0];
    const row = by.get(task.template_id);
    if (!row) {
      if (local.phase !== 'pending' || local.appeared_at || local.done_at) ahead = true;
      return task;
    }
    const winner = prefer_progress(local, row);
    if (!same_row(local, row)) {
      if (winner === local || same_row(winner, local)) ahead = true;
    }
    if (same_row(winner, local)) return task;
    return {
      ...task,
      phase: winner.phase,
      elapsed_ms: winner.elapsed_ms || 0,
      run_started_at: winner.phase === 'running' ? winner.run_started_at : null,
      appeared_at: winner.appeared_at,
      done_at: winner.done_at,
      outcome: winner.outcome === 'missed' ? 'missed' : winner.phase === 'done' ? 'done' : undefined,
    } satisfies day_task;
  });
  return { tasks: next, ahead };
}

const phases = new Set<day_task_phase>(['pending', 'seen', 'running', 'paused', 'done']);

export function parse_remote_rows(raw: unknown): day_task_remote[] {
  if (!Array.isArray(raw)) return [];
  const rows: day_task_remote[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const template_id = typeof rec.template_id === 'string' ? rec.template_id.trim() : '';
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(template_id) || seen.has(template_id)) continue;
    seen.add(template_id);
    const phase = normalize_phase(typeof rec.phase === 'string' ? rec.phase : undefined);
    if (!phases.has(phase)) continue;
    const elapsed = Number(rec.elapsed_ms);
    const started = Number(rec.run_started_at);
    const appeared = typeof rec.appeared_at === 'string' ? rec.appeared_at : null;
    const done_at = typeof rec.done_at === 'string' ? rec.done_at : null;
    const outcome = rec.outcome === 'missed' ? 'missed' : phase === 'done' ? 'done' : undefined;
    rows.push({
      template_id,
      phase,
      elapsed_ms: Number.isFinite(elapsed) && elapsed > 0 ? Math.min(elapsed, 86_400_000) : 0,
      run_started_at: phase === 'running' && Number.isFinite(started) ? started : null,
      appeared_at: appeared,
      done_at: phase === 'done' ? done_at : null,
      ...(outcome ? { outcome } : {}),
    });
    if (rows.length >= 80) break;
  }
  return rows;
}

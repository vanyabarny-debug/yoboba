export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NODE_ENV !== 'production') return;
  const { morning_reminder } = await import('@/lib/content-plan-server');
  const tick = () => void morning_reminder().catch((e) => console.warn('content reminder', e instanceof Error ? e.message : e));
  setTimeout(tick, 60_000);
  setInterval(tick, 10 * 60_000);
}

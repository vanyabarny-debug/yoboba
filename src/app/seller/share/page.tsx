'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

/** сюда Android отдаёт ссылку из меню «поделиться» (share_target в манифесте) */
export default function SellerSharePage() {
  const router = useRouter();
  const [note, set_note] = useState('кладу в гору…');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const raw = ['url', 'text', 'title'].map((k) => params.get(k) || '').join(' ');
    let gone = false;
    void fetch('/api/content-plan/share', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: raw }),
    })
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as { fresh?: boolean; error?: string };
        if (gone) return;
        if (res.status === 403) {
          set_note('войди в yoSquad, потом поделись ещё раз');
          return;
        }
        set_note(res.ok ? (body.fresh ? 'в горе ✓' : 'уже в горе') : body.error || 'не вышло');
        if (res.ok) {
          window.setTimeout(() => {
            if (!gone) router.replace('/seller/content?pane=pool');
          }, 900);
        }
      })
      .catch(() => {
        if (!gone) set_note('нет сети');
      });
    return () => {
      gone = true;
    };
  }, [router]);

  return (
    <main className="flex min-h-[calc(100dvh-var(--safe-top)-var(--safe-bottom))] items-center justify-center px-6">
      <p className="text-lg font-semibold text-neutral-800">{note}</p>
    </main>
  );
}

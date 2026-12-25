'use client';

import Link from 'next/link';

export default function PdConsent({
  checked,
  on_change,
}: {
  checked: boolean;
  on_change: (next: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-2 text-left text-xs leading-relaxed text-neutral-600">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => on_change(e.target.checked)}
        className="mt-0.5 accent-neutral-900"
      />
      <span>
        даю{' '}
        <Link href="/consent" target="_blank" className="underline">
          согласие на обработку персональных данных
        </Link>{' '}
        и ознакомлен с{' '}
        <Link href="/privacy" target="_blank" className="underline">
          политикой конфиденциальности
        </Link>
      </span>
    </label>
  );
}

import Link from 'next/link';
import { LEGAL, legal_links } from '@/lib/legal';

export function LegalPage({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <main className="min-h-screen bg-page">
      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:py-10">
        <Link href="/" className="text-sm text-neutral-500 hover:text-neutral-800">
          ← на главную
        </Link>
        <h1 className="mt-4 text-2xl font-bold text-neutral-900 sm:text-3xl">{title}</h1>
        <p className="mt-2 text-sm text-neutral-500">редакция от {LEGAL.updated}</p>
        <div className="legal-prose mt-6 space-y-4 text-[15px] leading-relaxed text-neutral-800">{children}</div>
        <nav className="mt-10 flex flex-wrap gap-x-4 gap-y-2 border-t border-neutral-200 pt-4 text-sm text-neutral-500">
          {legal_links.map((link) => (
            <Link key={link.href} href={link.href} className="hover:text-neutral-900">
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </main>
  );
}

export function LegalH({ children }: { children: React.ReactNode }) {
  return <h2 className="pt-2 text-lg font-bold text-neutral-900">{children}</h2>;
}

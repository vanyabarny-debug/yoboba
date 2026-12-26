import Link from 'next/link';
import { LEGAL, legal_links } from '@/lib/legal';

export default function SiteFooter() {
  return (
    <footer className="mt-8 border-t border-neutral-200 bg-white">
      <div className="page-shell py-8 pb-[calc(11rem+var(--safe-bottom))] text-sm text-neutral-600 sm:pb-36">
        <div className="flex flex-col gap-6 sm:flex-row sm:justify-between">
          <div className="max-w-md space-y-1">
            <p className="font-semibold text-neutral-900">{LEGAL.seller_short}</p>
            <p>ИНН {LEGAL.inn}</p>
            <p>ОГРНИП {LEGAL.ogrnip}</p>
            <p>юр. адрес: {LEGAL.legal_address}</p>
            <p>точка продаж: {LEGAL.shop_address}</p>
            <p>
              <a href={`tel:${LEGAL.phone_tel}`} className="hover:text-neutral-900">
                {LEGAL.phone}
              </a>
              {LEGAL.email ? (
                <>
                  {' · '}
                  <a href={`mailto:${LEGAL.email}`} className="hover:text-neutral-900">
                    {LEGAL.email}
                  </a>
                </>
              ) : null}
            </p>
          </div>
          <nav className="flex max-w-sm flex-col gap-2">
            {legal_links.map((link) => (
              <Link key={link.href} href={link.href} className="hover:text-neutral-900">
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
        <p className="mt-6 text-xs leading-relaxed text-neutral-400">
          информация на сайте не является публичной офертой, кроме документа «оферта». цены и наличие уточняйте при
          заказе. претензии принимаются по телефону и на электронную почту.
        </p>
        <p className="mt-2 text-xs text-neutral-400">© {new Date().getFullYear()} {LEGAL.brand}</p>
      </div>
    </footer>
  );
}

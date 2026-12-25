/** сведения о продавце для подвала и юридических страниц */
export const LEGAL = {
  site: 'https://yomoyo.su',
  brand: 'yomoyo',
  seller: 'Индивидуальный предприниматель Башмаков Иван Сергеевич',
  seller_short: 'ИП Башмаков Иван Сергеевич',
  inn: '691010482503',
  ogrnip: '326690000032912',
  address: 'Тверская область, г. Кимры, ул. Урицкого, 12',
  phone: '8 (980) 637-94-98',
  phone_tel: '+79806379498',
  email: 'hello@yomoyo.ru',
  updated: '25 декабря 2026',
} as const;

export const legal_links = [
  { href: '/rekvizity', label: 'реквизиты' },
  { href: '/offer', label: 'оферта' },
  { href: '/privacy', label: 'политика конфиденциальности' },
  { href: '/consent', label: 'согласие на обработку данных' },
  { href: '/cookies', label: 'cookie' },
] as const;

export const COOKIE_CONSENT_KEY = 'yoboba_cookie_consent';

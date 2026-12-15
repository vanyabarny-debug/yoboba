import { createElement } from 'react';
import AkciyaPromoPage from '@/components/akciya-promo-page';

export default function page() {
  return createElement(AkciyaPromoPage, {
    slug: 'akciya-novogodnie-podarki',
    hero_src: '/images/promos/promo-ny.png?v=1',
    eyebrow: 'до 31 декабря',
    primary_cta: {
      href: '/',
      label: 'в меню',
    },
    hero_bg: '#c1181d',
  });
}

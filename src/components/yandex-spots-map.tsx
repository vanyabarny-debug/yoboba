'use client';

import type { store_spot } from '@/lib/types';
import { spot_yandex_org_id } from '@/lib/yandex-spot';

type props = {
  spots: store_spot[];
  selected_id?: string | null;
};

const KIMRY_CENTER = { lat: 56.87266, lng: 37.35634 };

function build_yandex_widget_url(spots: store_spot[], selected_id?: string | null): string {
  const with_coords = spots.filter(
    (s): s is store_spot & { lat: number; lng: number } =>
      typeof s.lat === 'number' && typeof s.lng === 'number',
  );

  if (!with_coords.length) {
    return `https://yandex.ru/map-widget/v1/?ll=${KIMRY_CENTER.lng},${KIMRY_CENTER.lat}&z=16&pt=${KIMRY_CENTER.lng},${KIMRY_CENTER.lat},pm2rdm`;
  }

  const selected =
    with_coords.find((s) => s.id === selected_id) ?? with_coords[0];

  const pins = with_coords
    .map((s) => {
      const style = s.id === selected.id ? 'pm2rdm' : 'pm2blm';
      return `${s.lng.toFixed(6)},${s.lat.toFixed(6)},${style}`;
    })
    .join('~');

  const zoom = with_coords.length > 1 && !selected_id ? 11 : 16;
  return `https://yandex.ru/map-widget/v1/?ll=${selected.lng.toFixed(6)},${selected.lat.toFixed(6)}&z=${zoom}&pt=${pins}`;
}

function build_open_maps_url(spot: store_spot | undefined): string {
  if (!spot) {
    return `https://yandex.ru/maps/?pt=${KIMRY_CENTER.lng},${KIMRY_CENTER.lat}&z=16&l=map`;
  }
  const org_id = spot_yandex_org_id(spot);
  if (org_id) {
    return `https://yandex.ru/maps/org/${org_id}/`;
  }
  if (typeof spot.lat === 'number' && typeof spot.lng === 'number') {
    return `https://yandex.ru/maps/?pt=${spot.lng.toFixed(6)},${spot.lat.toFixed(6)}&z=16&l=map`;
  }
  return `https://yandex.ru/maps/?text=${encodeURIComponent(spot.address)}`;
}

export default function YandexSpotsMap({ spots, selected_id }: props) {
  const selected = spots.find((s) => s.id === selected_id) ?? spots[0];
  const src = build_yandex_widget_url(spots, selected?.id);
  const open_url = build_open_maps_url(selected);

  return (
    <div className="overflow-hidden rounded-2xl border border-surface bg-cream/40">
      <div className="relative h-[200px] w-full bg-neutral-100">
        <iframe
          key={src}
          src={src}
          title="Яндекс Карты — точки выдачи"
          className="h-full w-full border-0"
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
        />
      </div>
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
        <span className="truncate text-neutral-500">
          {spots.length === 1
            ? '1 точка на карте'
            : `${spots.length} точек на карте`}
        </span>
        <a
          href={open_url}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 font-semibold text-accent hover:underline"
        >
          открыть в Яндекс Картах →
        </a>
      </div>
    </div>
  );
}

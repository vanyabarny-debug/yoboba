'use client';

import { createElement, useEffect, useMemo, useState } from 'react';
import {
  detect_location,
  get_location,
  normalize_city,
  set_location,
  type user_location,
} from '@/lib/location';
import { get_active_spots, subscribe_spot_store } from '@/lib/spot-store';
import spot_rating from '@/components/spot-rating';
import YandexSpotsMap from '@/components/yandex-spots-map';
import { spot_has_yandex } from '@/lib/yandex-spot';
import type { store_spot } from '@/lib/types';

type props = {
  on_confirm: (location: user_location) => void;
};

export default function SpotPicker({ on_confirm }: props) {
  const [spots, set_spots] = useState<store_spot[]>([]);
  const [selected_id, set_selected_id] = useState<string | null>(null);
  const [detecting, set_detecting] = useState(false);
  const [geo_error, set_geo_error] = useState('');

  useEffect(() => {
    function reload() {
      const active = get_active_spots();
      set_spots(active);
      const saved = get_location();
      if (saved?.spot_id && active.some((s) => s.id === saved.spot_id)) {
        set_selected_id(saved.spot_id);
      } else if (saved?.city) {
        const in_city = active.find((s) => normalize_city(s.city) === normalize_city(saved.city));
        set_selected_id(in_city?.id ?? active[0]?.id ?? null);
      } else {
        set_selected_id(active[0]?.id ?? null);
      }
    }
    reload();
    return subscribe_spot_store(reload);
  }, []);

  const grouped = useMemo(() => {
    const map = new Map<string, store_spot[]>();
    for (const spot of spots) {
      const city = normalize_city(spot.city);
      const list = map.get(city) ?? [];
      list.push(spot);
      map.set(city, list);
    }
    return [...map.entries()];
  }, [spots]);

  function handle_select(spot: store_spot) {
    set_selected_id(spot.id);
    const location: user_location = {
      city: normalize_city(spot.city),
      spot_id: spot.id,
      lat: spot.lat,
      lng: spot.lng,
    };
    set_location(location);
    on_confirm(location);
  }

  async function handle_detect_nearest() {
    set_detecting(true);
    set_geo_error('');
    try {
      const loc = await detect_location();
      if (loc.spot_id) {
        set_selected_id(loc.spot_id);
      }
    } catch {
      set_geo_error('не удалось определить геолокацию — выберите точку вручную');
    }
    set_detecting(false);
  }

  if (!spots.length) {
    return (
      <p className="text-sm text-neutral-500 py-4">
        нет активных точек выдачи — добавьте их в админке
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <YandexSpotsMap spots={spots} selected_id={selected_id} />

      {spots.length > 1 && (
        <div>
          <button
            type="button"
            onClick={handle_detect_nearest}
            disabled={detecting}
            className="w-full rounded-pill border border-surface bg-white py-2.5 text-sm font-medium text-neutral-800 hover:bg-cream/60 transition-colors disabled:opacity-50"
          >
            {detecting ? 'определяем ближайшую...' : 'определить ближайшую точку'}
          </button>
          {geo_error && <p className="mt-2 text-xs text-accent">{geo_error}</p>}
        </div>
      )}

      <div className="space-y-4">
        {grouped.map(([city, city_spots]) => (
          <div key={city}>
            <p className="text-xs font-medium text-neutral-500 uppercase tracking-wide mb-2 capitalize">
              {city}
            </p>
            <div className="space-y-2">
              {city_spots.map((spot) => {
                const rated = spot_has_yandex(spot);
                return (
                  <div
                    key={spot.id}
                    className={`rounded-xl border px-4 py-3 transition-colors ${
                      selected_id === spot.id
                        ? 'border-accent bg-cream'
                        : 'border-surface bg-white'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handle_select(spot)}
                      className="w-full text-left"
                    >
                      <p className="font-semibold text-neutral-900 text-[15px] leading-snug">
                        {spot.address}
                      </p>
                      {spot.label && (
                        <p className="text-xs text-neutral-500 mt-1">{spot.label}</p>
                      )}
                    </button>
                    {rated ? createElement(spot_rating, { spot }) : null}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

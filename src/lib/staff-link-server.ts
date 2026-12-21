import { get_sellers } from '@/lib/sellers-server';
import { parse_seller_access } from '@/lib/seller-access';
import { normalize_phone } from '@/lib/phone';
import type { seller } from '@/lib/types';

export type staff_mark = {
  seller_id: string;
  name: string;
  role_title: string;
};

function last10(value: string | null | undefined) {
  return (normalize_phone(value || '') || '').replace(/\D/g, '').slice(-10);
}

/** сотрудник, к которому привязан аккаунт гостя: по id профиля или по телефону */
export async function find_staff_for_profile(input: {
  user_id?: string | null;
  phone?: string | null;
}): Promise<seller | null> {
  const sellers = (await get_sellers()).filter((row) => row.is_active);
  if (input.user_id) {
    const by_id = sellers.find((row) => row.profile_id && row.profile_id === input.user_id);
    if (by_id) return by_id;
  }
  const digits = last10(input.phone);
  if (digits.length === 10) {
    const by_phone = sellers.find((row) => last10(row.phone) === digits);
    if (by_phone) return by_phone;
  }
  return null;
}

export function staff_mark_of(row: seller): staff_mark {
  return {
    seller_id: row.id,
    name: row.name,
    role_title: row.role_title?.trim() || 'бариста',
  };
}

/** куда вести сотрудника из аккаунта: дизайнер без кассы — сразу в контент */
export function staff_home_path(row: seller) {
  const access = parse_seller_access(row.access);
  const counter = access.work || access.ready || access.pos || access.stock;
  return access.content && !counter ? '/seller/content' : '/seller';
}

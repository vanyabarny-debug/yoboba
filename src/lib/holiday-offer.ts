/** новогодняя цена на два классических стакана. после 31 декабря сама снимается */

const holiday_ids = new Set([
  'original-black',
  'jasmine-green',
  'original-black-led',
  'jasmine-green-led',
]);

export const HOLIDAY_CUP_PRICE = 300;

export function holiday_offer_live(now = new Date()) {
  return now.getTime() < Date.parse('2027-01-01T00:00:00+03:00');
}

export function holiday_drink(id: string, now = new Date()) {
  return holiday_offer_live(now) && holiday_ids.has(id);
}

export function holiday_list_price(item: { id: string; price: number }, now = new Date()) {
  if (!holiday_drink(item.id, now)) return item.price;
  return HOLIDAY_CUP_PRICE;
}

import type { promo_title_layout } from '@/lib/promo-title-layout';
import type { promo_image_vignette } from '@/lib/promo-image-vignette';
import type { seller_access } from '@/lib/seller-access';

/** режим работы точки, часы по Москве */
export type spot_hours = {
  open: string;
  close: string;
};

export type store_spot = {
  id: string;
  city: string;
  address: string;
  label?: string;
  is_active: boolean;
  /** номер организации в Яндексе — виджет рейтинга */
  yandex_org_id?: string;
  /** куда ведёт QR «оставить отзыв»; пусто — отзывы этой организации в Картах */
  review_url?: string;
  /** когда точка работает. пусто — касса не напоминает включить музыку */
  hours?: spot_hours;
  /** координаты точки для Яндекс Карт и автоопределения ближайшего магазина */
  lat?: number;
  lng?: number;
};

export type sidebar_ad_slide = {
  id: string;
  title: string;
  subtitle?: string;
  image_url: string;
  link_url?: string;
  menu_id?: string | null;
  category?: string | null;
  is_active: boolean;
  /** плакат уже с текстом — нижнюю подпись не рисуем */
  hide_caption?: boolean;
};

export type promo_cmp = 'eq' | 'gte' | 'lte';

export type promo_when =
  | { type: 'always' }
  | { type: 'guest_is_new' }
  | { type: 'guest_orders'; op: promo_cmp; count: number }
  | { type: 'guest_cups'; op: promo_cmp; count: number }
  | { type: 'guest_bought_menu'; menu_ids: string[]; op: promo_cmp; count: number }
  | { type: 'guest_bought_category'; categories: string[]; op: promo_cmp; count: number }
  | { type: 'days_since_first'; op: 'lte' | 'gte'; days: number }
  | { type: 'days_since_last'; op: 'lte' | 'gte'; days: number }
  | { type: 'cart_has_menu'; menu_ids: string[] }
  | { type: 'cart_has_category'; categories: string[] }
  | { type: 'cart_qty'; op: 'gte' | 'lte'; qty: number }
  | { type: 'weekday'; days: number[] };

export type promo_then =
  | { type: 'discount_pct'; value: number; target: 'check' | 'matching' }
  | { type: 'discount_rub'; value: number; target: 'check' | 'matching' }
  | { type: 'student' }
  | { type: 'script'; title: string; body: string };

export type promo_rule = {
  id: string;
  when: promo_when[];
  then: promo_then[];
};

export type promo_pos = {
  auto: boolean;
  menu_ids?: string[];
  categories?: string[];
  rules: promo_rule[];
};

export type guest_purchases = {
  orders: number;
  cups: number;
  first_at: string | null;
  last_at: string | null;
  days_since_first: number | null;
  days_since_last: number | null;
  by_menu?: Record<string, number>;
  by_category?: Record<string, number>;
};

export type promo_image_crop = {
  /** позиция по горизонтали, 0..100 (по умолчанию 50) */
  x: number;
  /** позиция по вертикали, 0..100 (по умолчанию 50) */
  y: number;
  /** масштаб, 1..2.5 (по умолчанию 1) */
  scale: number;
};

export type promo_banner = {
  id: string;
  title: string;
  subtitle?: string;
  badge?: string;
  image_url: string;
  link_url?: string;
  menu_id?: string | null;
  category?: string | null;
  /** подпись кнопки перехода в сторис (по умолчанию «перейти») */
  cta_label?: string;
  /** текст уже на картинке — не дублировать в карточке/сторис */
  title_in_image?: boolean;
  /** позиция и стиль заголовка на кадре (если title_in_image = false) */
  title_layout?: promo_title_layout;
  /** затемнение сверху или снизу кадра */
  image_vignette?: promo_image_vignette | null;
  /** кадрирование картинки в рамке 4:5 */
  image_crop?: promo_image_crop | null;
  /** подпись аккаунта / точки как в Instagram Reels (например «yomoyo Кимры») */
  author_handle?: string;
  /** id точки-автора (для франчайзи) */
  author_spot_id?: string;
  /** модерация публикаций от других точек: approved — видно всем, pending — ждёт одобрения */
  approval_status?: 'approved' | 'pending' | 'rejected';
  is_active: boolean;
  /** касса: автоскидки, условия, команды бариста */
  pos?: promo_pos;
};

export type menu_badge_color = 'pink' | 'accent' | 'orange' | 'green' | 'purple' | 'dark';

export type menu_volume = {
  ml: number;
  /** доплата к базовой цене */
  add: number;
};

export type menu_nutrition = {
  kcal: number;
  protein: number;
  fat: number;
  carb: number;
};

/** что входит в комбо и как гость его собирает */
export type menu_combo_include = {
  menu_id: string;
  qty: number;
};

export type menu_combo = {
  /** сколько напитков выбирает гость */
  drink_count: number;
  /** объём каждого напитка, мл */
  volume_ml: number;
  /** можно брать один и тот же напиток несколько раз */
  allow_duplicates?: boolean;
  /** из каких разделов выбирать; пусто — все напитки */
  from_categories?: string[];
  /** фиксированные позиции в комплекте (закуски и т.п.) */
  includes?: menu_combo_include[];
};

export type menu_item = {
  id: string;
  name: string;
  price: number;
  image_url: string | null;
  /** основная категория (для топпингов, кбжу, бобаллов) */
  category: string;
  /** все разделы, где показывать позицию; если пусто — только category */
  categories?: string[];
  is_available: boolean;
  /** в архиве админки — не в основном списке меню */
  archived?: boolean;
  /** касса сняла с сайта: закончился / нет ингредиента / … */
  hidden_reason?: string | null;
  hidden_note?: string | null;
  hidden_at?: string | null;
  hidden_by?: string | null;
  recommendations: string[];
  prep_minutes?: number;
  badge_text?: string;
  badge_color?: menu_badge_color;
  /** @deprecated размеры в карточке берутся из volumes / техкарты */
  has_volumes?: boolean;
  /** порции топпинга в карточке; по умолчанию да, кроме закусок */
  has_toppings?: boolean;
  /** варианты объёма (= размеры техкарты); пусто — без выбора мл */
  volumes?: menu_volume[];
  /** состав через запятую; иначе берётся из категории */
  composition?: string;
  /** кбжу: на 100 мл, если есть объёмы, иначе на порцию */
  nutrition?: menu_nutrition;
  /** можно холодно */
  cold?: boolean;
  /** можно горячо */
  hot?: boolean;
  /** лимитированная позиция — показывать остаток */
  stock_limited?: boolean;
  /** сколько порций осталось (если stock_limited) */
  stock_qty?: number | null;
  /** сборка комбо: сколько напитков, объём, из каких разделов, что ещё в комплекте */
  combo?: menu_combo;
};

export type story = {
  id: string;
  image_url: string;
  title: string;
  menu_id: string | null;
  active_until: string;
};

/** выбранные позиции внутри комбо — для склада и отображения */
export type order_combo_component = {
  menu_id: string;
  name: string;
  volume?: string;
  quantity?: number;
};

export type order_item = {
  menu_id: string;
  name: string;
  price: number;
  /** цена по меню за штуку, если продали со скидкой */
  list_price?: number;
  quantity: number;
  /** объём в мл — чтобы склад списал нужный размер техкарты */
  volume?: string;
  /** выбранная температура: холодный или горячий */
  temp?: 'cold' | 'hot';
  /** напиток персонала — расход сырья, без выручки */
  kind?: 'sale' | 'staff';
  /** названия выбранных напитков в комбо (для чека/гостя) */
  combo_picks?: string[];
  /** разложение комбо на позиции для склада и себестоимости */
  combo_components?: order_combo_component[];
  /** положено по факту на всю строку, г (materialId → г) — когда в чане не хватило */
  prep_grams?: Record<string, number>;
  /** доп сырных шапок на один стакан */
  cheese_cap?: number;
};

export type gift_status =
  | 'pending_payment'
  | 'paid'
  | 'claimed'
  | 'redeemed'
  | 'cancelled';

/** оплаченный онлайн подарок: напиток ждёт получателя по телефону */
export type gift = {
  id: string;
  sender_id: string;
  sender_name: string;
  sender_phone: string | null;
  recipient_phone: string;
  recipient_user_id: string | null;
  items: order_item[];
  total_price: number;
  message: string | null;
  status: gift_status;
  payment_id: string | null;
  payment_provider: 'stub' | 'kassa';
  checkout_url: string | null;
  order_id: string | null;
  created_at: string;
  paid_at: string | null;
  claimed_at: string | null;
  expires_at: string | null;
};

export type order = {
  id: string;
  user_id: string;
  items: order_item[];
  total_price: number;
  status: 'new' | 'preparing' | 'ready' | 'completed' | 'cancelled';
  payment_type: 'cash' | 'card' | 'online' | 'bonus';
  /** false / undefined = ещё не оплачен */
  is_paid?: boolean;
  customer_name?: string | null;
  customer_phone?: string | null;
  pickup_time: string;
  created_at: string;
  /** порядковый номер за день: 1, 2, 3… */
  order_number?: number | null;
  /** дата смены нумерации (МСК) */
  order_day?: string | null;
  /** точка продажи (смена кассы / самовывоз) */
  spot_id?: string | null;
  /** предупреждения кассиру: заказ из магазина при пустой кастрюле и т.п. */
  prep_alerts?: string[];
};

export type seller = {
  id: string;
  login: string;
  password: string;
  /** зашифрованная копия пароля для просмотра админом; наружу не отдаётся */
  password_view?: string;
  /** только в ответе админского API: известен ли текущий пароль */
  password_known?: boolean;
  name: string;
  /** должность своими словами: бариста, менеджер, кассир */
  role_title?: string;
  /** какие вкладки кассы ему открыты */
  access?: Partial<seller_access>;
  /** каким категориям гостей можно слать пуш, без списка людей */
  push_categories?: string[];
  is_active: boolean;
  created_at: string;
  /** точки, на которых сотрудник может открыть смену */
  spot_ids?: string[];
  /** оклад «на руки» в месяц, ₽ — база для ФОТ */
  salary_net?: number;
  /** платить ли НДФЛ с этой ЗП (по умолчанию да, если salary_net > 0) */
  with_ndfl?: boolean;
  /** ставка за смену, ₽ — сверх оклада, в ФОТ не попадает */
  shift_rate?: number;
  phone?: string;
  /** аккаунт гостя (VK/телефон) этого сотрудника: вход в рабочую и цена сотрудника на кассе */
  profile_id?: string;
  /** YYYY-MM-DD */
  birthday?: string;
  /** YYYY-MM-DD — первый рабочий день */
  hired_at?: string;
  note?: string;
  schedule?: seller_schedule | null;
};

/** week — по дням недели; cycle — «N через M» от даты start */
export type seller_schedule =
  | { kind: 'week'; days: number[]; from: string; to: string }
  | { kind: 'cycle'; on: number; off: number; start: string; from: string; to: string };

export type cash_transaction = {
  id: string;
  order_id: string | null;
  seller_id: string;
  seller_name: string;
  order_total: number;
  payment_method: 'cash' | 'card' | 'bonus';
  amount_received: number | null;
  change_given: number | null;
  items_summary: string;
  shift_date: string;
  created_at: string;
  /** точка смены */
  spot_id?: string | null;
  spot_address?: string | null;
  /** id серверной смены */
  shift_id?: string | null;
};

export type day_summary = {
  shift_date: string;
  cash_total: number;
  card_total: number;
  grand_total: number;
  transaction_count: number;
  cash_received: number;
  cash_change: number;
};

/** гео при открытии смены (GPS устройства кассы) */
export type shift_open_geo = {
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  /** адрес/город по reverse geocode, если удалось */
  label: string | null;
  status: 'ok' | 'denied' | 'unavailable' | 'timeout' | 'error';
};

/** участник смены на точке */
export type shift_crew_member = {
  seller_id: string;
  seller_name: string;
  joined_at: string;
};

/** открытая / закрытая смена на точке (одна на день) */
export type seller_shift_record = {
  id: string;
  spot_id: string;
  spot_address: string;
  spot_city: string;
  /** кто открыл / последний активный — для совместимости */
  seller_id: string;
  seller_name: string;
  opened_at: string;
  closed_at: string | null;
  /** календарный день смены по Москве */
  shift_date: string;
  /** фактическая геолокация в момент открытия смены */
  open_geo?: shift_open_geo | null;
  /** все бариста, кто был на этой смене */
  crew?: shift_crew_member[];
  /** закрыл Аня / не закрыл — как строка в истории смены */
  close_note?: string | null;
};

/** одно приготовление напитка баристой */
export type prep_event = {
  id: string;
  seller_id: string;
  seller_name: string;
  order_id: string;
  drink_key: string;
  drink_name: string;
  menu_id: string;
  expected_ms: number;
  actual_ms: number;
  started_at: string;
  finished_at: string;
  pickup_at: string;
  /** скорость относительно нормы prep_minutes */
  drink_pace: 'fast' | 'normal' | 'slow';
  shift_date: string;
};

/** полная выдача заказа (от старта первого напитка до выдачи) */
export type fulfillment_event = {
  id: string;
  seller_id: string;
  seller_name: string;
  order_id: string;
  started_at: string;
  finished_at: string;
  pickup_at: string;
  duration_ms: number;
  /** успел ли к pickup_time */
  timing: 'early' | 'on_time' | 'overdue';
  shift_date: string;
};

export type drink_stat = {
  menu_id: string;
  name: string;
  count: number;
  avg_ms: number;
  fastest_ms: number;
  slowest_ms: number;
};

export type barista_analytics = {
  shift_date: string;
  seller_id: string | null;
  avg_fulfillment_ms: number | null;
  fulfillment_count: number;
  early_count: number;
  on_time_count: number;
  overdue_count: number;
  drinks: drink_stat[];
  most_cooked: drink_stat | null;
  fastest_drink: drink_stat | null;
  slowest_drink: drink_stat | null;
  prep_count: number;
  /** все смены этого кассира: заказы и топ напитков */
  history_orders: number;
  history_drinks: drink_stat[];
};

export type live_cart_row = {
  id: string;
  user_id: string;
  quantity: number;
  updated_at: string;
  menu: {
    id: string;
    name: string;
    price: number;
    category: string;
  } | null;
};
